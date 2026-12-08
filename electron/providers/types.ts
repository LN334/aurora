import type { CommentPage, CommentWriteResult } from "../comments";
/**
 * 多平台统一形状。
 *
 * 旧仓的做法是「一家一套 client + 一家一套 ipc + 一家一套渲染层类型」，
 * 加第五家要动六处。这里反过来：主进程里每家实现同一个 Provider 接口，
 * 对外只吐下面这几个形状，渲染层永远只认 `Track.source`。
 *
 * 形状是「各平台能对上的最小公共面」：
 * - id 用 `provider:nativeId`，因为四家的数字 id 会撞；
 * - artists 是数组，单曲多位歌手在 QQ/酷狗是常态；
 * - duration 一律秒（四家上报单位不同，转换在各自 adapter 里做）。
 *
 * 渲染层有一份镜像（`src/features/library/model.ts`），两边靠约定同步，
 * 与旧仓 netease/types.ts ↔ src/env.d.ts 的做法一致。
 */

export type ProviderId = "netease" | "qq" | "kugou" | "qishui" | "bilibili" | "local";

export interface Track {
  /** `${provider}:${nativeId}`，跨平台唯一。 */
  id: string;
  provider: ProviderId;
  /** 平台自己的 id，取流/歌词时要原样带回去。 */
  nativeId: string;
  title: string;
  artists: string[];
  album: string;
  albumId: string | null;
  /** 秒。 */
  duration: number;
  cover: string | null;
  /** 平台自己的付费标记（网易云 fee、QQ pay_play 之类），原样透出，解释权归平台。 */
  fee: number;
  /** 第一艺人的平台 id。行内点歌手名要跳艺人页，靠它。 */
  artistId: string | null;
  /** 每位艺人的平台 id，与 artists 一一对应；对不上的位置留 null。 */
  artistIds?: (string | null)[];
}

export interface Album {
  id: string;
  provider: ProviderId;
  nativeId: string;
  name: string;
  artist: string;
  cover: string | null;
  year: number | null;
  songCount: number;
}

export interface Artist {
  id: string;
  provider: ProviderId;
  nativeId: string;
  name: string;
  cover: string | null;
  albumCount: number;
  songCount?: number;
  briefDesc?: string;
}

export interface Playlist {
  id: string;
  provider: ProviderId;
  nativeId: string;
  name: string;
  creator: string;
  cover: string | null;
  count: number;
  /** 这份歌单是不是这个账号自己建的（区别于收藏来的）。 */
  owned: boolean;
}

export interface Toplist {
  id: string;
  provider: ProviderId;
  nativeId: string;
  name: string;
  cover: string | null;
  /** 平台自己写的更新频率（"每日更新" 之类），原样透出。 */
  updateFrequency: string;
}

export interface SearchResult {
  songs: Track[];
  albums: Album[];
  artists: Artist[];
}

export interface Lyrics {
  /**
   * LRC 文本；平台没给就是 null。
   *
   * 有逐字就写成增强 LRC（`[mm:ss.SSS]字<mm:ss.SSS>字…`），没有就是普通 LRC。
   * 渲染层两种都吃得下：行级会在前端合成逐字的时间，不必每家各做一份。
   */
  lrc: string | null;
  translation: string | null;
  /** 平台明确说这是纯音乐（不是「没取到」）。 */
  instrumental?: boolean;
}

/**
 * 某家平台的登录态。
 *
 * 未登录也返回对象而不是 null：界面要画「未登录 + 扫码登录」，
 * 让调用方每处都判 null 只会写出重复的三元式。
 */
export interface AccountInfo {
  provider: ProviderId;
  loggedIn: boolean;
  nickname: string | null;
  avatar: string | null;
  vip: boolean;
  /**
   * 会员档位：0 非会员，1 会员，2 高级会员（部分平台才有）。
   * 上游答不清时是 null——「不知道」不能当成「不是」，界面据此收紧档位。
   */
  vipTier: number | null;
  level: number;
}

/** 扫码登录的第一半：一张码。 */
export interface QrSession {
  /** 轮询状态用的 key。 */
  key: string;
  /** PNG data URL，直接给 <img src>。 */
  image: string;
  /** 同一张码的跳转链接。 */
  url: string;
}

export type QrStatus = "waiting" | "scanned" | "confirmed" | "expired" | "failed";

/** 扫码登录的第二半：这一次轮询的结果。 */
export interface QrPoll {
  status: QrStatus;
  message?: string;
}

export interface Stream {
  /** 上游直链，播放时走 aurora-remote: 代理，页面不直接 fetch。 */
  url: string;
  /** kbps。 */
  bitrate: number;
  /** 平台音质档位的原文，用于界面显示"极高/无损"。 */
  level: string;
  /** 试听片段：没买/没登录时上游只给 30 秒。 */
  trial: boolean;
  expiresAt: number | null;
}

/**
 * 能力表。
 *
 * 渲染层靠它决定一个按钮画不画、置不置灰——「这家没这个接口」必须能表达，
 * 否则只能靠点下去报错来告诉用户。新增能力时这里和 adapter 的 capabilities
 * 一起加，漏了就是 bug。
 */
export type Capability =
  | "search"
  | "stream"
  | "lyrics"
  | "myPlaylists"
  | "playlistTracks"
  | "dailyRecommend"
  | "privateFm"
  | "album"
  | "artist"
  | "artistSongs"
  | "likeList"
  | "like"
  | "comments"
  | "commentSend"
  | "commentLike"
  | "login"
  | "toplists"
  | "toplistTracks"
  | "playlist"
  | "discover"
  | "topAlbums"
  | "topArtists"
  /** 收藏的专辑（要登录）。 */
  | "myAlbums"
  /** 关注的艺人（要登录）。 */
  | "myArtists"
  /** 新建歌单（要登录）。 */
  | "playlistCreate"
  /** 往自建歌单加歌（要登录）。 */
  | "playlistAdd";

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string };

/**
 * 一家平台。
 *
 * 方法可缺省：缺省即「这家做不到」，由 registry 统一回 `unsupported`，
 * adapter 里不必为每个没有的方法写一行 throw。
 */
/**
 * 取流时的补充线索。
 *
 * 酷狗/QQ 的取流要 hash 或 songmid，而这两样只出现在搜索返回里。播放历史只
 * 记 `provider:nativeId`，重装后本地索引为空，就需要靠歌名+歌手回查一次。
 */
export interface StreamMeta {
  title?: string;
  artist?: string;
}

export interface Provider {
  readonly id: ProviderId;
  readonly label: string;
  /** 该家的品牌色，渲染层做来源徽章用。 */
  readonly accent: string;
  readonly capabilities: readonly Capability[];

  search?(
    query: string,
    limit?: number,
    /** 只取某一类结果；不给就是歌曲。 */
    type?: "song" | "album" | "artist",
  ): Promise<SearchResult>;
  stream?(nativeId: string, meta?: StreamMeta): Promise<Stream>;
  lyrics?(nativeId: string): Promise<Lyrics>;
  myPlaylists?(): Promise<Playlist[]>;
  /** 新建歌单。未登录或上游拒绝回 null。 */
  playlistCreate?(name: string): Promise<Playlist | null>;
  /** 往自建歌单加歌。未登录或上游拒绝回 false。 */
  playlistAdd?(nativeId: string, songIds: string[]): Promise<boolean>;
  playlistTracks?(nativeId: string): Promise<Track[]>;
  dailyRecommend?(): Promise<Track[]>;
  privateFm?(limit?: number): Promise<Track[]>;
  likeList?(): Promise<Track[]>;
  like?(nativeId: string, liked: boolean): Promise<boolean>;
  /** 读一页评论。cursor 由上一页带回，首屏传空串。 */
  comments?(nativeId: string, cursor?: string, limit?: number): Promise<CommentPage>;
  /** 发一条评论。 */
  commentSend?(nativeId: string, text: string): Promise<CommentWriteResult>;
  /** 给一条评论点赞或取消。 */
  commentLike?(nativeId: string, commentId: string, liked: boolean): Promise<CommentWriteResult>;
  toplists?(): Promise<Toplist[]>;
  toplistTracks?(nativeId: string): Promise<Track[]>;
  /** 单张专辑：资料 + 曲目。 */
  album?(nativeId: string): Promise<{ album: Album; tracks: Track[] }>;
  /** 单个艺人：资料 + 热门歌曲 + 专辑墙。 */
  artist?(nativeId: string): Promise<{ artist: Artist; tracks: Track[]; albums: Album[] }>;
  /** 单张歌单：资料 + 曲目（公开歌单不需要登录）。 */
  playlist?(nativeId: string): Promise<{ playlist: Playlist; tracks: Track[] }>;
  /** 首页三块：新歌、推荐歌单、精选歌单。 */
  discover?(
    kind: "newsongs" | "playlists" | "quality",
    limit?: number,
    offset?: number,
  ): Promise<{ songs: Track[]; playlists: Playlist[] }>;
  /** 新碟上架。 */
  topAlbums?(limit?: number, offset?: number): Promise<Album[]>;
  /** 热门歌手。 */
  topArtists?(limit?: number, offset?: number): Promise<Artist[]>;
  /** 收藏的专辑。未登录返回空数组，不报错。 */
  myAlbums?(limit?: number, offset?: number): Promise<Album[]>;
  /** 关注的艺人。未登录返回空数组。 */
  myArtists?(limit?: number, offset?: number): Promise<Artist[]>;

  /** 当前登录态。 */
  account?(): Promise<AccountInfo>;
  /** 扫码登录：取一张码。 */
  qrStart?(): Promise<QrSession>;
  /** 扫码登录：轮询状态，confirmed 之后 account() 才有昵称头像。 */
  qrPoll?(key: string): Promise<QrPoll>;
  logout?(): Promise<boolean>;
}

/** adapter 与 registry 共用的 id 拼接。 */
export function trackId(provider: ProviderId, nativeId: string | number): string {
  return provider + ":" + String(nativeId);
}
