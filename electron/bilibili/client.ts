import { createHash } from "node:crypto";
import { qrPngDataUrl } from "./qr";
import { clearSession, readSession, writeSession } from "./session";
import type {
  BilibiliAccount,
  BilibiliFavorite,
  BilibiliFavoriteItem,
  BilibiliQuality,
  BilibiliQrPoll,
  BilibiliStreamResult,
  BilibiliVideo,
} from "./types";

/**
 * B 站：搜视频，取它 DASH 里的音频轨。
 *
 * B 站不是音乐平台，视频就是它的「歌」，所以一条结果 = 一个视频：播放地址来自
 * `playurl` 的 `dash.audio`，封面来自搜索结果（或 `view`），标题里的 `<em>`
 * 是搜索高亮，要洗掉。
 *
 * 三个硬约束：
 *   1. 搜索接口要 WBI 签名（`w_rid` + `wts`），不签会被拒；
 *   2. 没有 buvid 的请求会被风控回 `v_voucher`，那不是「没搜到」；
 *   3. 音频地址绑 UA 与 Referer，缺了 403——播放必须走主进程的
 *      `aurora-remote://` 代理，那里按域名补这两个头。
 *
 * 这里只做游客访问：免费视频不登录就能取到标准/较高档，会员档拿不到时上游
 * 会给能给的最高一档，界面显示的是真拿到的档位。
 */

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
export const BILIBILI_REFERER = "https://www.bilibili.com/";

/** WBI 的字符重排表，公开算法，把 img_key + sub_key 折成 32 位密钥。 */
const MIXIN_KEY_TABLE = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28,
  14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54,
  21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
];

/** 密钥两小时一换就够了；被拒时签名会失效，下一次请求会重新拿。 */
const WBI_TTL_MS = 2 * 60 * 60 * 1000;

let wbi: { key: string; at: number } | null = null;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * 访客指纹。
 *
 * 先访问一次首页：真实浏览器就是在这里拿到 buvid3/buvid4/b_nut 的，它们才是
 * 搜索接口认的访客身份。spi 接口只给 b_3/b_4，风控仍可能回 voucher，所以两条
 * 都试，先取首页那几个。进程内复用。
 */
let cookieHeader = "";

/**
 * 当前档案与它的登录 cookie。
 *
 * 游客指纹一个进程一份就够，登录态则是一个档案一份：切档案要换身份，收藏夹
 * 和取流档位都跟着变，所以 `setActiveProfile` 会把缓存的会话丢掉。
 */
let activeProfileId = "default";
let sessionCookie: string | null = null;

export function setActiveProfile(profileId: string): string {
  const next = String(profileId ?? "").trim() || "default";
  if (next !== activeProfileId) {
    activeProfileId = next;
    sessionCookie = null;
  }
  return activeProfileId;
}

export function activeProfile(): string {
  return activeProfileId;
}

/** 懒读：早于 app ready 调 safeStorage 会抛，读失败也只是「未登录」。 */
function loginCookie(): string {
  if (sessionCookie === null) sessionCookie = readSession(activeProfileId);
  return sessionCookie;
}

/** 请求带的 cookie：游客指纹 + 登录态，同名以后者为准。 */
function requestCookie(): string {
  const pairs = new Map<string, string>();
  for (const part of [cookieHeader, loginCookie()]) {
    for (const pair of part.split(";")) {
      const trimmed = pair.trim();
      const index = trimmed.indexOf("=");
      if (index > 0) pairs.set(trimmed.slice(0, index), trimmed);
    }
  }
  return Array.from(pairs.values()).join("; ");
}

async function ensureFingerprint(): Promise<void> {
  if (cookieHeader) return;
  try {
    const home = await fetch("https://www.bilibili.com/", {
      headers: { "user-agent": USER_AGENT, referer: BILIBILI_REFERER },
      signal: AbortSignal.timeout(12000),
    });
    const jar = typeof home.headers.getSetCookie === "function" ? home.headers.getSetCookie() : [];
    const kept = jar
      .map((line) => line.split(";")[0])
      .filter((pair) => /^(buvid3|buvid4|b_nut|b_lsid|_uuid)=/.test(pair));
    if (kept.length > 0) {
      cookieHeader = kept.join("; ");
      return;
    }
    const response = await fetch("https://api.bilibili.com/x/frontend/finger/spi", {
      headers: { "user-agent": USER_AGENT, referer: BILIBILI_REFERER },
      signal: AbortSignal.timeout(10000),
    });
    const data = asRecord(asRecord(await response.json()).data);
    const b3 = asString(data.b_3);
    const b4 = asString(data.b_4);
    if (b3) cookieHeader = "buvid3=" + b3 + (b4 ? "; buvid4=" + b4 : "");
  } catch {
    /* 拿不到就照常发：真被风控时上游会再回 voucher，界面显示为空而不是崩掉。 */
  }
}

async function getJsonDetailed(
  url: string,
  timeout = 15000,
): Promise<{ body: Record<string, unknown>; cookies: string[] }> {
  const headers: Record<string, string> = { "user-agent": USER_AGENT, referer: BILIBILI_REFERER };
  const cookie = requestCookie();
  if (cookie) headers.cookie = cookie;
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(timeout) });
  const body = asRecord(await response.json());
  const cookies =
    typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  return { body, cookies };
}

async function getJson(url: string): Promise<Record<string, unknown>> {
  return (await getJsonDetailed(url)).body;
}

/** 百分比编码要按 B 站那版：encodeURIComponent 之外再转 `!'()*`。 */
function encode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase(),
  );
}

async function wbiKey(): Promise<string> {
  if (wbi && Date.now() - wbi.at < WBI_TTL_MS) return wbi.key;
  const nav = await getJson("https://api.bilibili.com/x/web-interface/nav");
  const img = asRecord(asRecord(nav.data).wbi_img);
  const imgKey = asString(img.img_url).split("/").pop()?.split(".")[0] ?? "";
  const subKey = asString(img.sub_url).split("/").pop()?.split(".")[0] ?? "";
  const raw = imgKey + subKey;
  if (raw.length < 64) return "";
  const key = MIXIN_KEY_TABLE.map((index) => raw[index] ?? "").join("").slice(0, 32);
  wbi = { key, at: Date.now() };
  return key;
}

/** 给 wbi 接口加签名；拿不到密钥就原样返回，让上游把拒绝说清楚。 */
async function signed(path: string, params: Record<string, string | number>): Promise<string> {
  const key = await wbiKey();
  const all: Record<string, string | number> = { ...params, wts: Math.floor(Date.now() / 1000) };
  const query = Object.keys(all)
    .sort()
    .map((name) => encode(name) + "=" + encode(String(all[name])))
    .join("&");
  const signature = key ? createHash("md5").update(query + key).digest("hex") : "";
  return "https://api.bilibili.com" + path + "?" + query + (signature ? "&w_rid=" + signature : "");
}

/** 标题里的 `<em class="keyword">` 是搜索高亮，不是内容。 */
function plainTitle(value: string): string {
  return value.replace(/<[^>]+>/g, "").trim();
}

/** 封面走 https，并去掉尺寸后缀，交给代理现缩。上游给的是协议相对地址。 */
function coverUrl(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  const absolute = text.startsWith("//") ? "https:" + text : text.replace(/^http:\/\//, "https://");
  return absolute.replace(/@[^/]+$/, "");
}

function durationOf(value: string): number {
  const parts = value.split(":").map((part) => Number(part));
  if (parts.length === 2 && parts.every(Number.isFinite)) return parts[0] * 60 + parts[1];
  if (parts.length === 3 && parts.every(Number.isFinite)) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 0;
}

export async function bilibiliSearch(keywords: string, limit: number): Promise<BilibiliVideo[]> {
  const word = keywords.trim();
  if (!word) return [];
  const size = Math.min(Math.max(limit, 1), 50);
  await ensureFingerprint();
  const url = await signed("/x/web-interface/wbi/search/type", {
    search_type: "video",
    keyword: word,
    page: 1,
    page_size: size,
  });
  const body = await getJson(url);
  if (asNumber(body.code) !== 0) {
    /* 风控（-352/-412）与「参数不对」都从这里看出来；静默返回空会让界面像没搜到。 */
    console.error("[bilibili] search refused", asNumber(body.code), asString(body.message));
    return [];
  }
  const videos: BilibiliVideo[] = [];
  for (const row of asArray(asRecord(body.data).result)) {
    const item = asRecord(row);
    const aid = asNumber(item.aid);
    const bvid = asString(item.bvid);
    if (!aid || !bvid) continue;
    videos.push({
      aid,
      bvid,
      title: plainTitle(asString(item.title)),
      author: asString(item.author),
      cover: coverUrl(asString(item.pic)),
      /* 搜索结果的时长是 "4:30"，换成秒；拿不到就 0，播放时会再读一次 view。 */
      duration: durationOf(asString(item.duration)),
      cid: 0,
    });
  }
  return videos;
}

/**
 * 一个视频，取它第一 P。
 *
 * 分 P 的音频各自独立（`pages[].cid`），但一首歌就是一个 P，取第一个是用户
 * 在搜索结果里点开时期望的那一段。
 */
async function bilibiliVideo(aid: number): Promise<BilibiliVideo | null> {
  if (!Number.isSafeInteger(aid) || aid <= 0) return null;
  await ensureFingerprint();
  const body = await getJson("https://api.bilibili.com/x/web-interface/view?aid=" + aid);
  if (asNumber(body.code) !== 0) return null;
  const data = asRecord(body.data);
  const first = asRecord(asArray(data.pages)[0]);
  const owner = asRecord(data.owner);
  return {
    aid,
    bvid: asString(data.bvid),
    title: plainTitle(asString(data.title)),
    author: asString(owner.name),
    cover: coverUrl(asString(data.pic)),
    duration: Math.round(asNumber(data.duration)),
    cid: asNumber(first.cid),
  };
}

/** 共享档位到 B 站音频 id 的候选，从高到低试。 */
const TIER_AUDIO_IDS: Record<BilibiliQuality, number[]> = {
  standard: [30216],
  higher: [30232],
  exhigh: [30280],
  lossless: [30251, 30250, 30280],
  hires: [30251, 30250, 30280],
};

/** 音频 id 回读成共享档位，界面显示的是「真拿到了什么」。 */
function tierOfAudioId(id: number): BilibiliQuality {
  if (id === 30251) return "hires";
  if (id === 30250) return "lossless";
  if (id === 30280) return "exhigh";
  if (id === 30232) return "higher";
  return "standard";
}

export async function bilibiliStreamUrl(
  aid: number,
  quality: BilibiliQuality,
): Promise<BilibiliStreamResult> {
  const video = await bilibiliVideo(aid);
  if (!video) return { ok: false, reason: "unknown", message: "这个视频不存在" };
  if (!video.cid) return { ok: false, reason: "unavailable", message: "这个视频没有可播放的分段" };
  const url =
    "https://api.bilibili.com/x/player/playurl?bvid=" +
    encodeURIComponent(video.bvid) +
    "&cid=" +
    video.cid +
    "&fnval=16&fourk=1";
  const body = await getJson(url);
  if (asNumber(body.code) !== 0) {
    return { ok: false, reason: "unavailable", message: asString(body.message) || "B 站没有给播放地址" };
  }
  const dash = asRecord(asRecord(body.data).dash);
  const tracks = asArray(dash.audio).map((row) => {
    const item = asRecord(row);
    return {
      id: asNumber(item.id),
      url: asString(item.baseUrl) || asString(item.base_url),
      bandwidth: asNumber(item.bandwidth),
    };
  });
  if (tracks.length === 0) return { ok: false, reason: "unavailable", message: "这个视频没有音频轨" };
  const wanted = TIER_AUDIO_IDS[quality] ?? TIER_AUDIO_IDS.exhigh;
  let picked = tracks.find((track) => wanted.includes(track.id));
  if (!picked) {
    /* 请求的那一档没有，就取它能给的最高一档。 */
    picked = [...tracks].sort((a, b) => b.bandwidth - a.bandwidth)[0];
  }
  return {
    ok: true,
    stream: {
      url: picked.url,
      br: Math.round(picked.bandwidth / 1000),
      level: tierOfAudioId(picked.id),
      duration: video.duration,
      trial: false,
    },
  };
}

/* ------------------------------------------------------------------------- *
 * 登录：扫码、账号资料、收藏夹、排行榜
 *
 * B 站扫码是官方 web 接口：generate 给一串 `account.bilibili.com/.../scan-web`
 * 链接（只有链接，没有图），poll 用 `qrcode_key` 换登录态。登录 cookie 落盘后
 * 取流也带上它：同一首 MV，游客只有 128k，大会员能拿到 320k/无损（30250/30251）。
 * ------------------------------------------------------------------------- */

const LOGIN_COOKIE_NAMES = ["SESSDATA", "bili_jct", "DedeUserID", "DedeUserID__ckMd5", "sid"];

/**
 * poll 成功时 cookie 可能只在 Set-Cookie 里，也可能只在 `data.url` 的查询串里
 * （两种都实测出现过），所以两头都捞，按名字去重。
 */
function sessionFromPoll(body: Record<string, unknown>, setCookies: string[]): string {
  const pairs = new Map<string, string>();
  const put = (pair: string): void => {
    const trimmed = pair.trim();
    const index = trimmed.indexOf("=");
    if (index <= 0) return;
    const name = trimmed.slice(0, index);
    if (LOGIN_COOKIE_NAMES.includes(name)) pairs.set(name, trimmed);
  };
  for (const line of setCookies) put(line.split(";")[0] ?? "");
  const url = asString(asRecord(body.data).url);
  if (url) {
    try {
      const parsed = new URL(url);
      for (const name of LOGIN_COOKIE_NAMES) {
        const value = parsed.searchParams.get(name);
        if (value) put(name + "=" + value);
      }
    } catch {
      /* 不是合法绝对地址就只靠 Set-Cookie。 */
    }
  }
  return Array.from(pairs.values()).join("; ");
}

export async function bilibiliQrStart(): Promise<{ key: string; image: string; url: string }> {
  const { body } = await getJsonDetailed(
    "https://passport.bilibili.com/x/passport-login/web/qrcode/generate",
  );
  if (asNumber(body.code) !== 0) {
    throw new Error(asString(body.message) || "B 站没有给二维码");
  }
  const data = asRecord(body.data);
  const key = asString(data.qrcode_key);
  const url = asString(data.url);
  if (!key || !url) throw new Error("B 站返回的二维码不完整");
  /* 码自己画：B 站只给链接。留 4 模块静区、每模块 4px，界面再缩。 */
  return { key, url, image: qrPngDataUrl(url, 4, 4) };
}

export async function bilibiliQrPoll(key: string): Promise<BilibiliQrPoll> {
  const { body, cookies } = await getJsonDetailed(
    "https://passport.bilibili.com/x/passport-login/web/qrcode/poll?qrcode_key=" +
      encodeURIComponent(key),
  );
  const status = asNumber(asRecord(body.data).code);
  if (status === 86038) return { status: "expired", message: "二维码已过期" };
  if (status === 86101) return { status: "waiting" };
  if (status === 86090) return { status: "scanned" };
  if (status !== 0) {
    return {
      status: "failed",
      message: asString(asRecord(body.data).message) || "B 站拒绝了这次登录",
    };
  }
  const cookie = sessionFromPoll(body, cookies);
  if (!cookie) return { status: "failed", message: "登录成功但没拿到会话 cookie" };
  sessionCookie = cookie;
  navCache = null;
  writeSession(activeProfileId, cookie);
  return { status: "confirmed", cookie };
}

let navCache: { account: BilibiliAccount; at: number } | null = null;

const SIGNED_OUT: BilibiliAccount = {
  loggedIn: false,
  mid: 0,
  nickname: "",
  avatar: null,
  vip: false,
  vipTier: 0,
  level: 0,
};

async function readNav(): Promise<BilibiliAccount> {
  /* 没有本地 cookie 就不必打 nav：答案必然是「未登录」。 */
  if (!loginCookie()) return { ...SIGNED_OUT };
  const body = await getJson("https://api.bilibili.com/x/web-interface/nav");
  const data = asRecord(body.data);
  if (!data.isLogin) {
    /* cookie 已失效：清掉，免得每次开页都发一个注定失败的请求。 */
    sessionCookie = "";
    clearSession(activeProfileId);
    return { ...SIGNED_OUT };
  }
  const level = asRecord(data.level_info);
  const vipStatus = asNumber(data.vipStatus) || asNumber(asRecord(data.vip).status);
  return {
    loggedIn: true,
    mid: asNumber(data.mid),
    nickname: asString(data.uname),
    avatar: coverUrl(asString(data.face)),
    vip: vipStatus === 1,
    vipTier: vipStatus === 1 ? 1 : 0,
    level: asNumber(level.current_level),
  };
}

/** 账号资料，30 秒内复用：开一次「我的」页面会连着问两三次。 */
export async function bilibiliNav(): Promise<BilibiliAccount> {
  if (navCache && Date.now() - navCache.at < 30_000) return navCache.account;
  const account = await readNav();
  navCache = { account, at: Date.now() };
  return account;
}

export async function bilibiliLogout(): Promise<boolean> {
  sessionCookie = "";
  navCache = null;
  clearSession(activeProfileId);
  return true;
}

/** 收藏夹列表（自己建的，含「默认收藏夹」）。未登录回空。 */
export async function bilibiliFavorites(): Promise<BilibiliFavorite[]> {
  const account = await bilibiliNav();
  if (!account.loggedIn || !account.mid) return [];
  const body = await getJson(
    "https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=" +
      account.mid +
      "&jsonp=jsonp",
  );
  if (asNumber(body.code) !== 0) {
    console.error("[bilibili] favorites refused", asNumber(body.code), asString(body.message));
    return [];
  }
  const out: BilibiliFavorite[] = [];
  for (const row of asArray(asRecord(body.data).list)) {
    const item = asRecord(row);
    const id = asNumber(item.id);
    if (!id) continue;
    out.push({
      id,
      name: asString(item.title) || asString(item.name) || "收藏夹 " + id,
      count: asNumber(item.media_count),
      cover: coverUrl(asString(item.cover)),
    });
  }
  return out;
}

/** 把收藏夹里的一条（或排行榜的一条）洗成统一形状：只留视频、只要 aid/bvid。 */
function toItem(row: unknown): BilibiliFavoriteItem | null {
  const item = asRecord(row);
  /* 收藏夹里混着专栏/音频/合集，type 2 才是视频。 */
  if (item.type !== undefined && asNumber(item.type) !== 2) return null;
  const aid = asNumber(item.aid) || asNumber(item.id);
  const bvid = asString(item.bvid);
  if (!aid || !bvid) return null;
  return {
    aid,
    bvid,
    title: plainTitle(asString(item.title)),
    upper: asString(asRecord(item.owner).name) || asString(asRecord(item.upper).name),
    cover: coverUrl(asString(item.pic) || asString(item.cover)),
    duration: Math.round(asNumber(item.duration)),
  };
}

/** 收藏夹内容，一页 20 条。 */
export async function bilibiliFavoriteTracks(
  mediaId: number,
  page = 1,
): Promise<BilibiliFavoriteItem[]> {
  const body = await getJson(
    "https://api.bilibili.com/x/v3/fav/resource/list?media_id=" +
      mediaId +
      "&pn=" +
      page +
      "&ps=20&platform=web",
  );
  if (asNumber(body.code) !== 0) return [];
  const out: BilibiliFavoriteItem[] = [];
  for (const row of asArray(asRecord(body.data).medias)) {
    const item = toItem(row);
    if (item) out.push(item);
  }
  return out;
}

/** 分区排行榜。rid 3 是音乐区，0 是全站。 */
export async function bilibiliRanking(rid: number): Promise<BilibiliFavoriteItem[]> {
  const body = await getJson(
    "https://api.bilibili.com/x/web-interface/ranking/v2?rid=" + rid + "&type=all",
  );
  if (asNumber(body.code) !== 0) return [];
  const out: BilibiliFavoriteItem[] = [];
  for (const row of asArray(asRecord(body.data).list)) {
    const item = toItem(row);
    if (item) out.push(item);
  }
  return out;
}

