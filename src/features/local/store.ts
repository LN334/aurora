import { create } from "zustand";
import type { Track } from "../library/model";

type Wire = {
  path: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  dir: string;
  cover?: string;
};

type State = {
  dirs: string[];
  tracks: Track[];
  /** 目录 → 曲目数；左栏要显示。 */
  counts: Record<string, number>;
  loading: boolean;
  ready: boolean;
  error: string | null;
  init: () => Promise<void>;
  addDir: () => Promise<void>;
  removeDir: (dir: string) => Promise<void>;
  rescan: () => Promise<void>;
};

function toTrack(t: Wire): Track {
  return {
    id: "local:" + t.path,
    title: t.title,
    artist: t.artist,
    album: t.album,
    duration: t.duration,
    source: "local",
    nativeId: t.path,
    cover: t.cover ?? null,
  };
}

function apply(lib: { dirs: string[]; tracks: Wire[] }) {
  const counts: Record<string, number> = {};
  for (const t of lib.tracks) counts[t.dir] = (counts[t.dir] ?? 0) + 1;
  return {
    dirs: lib.dirs,
    tracks: lib.tracks.map(toTrack),
    counts,
    loading: false,
    ready: true,
    error: null as string | null,
  };
}

let started = false;

export const useLocal = create<State>((set, get) => ({
  dirs: [],
  tracks: [],
  counts: {},
  loading: false,
  ready: false,
  error: null,

  async init() {
    if (started) return;
    started = true;
    const api = window.aurora?.local;
    if (!api) {
      set({ ready: true, error: "无法读取本机目录" });
      return;
    }
    try {
      set(apply(await api.state()));
    } catch {
      started = false;
      set({ ready: true, loading: false, error: "本机目录读取失败" });
    }
  },

  async addDir() {
    const api = window.aurora?.local;
    if (!api || get().loading) return;
    set({ loading: true, error: null });
    try {
      /* 选目录 + 解析元数据都在主进程做，这一步可能要几十秒。 */
      set(apply(await api.addDir()));
    } catch {
      set({ loading: false, error: "扫描失败，请更换文件夹" });
    }
  },

  async removeDir(dir) {
    const api = window.aurora?.local;
    if (!api) return;
    set(apply(await api.removeDir(dir)));
  },

  async rescan() {
    const api = window.aurora?.local;
    if (!api || get().loading) return;
    set({ loading: true, error: null });
    try {
      set(apply(await api.rescan()));
    } catch {
      set({ loading: false, error: "重新扫描失败" });
    }
  },
}));
