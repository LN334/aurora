import { useEffect, useState } from "react";
import { create } from "zustand";
import type { ProviderAlbum, ProviderArtist, ProviderId, ProviderPlaylist, ProviderTrack } from "../../bridge/env";
import {
  albumFromProvider,
  artistFromProvider,
  playlistFromProvider,
  trackFromProvider,
} from "../library/fromProvider";
import { mergeAlbums, mergeArtists, mergePlaylists, mergeTracks } from "../library/merge";
import type { Album, Artist, Playlist, Track } from "../library/model";
import { useSettings } from "../settings/store";

type Row = { songs?: ProviderTrack[]; playlists?: ProviderPlaylist[] };

export type DiscoverKind = "newsongs" | "playlists" | "quality";

/**
 * 首页与库页的目录有多源：哪家有推荐就拉哪家，再按「同歌合并、同名歌单并列来源」合起来。
 * 平台各自的推荐口径不同，正好互补 —— 只用一家时页面会显得各家歌都长一样。
 */
async function callOne<T>(provider: ProviderId, method: string, args: unknown[]): Promise<T | null> {
  const api = window.aurora?.provider;
  if (!api) return null;
  try {
    const res = await api.call<T>(provider, method, args);
    return res.ok ? res.data : null;
  } catch {
    return null;
  }
}

async function withCap(cap: string): Promise<ProviderId[]> {
  const api = window.aurora?.provider;
  if (!api) return [];
  const all = await api.caps().catch(() => []);
  const order = useSettings.getState().value.providerOrder;
  const idx = (id: string) => {
    const at = order.indexOf(id);
    return at < 0 ? 99 : at;
  };
  return all
    .filter((i) => i.capabilities.includes(cap) && i.enabled)
    .map((i) => i.id as ProviderId)
    .sort((a, b) => idx(a) - idx(b));
}

/** 各家交替取，避免排前面的那家独占整屏 */
function interleave<T>(rows: T[][]): T[] {
  const out: T[] = [];
  const max = Math.max(0, ...rows.map((r) => r.length));
  for (let i = 0; i < max; i += 1) {
    for (const row of rows) if (row[i] !== undefined) out.push(row[i]);
  }
  return out;
}

async function gather(kind: DiscoverKind, limit: number, offset = 0) {
  const ids = await withCap("discover");
  const rows = await Promise.all(ids.map((id) => callOne<Row>(id, "discover", [kind, limit, offset])));
  return {
    songs: mergeTracks(interleave(rows.map((r) => (r?.songs ?? []).map(trackFromProvider)))),
    playlists: mergePlaylists(rows.flatMap((r) => (r?.playlists ?? []).map(playlistFromProvider))),
  };
}

/**
 * 库页面共用的目录：推荐歌单、新碟、热门歌手。各页各取一次会把同一接口打三遍，
 * 且每次进页都要等；这里拉一次存住，谁先进来都直接有内容。
 */
type CatalogState = {
  ready: boolean;
  loading: boolean;
  /** 首屏之外的几块（新碟上架、我的歌单/收藏/关注）补完了没有。 */
  detailReady: boolean;
  error: string | null;
  playlists: Playlist[];
  myPlaylists: Playlist[];
  /** 平台新碟，首页「推荐专辑」用；与用户的收藏无关。 */
  newAlbums: Album[];
  /** 用户收藏的专辑，专辑页用。 */
  albums: Album[];
  artists: Artist[];
  init: () => Promise<void>;
  refreshPlaylists: () => void;
  /** 推荐歌单换到下一批：按页向平台再要一屏，不是把已有卡片挪位置。 */
  morePlaylists: (page: number) => Promise<Playlist[]>;
  /** 启用平台变了：清缓存重拉，否则关掉的平台还会留在页面上。 */
  refresh: () => void;
};

let started = false;
/** 正在跑的首次装载；预热与页面同时要目录时共用这一份，不重复打接口。 */
let inflight: Promise<void> | null = null;

export const useCatalog = create<CatalogState>((set, get) => ({
  ready: false,
  loading: false,
  detailReady: false,
  error: null,
  playlists: [],
  myPlaylists: [],

  morePlaylists: async (page) => {
    if (page < 1) return [];
    const disc = await gather("playlists", 18, page * 18);
    return disc.playlists;
  },
  newAlbums: [],
  albums: [],
  artists: [],

  init: () => {
    if (inflight) return inflight;
    if (started && get().ready) return Promise.resolve();
    started = true;
    set({ loading: true, error: null });

    /*
     * 首屏只等推荐歌单，其余三块后台补。
     *
     * 另一处要命的是顺序：以前先 await 推荐歌单、回来后才发「我的歌单/收藏/
     * 关注」，两组网络串成一条，开屏白白多等一轮。现在五路请求同一时刻撒出去，
     * 谁回来写谁。
     */
    const run = async () => {
      const [mineIds, albumIds, artistIds, newIds] = await Promise.all([
        withCap("myPlaylists"),
        withCap("myAlbums"),
        withCap("myArtists"),
        withCap("topAlbums"),
      ]);

      const discP = gather("playlists", 54);
      const mineP = Promise.all(
        mineIds.map((id) => callOne<ProviderPlaylist[]>(id, "myPlaylists", [])),
      );
      /* 专辑页只放用户收藏的：四家各取「我收藏的专辑」再按同名合并。 */
      const albumsP = Promise.all(
        albumIds.map((id) => callOne<ProviderAlbum[]>(id, "myAlbums", [])),
      );
      /* 首页的新碟：四家各取「新碟上架」，与收藏无关。
       * 取 36 张是给「换一批」留池子：一页 12 张，三页换完才向平台再要。 */
      const newP = Promise.all(
        newIds.map((id) => callOne<ProviderAlbum[]>(id, "topAlbums", [36])),
      );
      /* 艺人页只放用户关注的：四家各取「我关注的歌手」再合并。 */
      const artistsP = Promise.all(
        artistIds.map((id) => callOne<ProviderArtist[]>(id, "myArtists", [200])),
      );

      const head = (async () => {
        try {
          const disc = await discP;
          set({
            playlists: disc.playlists,
            ready: true,
            loading: false,
            error: disc.playlists.length ? null : "目录读取失败，请检查网络后重试",
          });
        } catch (e) {
          started = false;
          set({ ready: true, loading: false, error: "目录读取失败：" + String(e) });
        }
      })();

      const tail = head.then(async () => {
        const [mine, albums, newAlbums, artists] = await Promise.all([
          mineP,
          albumsP,
          newP,
          artistsP,
        ]);
        set({
          detailReady: true,
          myPlaylists: mergePlaylists(
            interleave(mine.map((m) => (m ?? []).map(playlistFromProvider))),
          ),
          albums: mergeAlbums(interleave(albums.map((a) => (a ?? []).map(albumFromProvider)))),
          newAlbums: mergeAlbums(
            interleave(newAlbums.map((a) => (a ?? []).map(albumFromProvider))),
          ),
          artists: mergeArtists(
            interleave(artists.map((a) => (a ?? []).map(artistFromProvider))),
          ),
        });
      });

      return { head, tail };
    };

    const boot = run();
    /* 对外的 init() 只代表「首屏就绪」，开屏放行看这个 */
    inflight = boot.then((r) => r.head).finally(() => {
      inflight = null;
    });
    void boot.then((r) => r.tail).catch(() => {});
    return inflight;
  },

  refresh: () => {
    started = false;
    set({
      playlists: [],
      myPlaylists: [],
      newAlbums: [],
      albums: [],
      artists: [],
      ready: false,
      detailReady: false,
      error: null,
    });
    get().init();
  },

  refreshPlaylists: () => {
    void (async () => {
      const disc = await gather("playlists", 18);
      if (disc.playlists.length > 0) set({ playlists: disc.playlists });
    })();
  },
}));

/**
 * 只在首页出现的新歌流：不塞进共享 store。
 *
 * 缓存按「启用平台」分桶——关掉一家再回来时旧数据不该还在，否则页面上会留着
 * 上一轮的平台内容，点开又提示「未启用」。
 */
const songCache = new Map<string, Track[]>();
/** 正在取的那一份：预热已经发起、首页再进页面时不再打第二遍。 */
const songPending = new Map<string, Promise<void>>();

function songKey(kind: DiscoverKind): string {
  return kind + "|" + useSettings.getState().value.enabledProviders.join(",");
}

/**
 * 预热：开屏期间就把新歌流取回来，进首页时命中缓存。
 * 与页面里那份逻辑同一套（空结果重试一次、只缓存非空），避免两条路给出不同结果。
 */
export function prefetchDiscover(kind: DiscoverKind, limit = 12): Promise<void> {
  const key = songKey(kind);
  if (songCache.has(key)) return Promise.resolve();
  const running = songPending.get(key);
  if (running) return running;
  const job = (async () => {
    let next = (await gather(kind, limit)).songs;
    if (next.length === 0) {
      await new Promise((r) => setTimeout(r, 900));
      next = (await gather(kind, limit)).songs;
    }
    if (next.length > 0) songCache.set(key, next);
  })().finally(() => {
    songPending.delete(key);
  });
  songPending.set(key, job);
  return job;
}

export function useDiscover(kind: DiscoverKind, limit = 12): { songs: Track[]; loading: boolean } {
  const enabledKey = useSettings((s) => s.value.enabledProviders.join(","));
  const cacheKey = kind + "|" + enabledKey;
  const [songs, setSongs] = useState<Track[]>(songCache.get(cacheKey) ?? []);
  const [loading, setLoading] = useState(songs.length === 0);

  useEffect(() => {
    const cached = songCache.get(cacheKey);
    if (cached) {
      setSongs(cached);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    void (async () => {
      // 预热已经在取就等它；否则自己取一份（同 prefetchDiscover 的规矩）
      await prefetchDiscover(kind, limit);
      if (!alive) return;
      setSongs(songCache.get(cacheKey) ?? []);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [cacheKey, kind, limit]);

  return { songs, loading };
}
