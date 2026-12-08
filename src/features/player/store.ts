import { create } from "zustand";
import { SOURCE_LABEL, type Track } from "../library/model";
import { loadLikes, loadLast, loadRecent, pushRecent, saveLikes } from "./persist";
import { syncLike } from "../library/likeSync";
import { usePlatformLikes } from "../library/likes";
import { nextRate } from "./engine";
import { fetchRoam } from "./roam";

/** 一条提示：一句话，可带一个动作。文案走书面语，不写口语与解释性长句。 */
export type NoticeTone = "info" | "warn" | "error";
export interface NoticeAction {
  label: string;
  onClick(): void;
}
export interface NoticeInfo {
  text: string;
  tone?: NoticeTone;
  action?: NoticeAction;
  /** 毫秒；默认 4500。 */
  ttl?: number;
}

/** 一首都没有时的占位。id 为空，播放条据此画空态，不拿演示曲目充数。 */
const EMPTY_TRACK: Track = {
  id: "",
  title: "",
  artist: "",
  album: "",
  duration: 0,
  source: "local",
};

/** 上次退出时在放的那一首。启动直接接着放，不必再从第一首开始。 */
const last = loadLast();
/**
 * 冷启动时手上那首（上次退出前在放的）也该算「听过」，
 * 否则一打开就是「还没播过歌」，但播放条明明有歌。
 */
const recent0 = last ? pushRecent(last.track) : loadRecent();
const likes0 = loadLikes();

/**
 * 冷启动的队列只用真歌：上次那首、最近播放、喜欢的。
 * 取流按 "provider:nativeId" 走，没有前缀的旧演示数据一律不进队列。
 */
const pool: Track[] = [];
for (const t of [...(last ? [last.track] : []), ...recent0, ...likes0]) {
  if (!t.id.includes(":") && (t.alts?.length ?? 0) === 0) continue;
  if (pool.some((x) => x.id === t.id)) continue;
  pool.push(t);
}
const startQueue = pool;
const startIndex = Math.max(
  0,
  last ? startQueue.findIndex((t) => t.id === last.track.id) : 0,
);

/** 循环：关（播完就停）、列表循环、单曲循环。 */
export type RepeatMode = "off" | "all" | "one";

/** 播放模式：顺序 / 列表循环 / 单曲循环 / 随机。四态共用一个入口。 */
export type PlayMode = "order" | "loop" | "one" | "shuffle";

export function modeOf(shuffle: boolean, repeat: RepeatMode): PlayMode {
  if (shuffle) return "shuffle";
  if (repeat === "one") return "one";
  if (repeat === "off") return "order";
  return "loop";
}

export function nextMode(mode: PlayMode): PlayMode {
  if (mode === "order") return "loop";
  if (mode === "loop") return "one";
  if (mode === "one") return "shuffle";
  return "order";
}

type PlayerStore = {
  queue: Track[];
  index: number;
  track: Track;
  playing: boolean;
  roaming: boolean;
  progress: number;
  /** 随机：开着时上/下一首跳到队列里随便一首，不按顺序。 */
  shuffle: boolean;
  /** 倍速。只有播放页给入口，切首歌不清零。 */
  rate: number;
  /** 当前这首歌实际拿到的音质档（上游原值），换曲前不知道就是 null。 */
  quality: string | null;
  /** 这一档是从哪家取到的；播放条据此只列那家支持的档位。 */
  qualityProvider: string | null;
  repeat: RepeatMode;
  muted: boolean;
  /** 我喜欢的。本地先存着，登录后再同步到上游。 */
  likes: Track[];
  /** 真的听过才有的播放历史。 */
  recent: Track[];
  /** 这一轮漫游里点过不喜欢的，不再放。 */
  banned: string[];
  /** 一次性提示（取流失败、需要登录之类），几秒后自动清掉。 */
  notice: NoticeInfo | null;
  /** 界面发起的跳转（比例 0~1），useAudioSync 消费后清零。 */
  seekTo: number | null;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  setRoam: (on: boolean) => void;
  playTrack: (track: Track, list?: Track[]) => void;
  playQueue: (list: Track[], index: number) => void;
  setProgress: (p: number) => void;
  setNotice: (notice: NoticeInfo | null) => void;
  seek: (ratio: number) => void;
  clearSeek: () => void;
  toggleShuffle: () => void;
  cycleRate: () => void;
  setQuality: (level: string | null, provider?: string) => void;
  cycleRepeat: () => void;
  /** 四态播放模式的一颗键：顺序 → 列表循环 → 单曲循环 → 随机。 */
  cycleMode: () => void;
  /** 系统媒体控件下发的是显式值，不是「切换」，所以单独给三个设置动作。 */
  setShuffle: (on: boolean) => void;
  setRepeat: (mode: RepeatMode) => void;
  setRate: (rate: number) => void;
  /** 一首自然播完时的处理：单曲循环、列表到头停下、否则往下走。 */
  onEnded: () => void;
  toggleMute: () => void;
  like: (track: Track) => void;
  skip: () => void;
};

/** 随机挑一个不是当前的格子。 */
function randomOther(length: number, current: number): number {
  if (length <= 1) return current;
  let n = current;
  while (n === current) n = Math.floor(Math.random() * length);
  return n;
}

export const usePlayer = create<PlayerStore>((set, get) => ({
  queue: startQueue,
  index: startIndex,
  track: startQueue[startIndex] ?? EMPTY_TRACK,
  playing: false,
  roaming: false,
  progress: last?.progress ?? 0,
  shuffle: false,
  rate: 1,
  quality: null,
  qualityProvider: null,
  repeat: "all",
  muted: false,
  likes: likes0,
  recent: recent0,
  banned: [],
  seekTo: null,
  notice: null,

  play: () => set({ playing: true }),
  pause: () => set({ playing: false }),
  toggle: () => set((s) => ({ playing: !s.playing })),

  next: () => {
    set((s) => {
      if (s.queue.length === 0) return {};
      const idx = s.shuffle ? randomOther(s.queue.length, s.index) : (s.index + 1) % s.queue.length;
      const track = s.queue[idx];
      return { index: idx, track, progress: 0, seekTo: 0, recent: pushRecent(track) };
    });
    maybeExtendRoam();
  },

  prev: () =>
    set((s) => {
      if (s.queue.length === 0) return {};
      const idx = s.shuffle
        ? randomOther(s.queue.length, s.index)
        : (s.index - 1 + s.queue.length) % s.queue.length;
      const track = s.queue[idx];
      return { index: idx, track, progress: 0, seekTo: 0, recent: pushRecent(track) };
    }),

  setProgress: (p) => set({ progress: p }),
  setNotice: (notice) => set({ notice }),
  seek: (ratio) => set({ seekTo: Math.min(1, Math.max(0, ratio)), progress: Math.min(1, Math.max(0, ratio)) }),
  clearSeek: () => set({ seekTo: null }),
  toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),

  cycleRate: () => set((s) => ({ rate: nextRate(s.rate) })),

  setQuality: (level, provider) =>
    set(provider ? { quality: level, qualityProvider: provider } : { quality: level }),

  cycleRepeat: () =>
    set((s) => ({ repeat: s.repeat === "all" ? "one" : s.repeat === "one" ? "off" : "all" })),

  setShuffle: (on) => set({ shuffle: on }),
  setRepeat: (mode) => set({ repeat: mode }),
  setRate: (rate) => set({ rate: Number.isFinite(rate) && rate > 0 ? rate : 1 }),

  /** 顺序 → 列表循环 → 单曲循环 → 随机 → 顺序。 */
  cycleMode: () =>
    set((s) => {
      const next = nextMode(modeOf(s.shuffle, s.repeat));
      return {
        shuffle: next === "shuffle",
        repeat: next === "loop" ? "all" : next === "one" ? "one" : "off",
      };
    }),

  onEnded: () => {
    set((s) => {
      if (s.queue.length === 0) return { playing: false };
      /* 不循环、不随机、已经是最后一首：放完就停，别偷偷从头再来。 */
      /* 单曲循环：回到开头重放这一首。 */
      if (s.repeat === "one" && !s.shuffle) {
        return { progress: 0, seekTo: 0 };
      }
      if (s.repeat === "off" && !s.shuffle && s.index >= s.queue.length - 1) {
        return { playing: false, progress: 1 };
      }
      const idx = s.shuffle ? randomOther(s.queue.length, s.index) : (s.index + 1) % s.queue.length;
      const track = s.queue[idx];
      return { index: idx, track, progress: 0, seekTo: 0, recent: pushRecent(track) };
    });
    maybeExtendRoam();
  },
  toggleMute: () => set((s) => ({ muted: !s.muted })),

  playTrack: (track, list) =>
    set((s) => {
      const q = list && list.length > 0 ? list : s.queue.some((t) => t.id === track.id) ? s.queue : [track];
      const idx = Math.max(0, q.findIndex((t) => t.id === track.id));
      return {
        queue: q,
        index: idx,
        track,
        playing: true,
        progress: 0,
        seekTo: 0,
        roaming: false,
        recent: pushRecent(track),
      };
    }),

  playQueue: (list, index) =>
    set(() => {
      if (list.length === 0) return {};
      const idx = Math.min(Math.max(0, index), list.length - 1);
      const track = list[idx];
      return {
        queue: list,
        index: idx,
        track,
        playing: true,
        progress: 0,
        seekTo: 0,
        roaming: false,
        recent: pushRecent(track),
      };
    }),

  setRoam: (on) => {
    if (!on) {
      roamSeq += 1;
      set({ roaming: false });
      return;
    }
    /*
     * 漫游是播放态，不是换成一张新歌单：
     * 正在放的那首必须留在原位继续走，队列再换成漫游流。
     * 手上没有真歌时先不响，等推荐回来再播第一首。
     */
    const mine = ++roamSeq;
    set({ roaming: true, banned: [], playing: true });
    void fetchRoam(30).then((feed) => {
      if (roamSeq !== mine) return;
      if (feed.tracks.length === 0) {
        set({ notice: { text: "漫游暂时无法取歌", tone: "error" } });
        return;
      }
      const notice = feed.personalized ? null : { text: "漫游当前按热度推荐；登录后按个人偏好推荐" };
      usePlayer.setState((s) => {
        const curId = s.track.id;
        /* 当前这首也在推荐里：留它在原位，只把队列换掉 */
        const hit = curId ? feed.tracks.findIndex((t) => t.id === curId) : -1;
        if (hit >= 0) return { queue: feed.tracks, index: hit, notice };
        if (curId && curId.includes(":")) {
          /* 不在推荐里：插到队首继续放，别把正在听的歌切掉 */
          return { queue: [s.track, ...feed.tracks.filter((t) => t.id !== curId)], index: 0, notice };
        }
        const first = feed.tracks[0];
        return {
          queue: feed.tracks,
          index: 0,
          track: first,
          playing: true,
          progress: 0,
          seekTo: 0,
          recent: pushRecent(first),
          notice,
        };
      });
    });
  },

  like: (track) => {
    const s = get();
    const before = s.likes;
    const had = before.some((t) => t.id === track.id);
    const likes = had ? before.filter((t) => t.id !== track.id) : [track, ...before];
    saveLikes(likes);
    set({ likes });
    void syncLike(track, !had).then((result) => {
      if (result.ok) {
        /* 喜欢页读的是平台账，写完立刻回读一次，免得红心亮了列表没变 */
        void usePlatformLikes.getState().refresh();
        const name = SOURCE_LABEL[result.provider] ?? result.provider;
        set({ notice: { text: had ? "已从" + name + "取消收藏" : "已收藏到" + name } });
      } else if (!("skipped" in result)) {
        /* 平台那边没收到就回滚，别留一个只在本地亮着的红心 */
        saveLikes(before);
        set({ likes: before, notice: { text: result.message, tone: "warn" } });
      }
    });
  },

  /** 不喜欢：跳过，并且这一轮不再出现。 */
  skip: () =>
    set((s) => {
      const banned = s.banned.includes(s.track.id) ? s.banned : [...s.banned, s.track.id];
      const rest = s.queue.filter((t) => !banned.includes(t.id));
      if (rest.length === 0) return { banned };
      const idx = randomOther(rest.length, -1);
      return { banned, queue: rest, index: idx, track: rest[idx], progress: 0, seekTo: 0 };
    }),
}));

/** 每次开始/退出漫游都 +1，用来丢弃过期的网络结果。 */
let roamSeq = 0;
let roamFetching = false;

/**
 * 漫游是个流，不是歌单：快放到队尾时提前再要一批，
 * 否则播完 30 首就停了，用户会以为「漫游断了」。
 */
function maybeExtendRoam(): void {
  const s = usePlayer.getState();
  if (!s.roaming || roamFetching) return;
  if (s.queue.length - s.index > 4) return;
  roamFetching = true;
  void fetchRoam(20)
    .then((feed) => {
      const more = feed.tracks;
      if (more.length === 0) return;
      usePlayer.setState((cur) => {
        if (!cur.roaming) return {};
        const seen = new Set(cur.queue.map((t) => t.id));
        const add = more.filter((t) => !seen.has(t.id));
        if (add.length === 0) return {};
        return { queue: [...cur.queue, ...add] };
      });
    })
    .finally(() => {
      roamFetching = false;
    });
}
