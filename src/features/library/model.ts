export type SourceId = "netease" | "qq" | "kugou" | "qishui" | "bilibili" | "local";

export const SOURCE_LABEL: Record<SourceId, string> = {
  netease: "网易云",
  qq: "QQ音乐",
  kugou: "酷狗",
  qishui: "汽水",
  bilibili: "B 站",
  local: "本机",
};

/** 各家品牌色。来源徽章只用它画一个小圆点，不整块染色。 */
export const SOURCE_COLOR: Record<SourceId, string> = {
  netease: "#e8493c",
  qq: "#2ec27e",
  kugou: "#2f9bf0",
  qishui: "#ff4d6d",
  bilibili: "#fb7299",
  local: "#8b8b99",
};

export type Track = {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  source: SourceId;
  /** 真实封面（在线平台）；没有时用 Cover 的渐变占位 */
  cover?: string | null;
  /** 第一艺人的平台 id，行内点歌手名跳转用 */
  artistId?: string | null;
  /** 每位艺人的平台 id，与 artist 拆开的顺序一致；对不上时为 null */
  artistRefs?: { id: string | null; name: string }[];
  /** 专辑的平台 id，行内点专辑名跳转用 */
  albumId?: string | null;
  /** 平台内的原始 id，合并时不需要，取流时才用 */
  nativeId?: string;
  /** 合并后覆盖到的平台；单平台时就是 [source] */
  sources?: SourceId[];
  /** 每个平台的原始 id，播的时候按音源优先级挑一个取流 */
  alts?: { provider: SourceId; nativeId: string }[];
};

export type Playlist = {
  sources?: SourceId[];
  id: string;
  /** 平台自己的歌单 id，写操作（加歌）要原样带回去。 */
  nativeId?: string;
  name: string;
  creator: string;
  count: number;
  source: SourceId;
  cover?: string | null;
  owned?: boolean;
};

export type Album = {
  sources?: SourceId[];
  id: string;
  name: string;
  artist: string;
  year?: number;
  source: SourceId;
  cover?: string | null;
  songCount?: number;
};

export type Artist = {
  sources?: SourceId[];
  id: string;
  name: string;
  /** 歌曲数 */
  count: number;
  source: SourceId;
  cover?: string | null;
  albumCount?: number;
  briefDesc?: string;
};

export function fmtDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "--:--";
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  // 一小时以上走 h:mm:ss，否则会看到 844:56 这种读不懂的长度
  if (h > 0) return h + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  return m + ":" + String(s).padStart(2, "0");
}
