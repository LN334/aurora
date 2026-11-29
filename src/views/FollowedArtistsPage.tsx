import { useMemo, useState } from 'react'
import type { ShellRoute } from '../app/shell'
import {
  anySourceSigned,
  useFollowedArtists,
  useSignedInPlatforms
} from '../features/online/platform-collections'
import { usePresence } from '../features/online/presence'
import { canOpenArtistPage } from '../features/online/registry'
import { remoteImageUrl, sizedImage } from '../features/player/urls'
import { openOnlineArtist } from '../features/refs/navigate'
import { Artwork } from '../ui/Artwork'
import { SourceMarks } from '../ui/SourceMarks'
import { User } from '../ui/icons'
import { EmptyState } from '../ui/EmptyState'
import { ShelfSearch, shelfMatches } from '../ui/ShelfSearch'
import { FILTER_EVENT } from '../ui/filter-event'

/**
 * 关注的艺人。
 *
 * 这一页是平台账号里的关系，不是本机曲库：本机那些艺术家在「本机音乐」的艺人
 * 标签里，两件事不该挤在一个入口。
 *
 * 网易云与 QQ 都有「关注歌手」这条通道，酷狗与汽水没有这种关系。卡片不按平台
 * 分段，一行字说明来源就够了。
 */
export function FollowedArtistsPage({ onNavigate }: { onNavigate(route: ShellRoute): void }) {
  const artists = useFollowedArtists()
  const signed = useSignedInPlatforms()
  const [query, setQuery] = useState('')

  /* 本地过滤：名单已经在手里，输入时不必再打一轮平台接口。 */
  const shown = useMemo(
    () => artists.filter((artist) => shelfMatches(query, artist.name)),
    [artists, query]
  )

  /*
   * 色点说的是「这位艺人在哪些平台上有」。
   *
   * 以前只合并「你同时关注了几家」，于是只关注在网易云的人永远只挂一颗点，哪怕
   * 另外几家也都有他。判据只能去问平台：卡片进视口时搜一轮，答案记七天。
   */
  const targets = useMemo(
    () => shown.map((artist) => ({ key: artist.key, providerId: artist.providerId, name: artist.name })),
    [shown]
  )
  const presence = usePresence('artist', targets)

  /** 关注的那家排第一，其余按平台顺序接在后面。 */
  const sourcesOf = (artist: (typeof shown)[number]): string[] => {
    const extra = presence.marks[artist.key]
    if (!extra || extra.length === 0) return artist.providers
    return [...new Set([...artist.providers, ...extra])]
  }

  /*
   * 空页要说清是哪一种空。
   *
   * 「登录了没有」看所有有这条通道的平台（网易云与 QQ）；都登录了却仍然空，多半
   * 是会话过期（文件还在、能解密，服务端却已经不认了），这时只说「还没有关注」
   * 等于把问题推回给用户。
   *
   * 但文案里不点名平台——用户看到的是「关注艺人」这一页，不是「某家关注艺人」。
   */
  if (artists.length === 0) {
    const anySigned = anySourceSigned('followedArtists', signed)
    return (
      <EmptyState
        stage
        action={
          <button className="rh-btn" type="button" onClick={() => onNavigate({ view: 'me' })}>
            {anySigned ? '去重新登录' : '去登录'}
          </button>
        }
      />
    )
  }

  return (
    <div className="col">
      <section className="rh-sec">
        {/* 同收藏专辑：页头已经写着「关注艺人」，这一行不再复述一遍。 */}
        <div className="shelf-bar">
          <ShelfSearch
          value={query}
          placeholder="搜索艺人"
          onChange={setQuery}
          listenEvent={FILTER_EVENT}
          hideTrigger
        />
          <span className="shelf-bar__count">
            {query.trim() ? `${shown.length} / ${artists.length} 位` : `${artists.length} 位`}
          </span>
        </div>
        {shown.length === 0 ? (
          <p className="shelf-empty">没有匹配的艺人。</p>
        ) : (
          <div className="rh-row" ref={presence.root}>
            {shown.map((artist) => {
              /*
               * 艺人页的 id 是数字（路由里也按数字解析）。酷狗的 singerid 是数字
               * 字符串，转得动；QQ 的关系列表只给 mid（`000djEdv2aAycA`），转不动，
               * 于是那一张卡不挂点击——比点进去报错好。
               */
              const routeId = Number(artist.id)
              // 有 id 还不够：这家平台开不出艺人页时，卡片点下去就是死路。
              const openable =
                Number.isFinite(routeId) && routeId > 0 && canOpenArtistPage(artist.providerId)
              /*
               * 不可点的那几张（QQ 只给 mid，转不成路由用的数字 id）不做成按钮：
               * 按钮点了没反应，比不是按钮更让人以为界面坏了。
               */
              const body = (
                <>
                  <span className="rh-card__art rh-card__art--round" style={{ background: tint(artist.key) }}>
                    <Artwork
                      src={artist.avatarUrl ? remoteImageUrl(sizedImage(artist.avatarUrl, 300), 300) : null}
                      alt=""
                      fallback={<User size={18} />}
                    />
                  </span>
                  <span className="rh-card__title">{artist.name}</span>
                  <span className="rh-card__sub">{subtitle(artist)}</span>
                  {/* 几位艺人合并成一张卡时，下面列全这几家：与收藏专辑同一套标记。 */}
                  {artist.providers.length > 0 ? (
                    <span className="rh-card__marks">
                      <SourceMarks sources={sourcesOf(artist)} />
                    </span>
                  ) : null}
                </>
              )

              return openable ? (
                <button
                  className="rh-card"
                  type="button"
                  key={artist.key}
                  data-presence={artist.key}
                  onClick={(event) => openOnlineArtist(artist.providerId, routeId, event.currentTarget)}
                >
                  {body}
                </button>
              ) : (
                <div className="rh-card rh-card--still" key={artist.key} data-presence={artist.key}>
                  {body}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}

/**
 * 卡片副标题。
 *
 * 上游给计数就照写；一点计数都没有（酷狗的歌手行只给 id 与名字）时说清是哪一家，
 * 而不是写「还没有专辑」——那是我们没拿到这两个数，不是他真的一张都没有。
 */
function subtitle(artist: { albumCount?: number; musicCount?: number }): string {
  const parts: string[] = []
  if (artist.albumCount !== undefined) {
    parts.push(artist.albumCount > 0 ? artist.albumCount + ' 张专辑' : '还没有专辑')
  }
  if (artist.musicCount) parts.push(artist.musicCount + ' 首歌')
  /*
   * 没有数目就不写这一行：这家是谁由下面那排平台标记回答，不再用长名兜底——
   * 同一个平台在这一页叫「酷狗音乐」、在下一行叫「酷狗」，正是要收掉的不统一。
   */
  return parts.join(' · ')
}

/**
 * 头像底：和收藏专辑页同一套按 id 取的低饱和渐变。有图时是加载前的底色，
 * 没图时它就是头像本身——两种情况都不该露出壁纸。
 */
function tint(seed: string): string {
  let h = 0
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0
  const hue = h % 360
  return `linear-gradient(150deg, hsl(${hue} 32% 28% / 0.26), hsl(${(hue + 42) % 360} 28% 14% / 0.34))`
}