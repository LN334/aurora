import { errorText } from '../pure/error-text'
import {
  likedPlaylistId,
  normalizeAlbumInfo,
  normalizeAlbumSongs,
  normalizeCollectedAlbums,
  normalizeFollowedArtists,
  normalizeLyrics,
  normalizeNewSongs,
  normalizePlaylistTracks,
  normalizePlaylists,
  normalizeQr,
  normalizeSearch,
  normalizeSongCollection,
  normalizeTopDetail,
  readAccountProbe,
  readQrCheck,
  readVipProbe
} from './normalize'
import { write as log } from '../startup-log'
import { classifyStreamFailure, describeFailure } from './reasons'
import type { QqFailureReason } from './reasons'
import { asCount, asList, asObject, asSeconds, asText, emptyPage } from '../comments'
import type { CommentPage, CommentWriteResult, OnlineComment } from '../comments'
import { clearSession, hasSession, readState, writeState } from './session'
import {
  TIER_FORMATS,
  cookieValue,
  playInfoOf,
  requestAccount,
  requestAlbumInfo,
  requestAlbumSongs,
  requestCollectedAlbums,
  requestComments,
  requestCommentSend,
  requestDailyPlaylistId,
  requestDailyRecommend,
  requestFollowedArtists,
  requestLikedSongs,
  requestLoginQr,
  requestLoginQrCheck,
  requestLyric,
  requestMyPlaylists,
  requestNewSongs,
  requestPlay,
  requestPlaylistTracks,
  requestMacHomePlaylists,
  requestSearch,
  requestOwnedPlaylists,
  requestPlaylistCreate,
  requestPlaylistDelete,
  requestPlaylistRename,
  requestPlaylistTracksEdit,
  requestSongLike,
  requestTopDetail,
  requestToplistMeta,
  requestToplistSongs,
  requestVipInfo,
  tierLadder,
  uinDigits
} from './transport'
import type { QqOwnedPlaylist } from './transport'
import type {
  QqAccount,
  QqAlbumBundle,
  QqCollectedAlbum,
  QqFollowedArtist,
  QqPlaylistSummary,
  QqQuality,
  QqQrResult,
  QqQrSession,
  QqSearchResult,
  QqSong,
  QqStatusResult,
  QqStreamResult
} from './types'

/**
 * The QQ Music client.
 *
 * Three things shape this file.
 *
 * 1. **The upstream service is started lazily.** QQ now runs as a loopback Koa
 *    server in a child process, and starting it costs a Node boot plus the
 *    package's own module graph. It is started on the first real call (see
 *    `local-server.ensureServer`) and never at module load, so Aurora's first
 *    window never waits for it.
 *
 * 2. **Nothing throws at the renderer.** Every exported method answers with the
 *    contract's shape; a transport failure becomes a classified reason. A
 *    rejected `invoke` surfaces in page code as an unhandled rejection in the
 *    middle of a render, which for a player means a blank view.
 *
 * 3. **A refusal is a first-class answer.** Mainstream QQ tracks are paywalled,
 *    so "no address, and here is why" is the *normal* path, not an error path.
 *    It is produced by the tier ladder plus `reasons.ts`, and it is the only
 *    place a membership limit is ever claimed.
 */

/**
 * Which profile's account the next call belongs to.
 *
 * Set by `qq:setProfile` before the renderer asks for anything, because the
 * session cookie, the account and the quality preference are all per profile.
 * Without it every profile would share one account - the same bug
 * `electron/netease/client.ts` documents at length.
 */
let activeProfileId = 'default'

/**
 * Ids seen in this session, so a numeric id can be played.
 *
 * QQ's play route is built from `songmid`: handing it the numeric `songid`
 * answers `result: 101404` with no address (verified live), so a numeric id
 * cannot be played on its own. The renderer's shared song shape is numeric
 * (`src/features/online/normalize.ts`), so every search records the mapping and
 * this is what recovers the mid.
 *
 * The cache is bounded and in-memory: a catalogue that outlives the process can
 * still be played when the renderer passes the mid, which is what `QqSong.mid`
 * is for.
 */
const songIndex = new Map<number, { songmid: string; mediaMid: string; paid: boolean }>()
const SONG_INDEX_LIMIT = 4000

/** How long a membership answer is trusted before it is asked again. */
const VIP_TTL_MS = 10 * 60 * 1000

export function setActiveProfile(profileId: string): boolean {
  /* 空值是「还没想好」，不是「切回默认」：渲染层的 init 在档案就绪前会绑一次空值，
     以前这一下会把主进程挑好的档案踩掉，会话读不到，收藏与关注列表跟着空。 */
  const next = String(profileId ?? '').trim()
  if (!next) return false
  if (next !== activeProfileId) {
    // Nothing is cached across a switch: the quality, the cookie and the
    // account all belong to the profile that was active when they were read.
    activeProfileId = next
  }
  return true
}

export function activeProfile(): string {
  return activeProfileId
}

export function profileHasSession(profileId: string): boolean {
  return hasSession(profileId)
}

// --- status -------------------------------------------------------------

/**
 * Whether the upstream service is actually reachable.
 *
 * 原来是同步的 `require`，换包之后变成「子进程起没起来」，只能异步问一次。结果缓存
 * 在 `loaded` 里，所以只有第一次调用会等启动；失败不缓存，下一次调用会重新尝试
 * （`local-server` 自己带 30 秒退避，不会变成忙等）。
 */
let loadDetail = ''
let loaded = false

async function ensureLoaded(): Promise<boolean> {
  if (loaded) return true
  try {
    const { ensureServer } = await import('./local-server.js')
    const base = await ensureServer()
    if (!base) {
      loadDetail = '本地 QQ 服务没有起来'
      return false
    }
    loaded = true
    loadDetail = ''
    return true
  } catch (error) {
    loadDetail = error instanceof Error ? error.message : String(error)
    return false
  }
}

export async function qqStatus(): Promise<QqStatusResult> {
  const ready = await ensureLoaded()
  const loggedIn = ready && hasSession(activeProfileId)
  const detail = ready ? '' : `QQ 音乐接口不可用：${loadDetail}`
  return detail ? { ready, loggedIn, detail } : { ready, loggedIn }
}

// --- search -------------------------------------------------------------

export async function qqSearch(
  keywords: string,
  type: 'song' | 'album' | 'artist',
  limit = 50
): Promise<QqSearchResult> {
  // 真正的等待发生在 requestSearch 里；这里只是尽量把「服务没起来」记下来。
  void ensureLoaded()
  const response = await requestSearch({ keywords, limit })
  const result = normalizeSearch(response, limit)

  // 走 rememberAll 而不是逐首 remember：搜索结果里带着 `album.mid`，那是之后
  // 打开专辑页的唯一凭据（`qqAlbum(id)` 只认 id→mid 表，查不到就返回 null，
  // 页面会显示「这张专辑没有取到内容」）。以前这里只记歌不记专辑，于是首页
  // 推荐专辑点得进去、搜索页点进去是空的。
  rememberAll(result.songs)
  // `type` does not reach upstream: `requestSearch` fixes `type: 'song'`
  // (see transport.ts) and reshapes the answer into the pre-migration
  // envelope, so the sections are identical for every value. Upstream could
  // serve the other kinds - /search?type=singer|album|playlist all answer -
  // but no caller asks for them yet. See `normalize.normalizeSearch`.
  void type
  return result
}

function remember(songId: number, songmid: string, mediaMid: string, paid: boolean): void {
  if (!songId || !songmid) return
  if (songIndex.size >= SONG_INDEX_LIMIT) {
    const oldest = songIndex.keys().next()
    if (!oldest.done) songIndex.delete(oldest.value)
  }
  songIndex.set(songId, { songmid, mediaMid, paid })
}

/**
 * Recover the `songmid` for whatever the renderer passes.
 *
 * A mid is used as-is; a numeric id is looked up in what this session has seen.
 * Returning '' means "cannot play this", which is answered with an honest
 * message rather than a request that upstream will refuse for the wrong reason.
 */
function resolveSongmid(songId: string | number): string {
  if (typeof songId === 'string' && songId && !/^\d+$/.test(songId)) return songId
  const numeric = typeof songId === 'number' ? songId : Number(songId)
  if (!Number.isFinite(numeric)) return ''
  return songIndex.get(numeric)?.songmid ?? ''
}

// --- playback -----------------------------------------------------------

/**
 * Resolve a playable address.
 *
 * The ladder is the whole point: upstream refuses a tier it will not serve with
 * an empty `purl` and no error, so a request for the default `exhigh` on a
 * signed-out machine is refused even for a free track (verified live: 320k and
 * FLAC answer `result: 104003` while 128k succeeds). Walking down to the free
 * tier is what makes QQ playable at all; the refusal is only reported once the
 * last tier is refused too, which is also when it becomes true that the *track*
 * is restricted rather than the tier.
 */
export async function qqStreamUrl(
  songId: string | number,
  quality?: QqQuality
): Promise<QqStreamResult> {
  const state = readState(activeProfileId)
  const requested = quality ?? state.quality
  const songmid = resolveSongmid(songId)
  if (!songmid) {
    return {
      ok: false,
      reason: 'unknown',
      message: '无法确定这首歌的 QQ 音乐编号，请重新搜索后再播放'
    }
  }

  const known = songIndex.get(typeof songId === 'number' ? songId : Number(songId))
  const mediaMid = known?.mediaMid ?? ''
  const paidHint = known?.paid ?? false
  const loggedIn = state.cookie.length > 0

  const attempt = (cookie: string, signedIn: boolean) =>
    playLadder({
      songmid,
      mediaMid,
      quality: requested,
      paidHint,
      cookie,
      loggedIn: signedIn
    })

  const first = await attempt(state.cookie, loggedIn)
  // 成功，或与登录无关的失败（网络 / 限流）：原样交回。
  if (first.result.ok || !loggedIn) return first.result
  if (!first.rejected && first.result.reason !== 'login-required') return first.result

  /*
   * 存着的 token 被本地服务拒了（401），或者它已经不算登录。这份凭证再也换不到
   * 地址，留着只会让界面显示「已登录」，而每首歌先在登录档上失败一次 —— 清掉它，
   * 账号区就能如实回到未登录。
   *
   * 再按匿名走一遍梯子：免费曲在匿名档能正常播；VIP 曲拿到 104003，按「需要登录」
   * 而不是「原因未知」报出。只有 401 才清会话；code 1000 只触发匿名重试，免得一次
   * 后台抖动把人登出。
   */
  if (first.rejected) forgetRejectedSession(activeProfileId, 'play')
  return (await attempt('', false)).result
}

/**
 * 走一遍音质梯子，返回最后一次的结果。
 *
 * `rejected` 记的是「上游明确拒绝了这个 token」（401），和「这一档没给流」是两件
 * 事：前者是整条会话的问题，三档都试只会重复同一个拒绝，所以见到就停。
 */
async function playLadder(input: {
  songmid: string
  mediaMid: string
  quality: QqQuality
  paidHint: boolean
  cookie: string
  loggedIn: boolean
}): Promise<{ result: QqStreamResult; rejected: boolean }> {
  let lastReason: QqFailureReason | null = null
  let lastMessage = ''

  for (const tier of tierLadder(input.quality)) {
    const format = TIER_FORMATS[tier]
    let info
    try {
      info = playInfoOf(
        await requestPlay({
          songmid: input.songmid,
          quality: format.format,
          mediaMid: input.mediaMid,
          cookie: input.cookie
        })
      )
    } catch (error) {
      // A transport failure is not a tier problem, so walking further down
      // would just repeat the same failure three times.
      const reason = classifyStreamFailure({ error })
      return {
        result: { ok: false, reason, message: describeFailure(reason) },
        rejected: false
      }
    }

    if (info.url) {
      return {
        result: {
          ok: true,
          url: info.url,
          quality: input.quality,
          // The tier actually delivered, not the one asked for.
          level: tier,
          br: format.bitrate,
          lossless: format.lossless,
          trial: false
        },
        rejected: false
      }
    }

    const code = info.envelopeCode ?? info.requestCode
    const reason = classifyStreamFailure({
      code,
      result: info.result,
      purl: info.purl,
      paidHint: input.paidHint,
      loggedIn: input.loggedIn
    })
    lastReason = reason
    lastMessage = describeFailure(reason)
    // 401 与音质无关，降档不会变好。
    if (code === 401) {
      return { result: { ok: false, reason, message: lastMessage }, rejected: true }
    }
  }

  return {
    result: {
      ok: false,
      reason: lastReason ?? 'unknown',
      message: lastMessage || describeFailure('unknown')
    },
    rejected: false
  }
}

/**
 * 删掉一个被本地服务明确拒绝（401）的会话。
 *
 * 只在 401 时调用：包只有在会话表里找不到这个 token 时才回 401，说明这份凭证再也
 * 换不到任何东西。其它失败（5xx、网络）可能是暂时的，绝不能拿它登出用户。
 */
function forgetRejectedSession(profileId: string, source: string): void {
  if (!hasSession(profileId)) return
  log('qq session rejected on ' + source + ' -> signing out')
  clearSession(profileId)
}

// --- lyrics -------------------------------------------------------------

/**
 * Lyrics: the original and the translation as two separate LRC documents.
 *
 * They are not merged here. The two documents routinely start their lines half
 * a second apart (the original is written per sung syllable), and only the
 * renderer's align step can pair them without dropping lines.
 */
export async function qqLyrics(
  songId: string | number
): Promise<{ lrc: string | null; translation: string | null } | null> {
  const state = readState(activeProfileId)
  const songmid = resolveSongmid(songId)
  const numeric = typeof songId === 'number' ? songId : Number(songId)

  try {
    const response = await requestLyric({
      // The lyric route accepts either identifier, unlike the play route.
      songmid,
      songid: songmid ? '' : Number.isFinite(numeric) ? String(numeric) : '',
      cookie: state.cookie
    })
    return normalizeLyrics(response)
  } catch (error) {
    console.error('[aurora] qq lyric lookup failed', error instanceof Error ? error.message : error)
    return null
  }
}

// --- comments -----------------------------------------------------------

/**
 * A song's comments, one page at a time.
 *
 * The comment pool is keyed by the numeric song id (`topid`), not the songmid:
 * handing that endpoint a mid yields an empty list instead of an error, so a
 * wrong id fails silently. The upstream package's `/comment/hot` route already
 * turns the web endpoint's GB2312 payload into JSON, so no decoding here.
 */
export async function qqComments(
  songId: string | number,
  cursor = '',
  limit = 20
): Promise<CommentPage | null> {
  const numeric = typeof songId === 'number' ? songId : Number(songId)
  if (!Number.isFinite(numeric) || numeric <= 0) return null
  const offset = Math.max(0, Math.trunc(Number(cursor) || 0))

  try {
    const response = await requestComments({
      songId: String(Math.trunc(numeric)),
      offset,
      limit
    })
    const body = asObject(asObject(response).body)
    // An empty page comes back as a non-200 code; for the page that means "no
    // comments yet", not a failure, so the empty page is the honest answer.
    if (asCount(body.code) !== 200) return emptyPage()

    const comments = asList(body.comments)
      .map((entry) => {
        const raw = asObject(entry)
        const text = asText(raw.content)
        const id = asText(raw.id)
        if (!id || !text) return null
        const comment: OnlineComment = {
          id,
          author: asText(raw.nick) || '匿名用户',
          avatar: asText(raw.avatar) || null,
          text,
          likes: asCount(raw.praiseCount),
          replies: asCount(raw.replyCount),
          time: asSeconds(raw.time),
          featured: false
        }
        return comment
      })
      .filter((entry): entry is OnlineComment => entry !== null)

    const total = asCount(body.total)
    const more = body.more === true
    return {
      comments,
      total: total > 0 ? total : null,
      hasMore: more,
      cursor: more && comments.length > 0 ? String(offset + comments.length) : ''
    }
  } catch (error) {
    console.error('[aurora] qq comments failed', error instanceof Error ? error.message : error)
    return null
  }
}

/** QQ 音乐一条评论的字数上限（网页版提示 500 字）。 */
const QQ_COMMENT_MAX_LENGTH = 500

/**
 * 发一条评论到 QQ 音乐。
 *
 * 写接口要 cookie、uin、authst 三样（QQ 的写操作都走安卓 comm），缺一样就当
 * 没登录。上游只回一个数字 code，`1000` 是未登录，其余是拒绝理由；这里把
 * 它翻成人话，界面照原样显示。
 *
 * 不在这里读回核对：评论要过审核，写成功也可能暂时读不到，读回只会让「发出去
 * 了」被误报成失败。
 */
export async function qqCommentSend(
  songId: string | number,
  content: string
): Promise<CommentWriteResult> {
  const numeric = typeof songId === 'number' ? songId : Number(songId)
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return { ok: false, message: '歌曲 ID 无效' }
  }
  const text = content.trim()
  if (!text) return { ok: false, message: '先写点什么' }
  if (text.length > QQ_COMMENT_MAX_LENGTH) {
    return { ok: false, message: `最多 ${QQ_COMMENT_MAX_LENGTH} 字` }
  }

  const auth = credential()
  if (!auth) return { ok: false, message: '登录 QQ 音乐后才能发评论' }

  try {
    const answer = await requestCommentSend({
      uin: auth.uin,
      cookie: auth.cookie,
      authst: auth.authst,
      songId: Math.trunc(numeric),
      content: text
    })
    if (answer.code === 0) return { ok: true, message: '' }
    if (answer.code === 1000) return { ok: false, message: '登录 QQ 音乐后才能发评论' }
    return { ok: false, message: `没发出去（${answer.code}）` }
  } catch (error) {
    log('qq comment send failed ' + messageOf(error))
    return { ok: false, message: '没发出去，稍后再试' }
  }
}

// --- login --------------------------------------------------------------

/**
 * The pending QR code, keyed by an opaque token.
 *
 * The renderer only ever sees `key`, so the `ptqrtoken`/`qrsig` pair the poll
 * needs never has to survive a round trip through the page. One login at a time
 * is all the interface can start, so this is a single slot rather than a map.
 */
let pendingQr: { key: string; ptqrtoken: string; qrsig: string; at: number } | null = null
const QR_TTL_MS = 5 * 60 * 1000

export async function qqQrCreate(): Promise<QqQrSession> {
  void ensureLoaded()
  const response = await requestLoginQr()
  const qr = normalizeQr(response)
  if (!qr) return { key: '', imageDataUrl: '' }

  const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  pendingQr = { key, ptqrtoken: qr.ptqrtoken, qrsig: qr.qrsig, at: Date.now() }
  return { key, imageDataUrl: qr.imageDataUrl }
}

export async function qqQrCheck(key: string): Promise<QqQrResult> {
  const pending = pendingQr
  if (!pending || pending.key !== key) {
    // A key this process never issued, or one from a previous run.
    return { status: 'expired', message: '二维码已失效，请重新获取' }
  }
  if (Date.now() - pending.at > QR_TTL_MS) {
    pendingQr = null
    return { status: 'expired', message: '二维码已过期，请重新获取' }
  }

  const checked = readQrCheck(await requestLoginQrCheck(pending))
  if (checked.confirmed) {
    pendingQr = null
    const cookie = checked.session?.cookie ?? ''
    const uin = checked.session?.uin ?? cookieValue(cookie, 'uin', 'qqmusic_uin')
    writeState(activeProfileId, {
      cookie,
      uin: uinDigits(uin),
      euin: checked.session?.euin ?? '',
      // A fresh login invalidates any membership answer from the previous one.
      vip: null,
      vipCheckedAt: 0
    })
    const account = await qqLoginStatus()
    return { status: 'confirmed', account: account ?? undefined }
  }
  if (checked.expired) {
    pendingQr = null
    return { status: 'expired', message: checked.message || '二维码已过期，请重新获取' }
  }
  /*
   * Upstream only reports "logged in", "expired" and "not scanned yet" - there
   * is no separate "scanned, waiting for the phone" state - so `scanned` is
   * never produced for QQ. The message upstream sent is passed through so the
   * interface can still say something specific.
   */
  return { status: 'waiting', message: checked.message }
}

/**
 * Who this profile is signed in as.
 *
 * Three outcomes, and keeping them apart is the point:
 *  - upstream answers a profile        -> that account, merged into the session
 *  - upstream answers "not signed in"  -> null, but the cookie is *kept*. Only
 *    `logout()` forgets a credential; a rejected probe is not proof the user
 *    wants to be signed out, and deleting on a bad probe would log people out
 *    over a network blip.
 *  - the probe fails for any other reason -> whatever was already known, so a
 *    blip cannot make the account disappear.
 */
export async function qqLoginStatus(): Promise<QqAccount | null> {
  return await accountOf(activeProfileId)
}

/** 读带 status 的响应信封；requestAccount 用它区分 401 与其它失败。 */
function statusOf(response: unknown): number | null {
  if (!response || typeof response !== 'object') return null
  const status = (response as { status?: unknown }).status
  return typeof status === 'number' && Number.isFinite(status) ? status : null
}

async function accountOf(profileId: string): Promise<QqAccount | null> {
  const state = readState(profileId)
  if (!state.cookie) return null

  const stored = accountFrom(state)
  const known = state.uin || uinDigits(cookieValue(state.cookie, 'uin', 'qqmusic_uin'))

  try {
    /*
     * 这里以前是 `if (!uin) return stored`，而会话 token 本身不带 uin —— 于是探针
     * 永远发不出去，uin 也就永远补不上，自己的歌单与写接口跟着一起失效。探针只需要
     * token，所以先问，再从 profile 里的 musicid 取 uin。
     */
    const response = await requestAccount({ uin: known, cookie: state.cookie })
    /*
     * 401 是本地服务说「会话表里没有这个 token」，凭证已经换不到任何东西，界面不该
     * 再显示「已登录」。5xx 与网络失败仍走下面的保留分支：一次抖动不能把人登出。
     */
    if (statusOf(response) === 401) {
      forgetRejectedSession(profileId, 'account probe')
      return null
    }
    const probe = readAccountProbe(response)
    if (!probe.authenticated) return null

    const uin = known || uinDigits(probe.uin)
    // 探针答了但没给 id：保留已知账号，别写一个空 uin 把登录态弄丢。
    if (!uin) return stored

    const patch: Parameters<typeof writeState>[1] = {
      nickname: probe.nickname || state.nickname,
      avatarUrl: probe.avatarUrl ?? state.avatarUrl,
      uin
    }
    if (probe.level !== null) patch.level = probe.level

    // The membership answer is asked separately and merged only when it really
    // answered: a failed probe must never overwrite the last known value.
    const vip = await membershipOf(state.cookie, state.vip, state.vipCheckedAt)
    if (vip.vip !== null) {
      patch.vip = vip.vip
      patch.vipCheckedAt = vip.checkedAt
    }

    const next = writeState(profileId, patch)
    return accountFrom(next)
  } catch (error) {
    console.error(
      '[aurora] qq account probe failed, keeping the stored account',
      error instanceof Error ? error.message : error
    )
    return stored
  }
}

/**
 * The membership flag, with a grace window.
 *
 * Mineradio's lesson, applied: a membership check that fails must not be cached,
 * because caching "not a member" turns one bad request into a paying user being
 * told their membership lapsed. So the answer is only *written* when upstream
 * actually answered, and a successful answer is believed for ten minutes before
 * it is asked again.
 */
async function membershipOf(
  cookie: string,
  previous: boolean | null,
  checkedAt: number
): Promise<{ vip: boolean | null; checkedAt: number }> {
  if (previous !== null && Date.now() - checkedAt < VIP_TTL_MS) {
    return { vip: previous, checkedAt }
  }
  try {
    const probe = readVipProbe(await requestVipInfo({ cookie }))
    // `answered` is what keeps a blip from becoming an answer: the endpoint is
    // a public configuration blob that answers `code: 0` even to a bogus
    // cookie, so only its own request code decides whether it spoke.
    if (!probe.answered || probe.vip === null) return { vip: previous, checkedAt }
    return { vip: probe.vip, checkedAt: Date.now() }
  } catch {
    return { vip: previous, checkedAt }
  }
}

/** The account a *specific* profile is signed in as, for the profiles screen. */
export async function qqAccountFor(profileId: string): Promise<QqAccount | null> {
  const previous = activeProfileId
  try {
    setActiveProfile(profileId)
    return await accountOf(activeProfileId)
  } finally {
    activeProfileId = previous
  }
}

export async function qqLogout(): Promise<boolean> {
  clearSession(activeProfileId)
  // A pending QR belongs to the account that was just signed out.
  pendingQr = null
  return true
}

/** Sign a specific profile out without disturbing the active one. */
export function qqLogoutProfile(profileId: string): boolean {
  clearSession(profileId)
  if (profileId === activeProfileId) pendingQr = null
  return true
}

// --- quality ------------------------------------------------------------

export function qqGetQuality(): QqQuality {
  return readState(activeProfileId).quality
}

export function qqSetQuality(quality: QqQuality): QqQuality {
  return writeState(activeProfileId, { quality }).quality
}

// --- helpers ------------------------------------------------------------

function accountFrom(state: {
  uin: string
  nickname: string
  avatarUrl: string | null
  vip: boolean | null
  level: number
}): QqAccount {
  return {
    id: Number(uinDigits(state.uin)) || 0,
    nickname: state.nickname || 'QQ 音乐用户',
    avatarUrl: state.avatarUrl,
    vip: state.vip,
    level: state.level
  }
}
// --- library ------------------------------------------------------------

/**
 * The profile's own playlists.
 *
 * Signed out there is nothing to list, so the cookie check comes first and costs
 * no request. A failure answers `[]` rather than throwing, for the same reason
 * every other method here does: a library that cannot be read must look empty,
 * not like a dead screen.
 */
export async function qqMyPlaylists(limit = 60): Promise<QqPlaylistSummary[]> {
  const state = readState(activeProfileId)
  if (!state.cookie) return []
  const uin = state.uin || uinDigits(cookieValue(state.cookie, 'uin', 'qqmusic_uin'))
  if (!uin) return []

  try {
    const response = await requestMyPlaylists({ uin, cookie: state.cookie, limit })
    return normalizePlaylists(response)
  } catch (error) {
    console.error('[aurora] qq playlist list failed', messageOf(error))
    return []
  }
}

/**
 * 平台推荐位上的 QQ 歌单。
 *
 * 只从 Mac 版首页「为你推荐」那一栏取：登录账号的第一张是「今日私享」，后面
 * 是「每个周五听点新的」这类个人向歌单。取不到就空着——公开榜不是「按你的
 * 口味推」，榜单以后单独开一页，不塞进这里。
 */
export async function qqRecommendPlaylists(limit = 12): Promise<QqPlaylistSummary[]> {
  if (!hasSession(activeProfileId)) return []
  const state = readState(activeProfileId)
  if (!state.cookie) return []
  try {
    const rows = await requestMacHomePlaylists({ cookie: state.cookie })
    // 「今日私享」是日推，不该出现在推荐歌单里；其余按页面顺序取。
    const picks = rows.filter((row) => !row.name.includes('今日私享')).slice(0, limit)
    log('qq recmd pl mac rows=' + picks.length)
    return picks.map((row) => ({
      id: Number(row.rid),
      name: row.name,
      coverUrl: row.cover,
      trackCount: 0,
      creator: '',
      owned: false
    }))
  } catch (error) {
    log('qq recmd pl mac failed ' + messageOf(error))
    return []
  }
}

/** One playlist's songs. Rows are remembered like search results, so they play. */
export async function qqPlaylistTracks(disstid: string | number): Promise<QqSong[]> {
  const id = String(disstid ?? '').trim()
  if (!id) return []
  const state = readState(activeProfileId)

  /*
   * 榜与歌单共用这一个入口，靠编号区分：榜的 topId 是三四位数（4、26、62），
   * 歌单的 disstid 是十位数（9793639801）。所以小的走榜详情，大的走歌单详情。
   */
  const numeric = Number(id)
  if (Number.isFinite(numeric) && numeric > 0 && numeric < 100000) {
    /* 先走免登录的 fcg 接口；上游网关抽风时再退回要登录态的 musicu。 */
    try {
      const songs = await qqToplistSongs(numeric, 100)
      if (songs.length > 0) return rememberAll(songs)
    } catch (error) {
      console.error('[aurora] qq top list fcg failed', messageOf(error))
    }
    try {
      const response = await requestTopDetail({ topId: numeric, limit: 100 })
      return rememberAll(normalizeTopDetail(response))
    } catch (error) {
      console.error('[aurora] qq top list detail failed', messageOf(error))
      return []
    }
  }

  try {
    const response = await requestPlaylistTracks({ disstid: id, cookie: state.cookie })
    rememberCreator(String(id), response)
    return rememberAll(normalizePlaylistTracks(response))
  } catch (error) {
    console.error('[aurora] qq playlist detail failed', messageOf(error))
    return []
  }
}

/** 歌单创建者。详情响应里 `cdlist[0].nick`/`nickname` 实测有值（官方歌单也一样）。 */
const playlistCreators = new Map<string, string>()

function rememberCreator(disstid: string, response: unknown): string {
  const wrap = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const body = wrap(wrap(response).body)
  const cdlist = wrap(body.response).cdlist
  const owner = wrap(Array.isArray(cdlist) ? cdlist[0] : undefined)
  const name = [owner.nickname, owner.nick, wrap(owner.creator).name].find(
    (value): value is string => typeof value === 'string' && value !== ''
  )
  if (name) playlistCreators.set(disstid, name)
  return name ?? ''
}

/** 推荐歌单的列表项不带作者，打开详情时补问一次。 */
export async function qqPlaylistCreator(id: number): Promise<string> {
  const key = String(id)
  const cached = playlistCreators.get(key)
  if (cached) return cached
  const state = readState(activeProfileId)
  if (!state.cookie) return ''
  try {
    const response = await requestPlaylistTracks({ disstid: key, cookie: state.cookie })
    return rememberCreator(key, response)
  } catch (error) {
    log(`[aurora] qq playlist creator failed ${messageOf(error)}`)
    return ''
  }
}

/**
 * Album numeric id -> mid, learned from every list that carried both.
 *
 * The detail and tracklist routes accept the mid only, while the rest of the app
 * addresses albums by number. Anything opened from a shelf or a search result has
 * been through here, so the lookup works; an id seen nowhere answers null rather
 * than inventing a mid.
 */
const albumMids = new Map<number, string>()

/** Remember the pair so a later detail call can resolve it. */
function rememberAlbum(id: number, mid: string): void {
  if (id && mid) albumMids.set(id, mid)
}

/**
 * Albums this profile collected on the platform.
 *
 * Signed out answers an empty shelf, never an error: the collections page shows
 * what exists rather than a failure notice, and the platform card already says
 * "not signed in".
 */
export async function qqCollectedAlbums(limit = 200): Promise<QqCollectedAlbum[]> {
  const state = readState(activeProfileId)
  if (!state.cookie) return []
  const uin = state.uin || uinDigits(cookieValue(state.cookie, 'uin', 'qqmusic_uin'))
  if (!uin) return []

  try {
    const response = await requestCollectedAlbums({ uin, cookie: state.cookie, limit })
    const albums = normalizeCollectedAlbums(response)
    for (const album of albums) rememberAlbum(album.id, album.mid)
    return albums
  } catch (error) {
    console.error('[aurora] qq album shelf failed', messageOf(error))
    return []
  }
}

/**
 * Singers this profile follows, or an empty list.
 *
 * 走 `music.concern.RelationList` / `GetFollowSingerList`（2026-11-15 真机确认：
 * 用户的 74 位关注歌手，字段 `MID` / `Name` / `AvatarUrl`）。登录失效或上游
 * 改形状时 normalize 认不出行、给空数组——这里不当错误，页面会落到「没读到
 * 关注」那一种说法上。
 */
export async function qqFollowedArtists(limit = 100): Promise<QqFollowedArtist[]> {
  const state = readState(activeProfileId)
  if (!state.cookie) return []
  const uin = state.uin || uinDigits(cookieValue(state.cookie, 'uin', 'qqmusic_uin'))
  if (!uin) return []

  try {
    const response = await requestFollowedArtists({ uin, cookie: state.cookie, limit })
    return normalizeFollowedArtists(response)
  } catch (error) {
    console.error('[aurora] qq followed artists failed', messageOf(error))
    return []
  }
}

/**
 * One album with its tracklist, or null when it cannot be resolved.
 *
 * Two requests on purpose: the head carries the name, cover, year and brief, and
 * the tracklist is a separate paged route. Rows are remembered so the page can
 * play them without a second round-trip per song.
 */
export async function qqAlbum(
  id: number
): Promise<QqAlbumBundle | null> {
  const mid = albumMids.get(id)
  if (!mid) return null

  try {
    const [head, rows] = await Promise.all([
      requestAlbumInfo({ albummid: mid }),
      requestAlbumSongs({ albummid: mid })
    ])
    const detail = normalizeAlbumInfo(head, mid)
    if (!detail) return null
    rememberAlbum(detail.id, mid)
    return { detail, songs: rememberAll(normalizeAlbumSongs(rows)) }
  } catch (error) {
    log('qq album failed ' + messageOf(error))
    return null
  }
}

/**
 * The new-song shelf, signed in or not.
 *
 * The route is public, so this is the one "recommendation" that works for a
 * signed-out library - which makes it worth showing on the home page even when
 * the account card says "not signed in".
 */
export async function qqNewSongs(limit = 20): Promise<QqSong[]> {
  try {
    const response = await requestNewSongs({ limit })
    return rememberAll(normalizeNewSongs(response, limit))
  } catch (error) {
    log('qq new songs failed ' + messageOf(error))
    return []
  }
}

/**
 * The account's daily recommendation.
 *
 * 换了一条路：`get_recommend` 现在对所有人回 500003（见 transport 里
 * requestDailyPlaylistId 的注释），改成从 Mac 首页找「今日私享」歌单，再按普通
 * 歌单取曲目。老接口仍留在后面当退路——哪天它恢复了就能自己回来，两头都空时再
 * 由上层退到公开新歌。
 */
export async function qqDaily(): Promise<QqSong[]> {
  const state = readState(activeProfileId)
  if (!state.cookie) return []
  const uin = state.uin || uinDigits(cookieValue(state.cookie, 'uin', 'qqmusic_uin'))
  if (!uin) return []
  try {
    const disstid = await requestDailyPlaylistId({ cookie: state.cookie }).catch(() => null)
    if (disstid) {
      const detail = await requestPlaylistTracks({ disstid, cookie: state.cookie })
      const rows = normalizePlaylistTracks(detail)
      if (rows.length > 0) {
        log('qq daily via today-pl ' + disstid + ' rows=' + rows.length)
        return rememberAll(rows)
      }
      log('qq daily playlist empty ' + disstid)
    }
    const response = await requestDailyRecommend({ uin, cookie: state.cookie })
    const rows = normalizeSongCollection(response)
    if (rows.length === 0) log('qq daily empty ' + JSON.stringify(response).slice(0, 1000))
    return rememberAll(rows)
  } catch (error) {
    log('qq daily failed ' + messageOf(error))
    return []
  }
}

/** 按 songmid 反查数字 id（评论接口只认数字 id）。查不到返回 0。 */
export function qqSongIdOfMid(songmid: string): number {
  if (!songmid) return 0
  for (const [id, row] of songIndex) {
    if (row.songmid === songmid) return id
  }
  return 0
}

/** "我喜欢的音乐" on this account. */
/**
 * 按 songmid 写收藏。
 *
 * 写接口要数字 id 与 mid 一对，而统一 Track 的 nativeId 是 mid，数字 id 从
 * 本进程见过的歌里反查（songIndex，和播放共用）。查不到就不写。
 */
export async function qqLikeByMid(songmid: string, liked: boolean): Promise<boolean> {
  if (!songmid) return false
  for (const [id, row] of songIndex) {
    if (row.songmid === songmid) return qqLike(id, liked)
  }
  return false
}
export async function qqLiked(): Promise<QqSong[]> {
  const state = readState(activeProfileId)
  if (!state.cookie) return []
  const uin = state.uin || uinDigits(cookieValue(state.cookie, 'uin', 'qqmusic_uin'))
  if (!uin) return []

  try {
    /*
     * 两步：这个接口只给「我喜欢」歌单的摘要（disstid + 67 首），曲目要再问一次
     * songListDetail。直接拿摘要当歌单解析，结果永远是 0 首。
     */
    const head = await requestLikedSongs({ uin, cookie: state.cookie })
    const disstid = likedPlaylistId(head)
    if (!disstid) return []
    const tracks = await requestPlaylistTracks({ disstid, cookie: state.cookie })
    return rememberAll(normalizePlaylistTracks(tracks))
  } catch (error) {
    console.error('[aurora] qq liked list failed', messageOf(error))
    // 登录着却读失败：交给上层报「没读到」，别伪装成「0 首」。
    throw error
  }
}




/**
 * QQ 的 g_tk：把 skey 逐字符累进 32 位哈希，取低 31 位。
 *
 * 网页版每个写请求都带这个数，算法是公开的（同为 hash33 的变体）；写错了上游
 * 只会答一个 500026，所以放在一处，别各写一遍。返回十进制字符串——comm 里按数字用。
 */
function hash33(value: string): string {
  let hash = 5381
  for (let index = 0; index < value.length; index += 1) {
    hash += (hash << 5) + value.charCodeAt(index)
  }
  return String(hash & 0x7fffffff)
}



/**
 * 写操作要的三样：cookie、uin、authst。authst 就是 cookie 里的 qqmusic_key
 * （网易那套叫 p_skey 的地方），安卓 comm 用它认人；没有它写不进去，所以缺一样
 * 就当没登录处理。
 */
function credential(): { uin: string; cookie: string; authst: string } | null {
  const state = readState(activeProfileId)
  if (!state.cookie) return null
  const uin = state.uin || uinDigits(cookieValue(state.cookie, 'uin', 'qqmusic_uin'))
  if (!uin) return null
  const authst =
    cookieValue(state.cookie, 'p_skey') ||
    cookieValue(state.cookie, 'qqmusic_key', 'qm_keyst') ||
    cookieValue(state.cookie, 'skey') ||
    ''
  if (!authst) return null
  return { uin, cookie: state.cookie, authst }
}

/**
 * 在 Aurora 里点红心，等于在 QQ 音乐里点红心。
 *
 * 写接口要 id 与 mid 一对，而渲染层只带数字 id，mid 从这次会话见过的歌里找
 * （`songIndex`，和播放走的是同一份缓存）。找不到就不写：拿错 mid 去写比不写更糟。
 *
 * 返回 false 表示「没写成」——没登录、mid 不明、上游拒了、写完读不回来，都算。
 * 界面据此提示，不会把没发生的事说成发生了。
 */
export async function qqLike(songId: number, liked: boolean): Promise<boolean> {
  const auth = credential()
  if (!auth) return false
  const uin = auth.uin

  const cached = songIndex.get(songId)
  const mid = cached?.songmid ?? ''
  if (!mid) {
    log('qq like missing mid ' + songId)
    return false
  }

  /*
   * 写接口要 g_tk：由 cookie 里的 p_skey（或 qqmusic_key / qm_keyst）经 hash33 算出。
   * 没有它，同样的请求会从 80105 变成 500026——两种都是「没写成」，所以这里先算好。
   */
  const gtk = hash33(auth.authst)

  try {
    const result = await requestSongLike({
      uin,
      cookie: auth.cookie,
      authst: auth.authst,
      gtk,
      id: songId,
      mid,
      liked
    })
    if (!result.ok) log('qq like failed ' + songId + ' ' + (result.detail ?? ''))
    return result.ok
  } catch (error) {
    // 网络失败时真正的原因在 `cause` 里（ECONNRESET / DNS / 超时），只记 message 全是
    // 「fetch failed」，等于什么都没记。
    log('qq like failed ' + messageOf(error) + ' ' + messageOf((error as { cause?: unknown }).cause))
    return false
  }
}

/**
 * Record every row so a list fetched in one call can be played from another.
 *
 * Albums are remembered here too, not just in the shelf: a tracklist row carries
 * both the numeric album id and its mid, and the album page is only addressable
 * by mid. Learning the pair only when the shelf or the album page itself ran
 * meant that opening an album from a song - the common way in - always missed.
 */
function rememberAll(songs: QqSong[]): QqSong[] {
  for (const song of songs) {
    remember(song.id, song.songmid, song.mediaMid, song.paid)
    if (song.album?.id && song.album?.mid) rememberAlbum(song.album.id, song.album.mid)
  }
  return songs
}

function messageOf(error: unknown): string {
  return errorText(error)
}
// --- 歌单写 --------------------------------------------------------------
//
// 界面上歌单的 id 是 `tid`（dissid）；写要 `dirId`，由 transport 每次现读一次换出来。
// 这里只做「取凭证 → 转发 → 记日志」，判断权限与读回核对都在 transport 里。

export async function qqOwnedPlaylists(): Promise<QqOwnedPlaylist[]> {
  const auth = credential()
  if (!auth) return []
  try {
    return await requestOwnedPlaylists(auth)
  } catch (error) {
    log('qq playlists failed ' + messageOf(error) + ' ' + messageOf((error as { cause?: unknown }).cause))
    return []
  }
}

export async function qqPlaylistCreate(name: string): Promise<{ id: number; name: string } | null> {
  const auth = credential()
  if (!auth) return null
  try {
    const made = await requestPlaylistCreate(auth, name)
    if (!made) return null
    return { id: made.tid, name }
  } catch (error) {
    log('qq playlist create failed ' + messageOf(error))
    return null
  }
}

export async function qqPlaylistDelete(tid: number): Promise<boolean> {
  const auth = credential()
  if (!auth) return false
  try {
    return await requestPlaylistDelete(auth, tid)
  } catch (error) {
    log('qq playlist delete failed ' + messageOf(error))
    return false
  }
}

export async function qqPlaylistTracksEdit(tid: number, songIds: number[], add: boolean): Promise<boolean> {
  const auth = credential()
  if (!auth) return false
  try {
    return await requestPlaylistTracksEdit(auth, tid, songIds, add)
  } catch (error) {
    log('qq playlist tracks failed ' + messageOf(error))
    return false
  }
}

export async function qqPlaylistRename(tid: number, name: string): Promise<boolean> {
  const auth = credential()
  if (!auth) return false
  try {
    return await requestPlaylistRename(auth, tid, name)
  } catch (error) {
    log('qq playlist rename failed ' + messageOf(error))
    return false
  }
}

/** QQ 的榜用编号区分；只列主流的几个，全列会让榜单页拉十几次。 */
export const QQ_TOPLIST_IDS = [26, 27, 62, 4, 58, 57, 60, 65, 64, 28]

export type QqToplist = {
  id: number
  name: string
  cover: string
  updateTime: string
  total: number
}

/** 每个榜问一次抬头；拿不到名字的（空榜 / 老榜）直接丢掉。 */
export async function qqToplists(): Promise<QqToplist[]> {
  const rows = await Promise.all(
    QQ_TOPLIST_IDS.map(async (id) => {
      const meta = await requestToplistMeta(id)
      if (!meta) return null
      return { id, name: meta.title, cover: meta.cover, updateTime: meta.updateTime, total: meta.total }
    })
  )
  return rows.filter((row): row is QqToplist => row !== null)
}
/** 一个榜的曲目。fcg 老接口免登录可用，musicu 那条要登录，先走前者。 */
export async function qqToplistSongs(topId: number, limit = 100): Promise<QqSong[]> {
  const raw = await requestToplistSongs(topId, limit)
  const songs: QqSong[] = raw.map((row) => {
    const albumMid = row.albummid
    return {
      id: row.songid,
      songId: row.songid,
      songmid: row.songmid,
      mid: row.songmid,
      mediaMid: row.mediaMid || row.songmid,
      name: row.songname,
      artists: row.singers.map((s) => ({ id: s.id, mid: s.mid, name: s.name })),
      album: {
        id: row.albumid,
        mid: albumMid,
        name: row.albumname,
        picUrl: albumMid ? 'https://y.gtimg.cn/music/photo_new/T002R300x300M000' + albumMid + '.jpg' : null
      },
      duration: row.interval,
      fee: row.payplay,
      paid: row.payplay > 0
    }
  })
  return songs
}
