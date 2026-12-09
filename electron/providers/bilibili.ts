import {
  bilibiliFavoriteTracks,
  bilibiliFavorites,
  bilibiliLogout,
  bilibiliNav,
  bilibiliQrPoll,
  bilibiliQrStart,
  bilibiliRanking,
  bilibiliSearch,
  bilibiliStreamUrl,
} from "../bilibili/client";
import type { BilibiliFavoriteItem, BilibiliQuality, BilibiliVideo } from "../bilibili/types";
import { cacheKey, cachedUrl, warmCache } from "../cache/warm";
import { loadSettings } from "../settings";
import { qualityForFrom } from "../quality";
import { trackId, type AccountInfo, type Playlist, type Provider, type QrPoll, type QrSession, type Stream, type Toplist, type Track } from "./types";

/**
 * B 站。
 *
 * 它不是音乐平台：视频就是「歌」，一个视频 = 一行，UP 主当艺人，没有专辑。
 *
 * 能力按「接口真的能做」开：
 * - search / stream：游客就能用，取流走 DASH 的音频轨；
 * - login：官方 web 扫码接口，登录后 `playurl` 会带上 `SESSDATA`，同一首
 *   MV 游客只有 128k，大会员才给 320k/无损；
 * - myPlaylists / playlist / playlistTracks：用户自己的收藏夹（含默认收藏夹）
 *   当歌单用，视频条目按 aid 取流；
 * - toplists / toplistTracks：音乐区与全站的每日排行。
 *
 * 缺省方法由 registry 统一回 `unsupported`，按钮因此可以直接不画。
 */

function bilibiliQuality(): BilibiliQuality {
  /* B 站按视频音轨分五档，与音乐平台的档位名对齐后直接取。 */
  return qualityForFrom(loadSettings(), "bilibili") as BilibiliQuality;
}

/** 视频 → 共享形状；搜索结果和收藏夹/排行榜都从这里过一道。 */
function videoTrack(
  aid: number,
  title: string,
  upper: string,
  cover: string | null,
  duration: number,
): Track {
  return {
    id: trackId("bilibili", String(aid)),
    provider: "bilibili",
    nativeId: String(aid),
    title,
    artists: upper ? [upper] : [],
    album: "",
    albumId: null,
    duration,
    cover,
    fee: 0,
    artistId: null,
  };
}

function toTrack(video: BilibiliVideo): Track {
  return videoTrack(video.aid, video.title, video.author, video.cover, video.duration);
}

function toItemTrack(item: BilibiliFavoriteItem): Track {
  return videoTrack(item.aid, item.title, item.upper, item.cover, item.duration);
}

function favoriteToPlaylist(
  folder: { id: number; name: string; count: number; cover: string | null },
  creator: string,
): Playlist {
  return {
    id: trackId("bilibili", String(folder.id)),
    provider: "bilibili",
    nativeId: String(folder.id),
    name: folder.name,
    creator,
    cover: folder.cover,
    count: folder.count,
    owned: true,
  };
}

/** 收藏夹可能很长，一页 20 条，最多取 5 页（100 条）——再长就让上游慢慢翻。 */
const FAVORITE_PAGES = 5;

async function favoriteTracks(mediaId: number): Promise<Track[]> {
  const out: Track[] = [];
  for (let page = 1; page <= FAVORITE_PAGES; page++) {
    const items = await bilibiliFavoriteTracks(mediaId, page);
    out.push(...items.map(toItemTrack));
    if (items.length < 20) break;
  }
  return out;
}

export const bilibiliProvider: Provider = {
  id: "bilibili",
  label: "B 站",
  accent: "#fb7299",
  capabilities: ["search", "stream", "login", "myPlaylists", "playlist", "playlistTracks", "toplists", "toplistTracks"],

  async search(query, limit = 30, type) {
    /* 视频没有专辑与艺人结果；要这两类就回空，让上层画「暂无」。 */
    if (type === "album" || type === "artist") {
      return { songs: [], albums: [], artists: [] };
    }
    const videos = await bilibiliSearch(query, limit);
    return { songs: videos.map(toTrack), albums: [], artists: [] };
  },

  async stream(nativeId): Promise<Stream> {
    /* 落过盘的先播本地：地址带时效签名，缓存过的就不必再问一次。 */
    const key = cacheKey("bilibili", nativeId);
    const hit = await cachedUrl(key);
    if (hit) return { url: hit, bitrate: 0, level: "缓存", trial: false, expiresAt: null };

    const result = await bilibiliStreamUrl(Number(nativeId), bilibiliQuality());
    if (!result.ok) throw new Error(result.message ?? "B 站取流失败");
    warmCache(key, result.stream.url);
    return {
      url: result.stream.url,
      bitrate: result.stream.br,
      level: result.stream.level,
      trial: result.stream.trial,
      expiresAt: null,
    };
  },

  async account(): Promise<AccountInfo> {
    const me = await bilibiliNav();
    return {
      provider: "bilibili",
      loggedIn: me.loggedIn,
      nickname: me.nickname || null,
      avatar: me.avatar,
      vip: me.vip,
      vipTier: me.vipTier,
      level: me.level,
    };
  },

  async qrStart(): Promise<QrSession> {
    const code = await bilibiliQrStart();
    return { key: code.key, image: code.image, url: code.url };
  },

  async qrPoll(key: string): Promise<QrPoll> {
    const result = await bilibiliQrPoll(key);
    /* cookie 留在主进程的会话里，不往渲染层送。 */
    return result.status === "confirmed" ? { status: "confirmed" } : result;
  },

  async logout(): Promise<boolean> {
    return bilibiliLogout();
  },

  async myPlaylists(): Promise<Playlist[]> {
    const me = await bilibiliNav();
    if (!me.loggedIn) return [];
    const folders = await bilibiliFavorites();
    return folders.map((folder) => favoriteToPlaylist(folder, me.nickname));
  },

  async playlist(nativeId: string): Promise<{ playlist: Playlist; tracks: Track[] }> {
    const id = Number(nativeId);
    const me = await bilibiliNav();
    const folders = me.loggedIn ? await bilibiliFavorites() : [];
    const found = folders.find((folder) => folder.id === id);
    const tracks = await favoriteTracks(id);
    return {
      playlist: favoriteToPlaylist(
        {
          id,
          name: found?.name ?? "收藏夹",
          count: found?.count ?? tracks.length,
          cover: found?.cover ?? tracks[0]?.cover ?? null,
        },
        me.nickname,
      ),
      tracks,
    };
  },

  async playlistTracks(nativeId: string): Promise<Track[]> {
    return favoriteTracks(Number(nativeId));
  },

  async toplists(): Promise<Toplist[]> {
    return [
      {
        id: trackId("bilibili", "3"),
        provider: "bilibili",
        nativeId: "3",
        name: "音乐区排行",
        cover: null,
        updateFrequency: "每日更新",
      },
      {
        id: trackId("bilibili", "0"),
        provider: "bilibili",
        nativeId: "0",
        name: "全站排行",
        cover: null,
        updateFrequency: "每日更新",
      },
    ];
  },

  async toplistTracks(nativeId: string): Promise<Track[]> {
    const items = await bilibiliRanking(Number(nativeId));
    return items.map(toItemTrack);
  },
};
