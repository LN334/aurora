import type { Track } from "../library/model";

/**
 * 「记住播放位置」的落点。
 *
 * 存整个 Track 而不只是 id：下次启动要先把这一首画出来再取流，
 * 只有 id 的话界面得先空白一会儿。一条几十字节，localStorage 够用。
 * 是否写入由调用方按设置决定——这里不读设置，免得两个 store 互相依赖。
 */
const KEY = "aurora.lastTrack";

export type LastPlayed = {
  track: Track;
  /** 0~1，按被存那一刻的进度。 */
  progress: number;
  at: number;
};

export function saveLast(track: Track, progress: number): void {
  try {
    const value: LastPlayed = { track, progress, at: Date.now() };
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    /* 存不进去不影响播放 */
  }
}

export function loadLast(): LastPlayed | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as LastPlayed;
    if (!value?.track?.id) return null;
    const progress = Number(value.progress);
    return { track: value.track, progress: Number.isFinite(progress) ? progress : 0, at: value.at };
  } catch {
    return null;
  }
}


/* ── 我喜欢的 ────────────────────────────────────────
 * 先存本地。真接口（netease like_list / like）要登录才给，
 * 等账号登录打通后再往上游同步，这里先保证「点了有记录、重启还在」。
 */
const LIKES_KEY = "aurora.likes";

export function loadLikes(): Track[] {
  try {
    const raw = localStorage.getItem(LIKES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (t): t is Track => Boolean(t && typeof t.id === "string" && typeof t.title === "string"),
    );
  } catch {
    return [];
  }
}

export function saveLikes(list: Track[]): void {
  try {
    localStorage.setItem(LIKES_KEY, JSON.stringify(list.slice(0, 500)));
  } catch {
    // 存不下就算了，别把播放搞崩
  }
}


/* ── 最近播放 ────────────────────────────────────────
 * 只有真的播过才进去；同一个 id 只留最新一条，最多 60 条。
 */
const RECENT_KEY = "aurora.recent";
const RECENT_MAX = 60;

export function loadRecent(): Track[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Track[]).filter((t) => t && t.id) : [];
  } catch {
    return [];
  }
}

/** 把一首歌推到最前面，返回新的列表（同一份顺手落盘）。 */
export function pushRecent(track: Track): Track[] {
  const prev = loadRecent().filter((t) => t.id !== track.id);
  const next = [track, ...prev].slice(0, RECENT_MAX);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
