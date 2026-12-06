import { create } from "zustand";
import type { ProviderInfo, ProviderSearch } from "../../bridge/env";
import { albumFromProvider, artistFromProvider, trackFromProvider } from "../library/fromProvider";
import { mergeAlbums, mergeArtists, mergeTracks } from "../library/merge";
import type { Album, Artist, Track } from "../library/model";

/** 搜什么。三家都接搜索，但一次只显示一类，避免面板变成大杂烩。 */
export type SearchKind = "song" | "artist" | "album";

export const SEARCH_TABS: { key: SearchKind; label: string }[] = [
  { key: "song", label: "歌曲" },
  { key: "artist", label: "歌手" },
  { key: "album", label: "专辑" },
];

type SearchStore = {
  q: string;
  kind: SearchKind;
  songs: Track[];
  artists: Artist[];
  albums: Album[];
  loading: boolean;
  error: string | null;
  /** 输入框有字、面板就开着 */
  open: boolean;
  setQ: (q: string) => void;
  setKind: (kind: SearchKind) => void;
  close: () => void;
  clear: () => void;
};

let seq = 0;
/** 哪几家接了搜索。第一次用的时候问一次就缓存住。 */


/** 各平台结果轮流取一条，保证第一屏就能看到每一家。 */
function interleave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  const max = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < max; i += 1) {
    for (const list of lists) {
      const item = list[i];
      if (item) out.push(item);
    }
  }
  return out;
}

async function searchProviders(): Promise<string[]> {
  const api = window.aurora?.provider;
  if (!api) return [];
  /* 每次都问一遍能力表：用户在设置里刚启用的平台要立刻能搜到，
     主进程回一张表是微秒级的，不值得缓存。 */
  const caps = await api.caps().catch(() => []);
  return (caps as ProviderInfo[])
    .filter((p) => p.capabilities.includes("search") && p.enabled)
    .map((p) => p.id);
}

/**
 * 搜索走所有接了 search 的平台，结果合并。
 *
 * 同一首歌几家都有时并成一行（多出来源），这样点进去只有一条，
 * 播的时候再按音源优先级挑能出流的那家。歌手与专辑同理。
 */
export const useSearch = create<SearchStore>((set, get) => ({
  q: "",
  kind: "song",
  songs: [],
  artists: [],
  albums: [],
  loading: false,
  error: null,
  open: false,

  setQ: (q) => {
    /* 同一个词不重跑：防抖、点历史、回车可能各喊一次，结果还在就不必再问上游。 */
    const current = get();
    if (q === current.q) {
      if (q && !current.open) set({ open: true });
      return;
    }
    set({ q, open: q.length > 0 });
    if (!q) {
      set({ songs: [], artists: [], albums: [], loading: false, error: null });
      return;
    }
    void run(q, get().kind, set);
  },

  setKind: (kind) => {
    if (kind === get().kind) return;
    set({ kind });
    const q = get().q;
    if (q) void run(q, kind, set);
  },

  close: () => set({ open: false }),
  clear: () =>
    set({ q: "", open: false, songs: [], artists: [], albums: [], error: null, loading: false }),
}));

type Setter = (patch: Partial<SearchStore>) => void;

async function run(q: string, kind: SearchKind, set: Setter): Promise<void> {
  const mine = ++seq;
  set({ loading: true, error: null });
  const api = window.aurora?.provider;
  if (!api) {
    set({ loading: false, error: "桌面服务未就绪" });
    return;
  }

  const ids = await searchProviders();
  const results = await Promise.all(
    ids.map(async (id) => {
      /* 一家抖一下不该让整条结果少一半，失败就再来一次 */
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const res = await api.call<ProviderSearch>(id, "search", [q, 20, kind]);
          if (res.ok) return res.data;
        } catch {
          /* 落到下一轮重试 */
        }
        if (attempt === 0) await new Promise((r) => setTimeout(r, 500));
      }
      return null;
    }),
  );
  if (mine !== seq) return;

  const hit = results.filter((r): r is ProviderSearch => r !== null);
  /* 三种「没结果」得分开说：没开平台、平台全挂、真没有这首歌。 */
  const empty =
    ids.length === 0
      ? "还没有启用任何平台，可前往设置 → 音源 启用"
      : hit.length === 0
        ? "搜索失败，请稍后重试"
        : "无匹配结果，请更换关键词";

  if (kind === "song") {
    const lists = hit.map((r) => r.songs.map(trackFromProvider));
    const all = interleave(lists);
    if (all.length === 0) {
      set({ songs: [], loading: false, error: empty });
      return;
    }
    set({ songs: mergeTracks(all), loading: false, error: null });
    return;
  }

  if (kind === "artist") {
    const all = interleave(hit.map((r) => r.artists.map(artistFromProvider)));
    set({
      artists: mergeArtists(all),
      loading: false,
      error: all.length === 0 ? empty : null,
    });
    return;
  }

  const all = interleave(hit.map((r) => r.albums.map(albumFromProvider)));
  set({
    albums: mergeAlbums(all),
    loading: false,
    error: all.length === 0 ? empty : null,
  });
}
