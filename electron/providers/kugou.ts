import {
  kugouAlbum,
  kugouArtist,
  kugouArtistAlbums,
  kugouArtistSongs,
  kugouCommentSend,
  kugouComments,
  kugouLike,
  kugouLikes,
  kugouLoginStatus,
  kugouLogout,
  kugouLyrics,
  kugouMyPlaylists,
  kugouNewSongs,
  kugouPlaylistCreator,
  kugouPlaylistTracks,
  kugouQrCheck,
  kugouQrCreate,
  kugouRankTracks,
  kugouSearch,
  kugouServerDetail,
  kugouToplists,
  kugouStreamUrl,
} from "../kugou/client";
import { kugouFollowedArtists } from "../kugou/client";
import type { KugouSong } from "../kugou/types";
import { loadSettings } from "../settings";
import { qualityForFrom } from "../quality";
import { cacheKey, cachedUrl, warmCache } from "../cache/warm";
import { albumsFromTracks, artistsFromTracks } from "./derive";
import { trackId, type Album, type Artist, type Lyrics, type Playlist, type Provider, type Stream, type Toplist, type Track } from "./types";

/**
 * 酷狗。
 *
 * 上游是 vendor/KuGouMusicApi（本地 Node 服务，由 electron/kugou/client.ts
 * 用 electron 自身以 node 身份拉起），这里只做形状翻译。
 *
 * 播放身份用数字 Audioid：client 内部靠它查本次进程记住的 hash / album_id，
 * 因此「重启后直接播上次那首酷狗歌」会要求重新搜一次——这是上游接口的形状
 * 决定的，adapter 不假装能绕过。
 */

function toTrack(song: KugouSong): Track {
  return {
    id: trackId("kugou", String(song.id)),
    provider: "kugou",
    nativeId: String(song.id),
    title: song.name,
    artists: song.artists.map((a) => a.name).filter(Boolean),
    album: song.album?.name ?? "",
    albumId: song.albumId || (song.album?.id ?? null),
    artistId: song.artists[0]?.id ? String(song.artists[0].id) : null,
    artistIds: song.artists.map((a) => (a.id ? String(a.id) : null)),
    duration: Math.round(song.duration || 0),
    cover: song.album?.picUrl ?? null,
    fee: song.fee ?? 0,
  };
}

const FAILURE_TEXT: Record<string, string> = {
  "login-required": "酷狗需登录后获取播放地址",
  vip: "该曲为酷狗会员专享",
  paid: "该曲需购买后播放",
  unavailable: "该曲在酷狗已下架",
  "service-unavailable": "酷狗本地服务未就绪，请稍后重试",
  unknown: "该曲无法播放，请尝试其他版本",
  network: "无法连接酷狗，请稍后重试",
};

/** 设置里那四档与酷狗的四档同名，白名单挡一下脏值。 */
const KG_QUALITIES = ["standard", "higher", "exhigh", "lossless"] as const;
type KgQualityName = (typeof KG_QUALITIES)[number];

function kugouQuality(): KgQualityName {
  /* 酷狗只到无损；母带、环绕这些是网易云的档位，白名单会把它收成该平台默认档。 */
  return qualityForFrom(loadSettings(), "kugou") as KgQualityName;
}

export const kugouProvider: Provider = {
  id: "kugou",
  label: "酷狗",
  accent: "#2f9bf0",
  capabilities: ["search", "stream", "lyrics", "album", "artist", "artistSongs", "playlist", "myPlaylists", "likeList", "like", "comments", "commentSend", "discover", "toplists", "toplistTracks", "login"],

  async search(
    query,
    limit = 30,
    type: "song" | "album" | "artist" = "song",
  ): Promise<{ songs: Track[]; albums: Album[]; artists: Artist[] }> {
    const result = await kugouSearch(query, "song", limit);
    const tracks = result.songs.map(toTrack);
    /* 上游只有 /search/song，专辑与歌手只能从这批歌里推 */
    if (type === "album") {
      return { songs: [], albums: albumsFromTracks(tracks, "kugou"), artists: [] };
    }
    if (type === "artist") {
      return { songs: [], albums: [], artists: artistsFromTracks(tracks, "kugou") };
    }
    return { songs: tracks, albums: [], artists: [] };
  },

  async stream(nativeId, meta): Promise<Stream> {
    const key = cacheKey("kugou", nativeId);
    const hit = await cachedUrl(key);
    if (hit) return { url: hit, bitrate: 0, level: "缓存", trial: false, expiresAt: null };
    const result = await kugouStreamUrl(Number(nativeId), kugouQuality(), meta);
    if (!result.ok) throw new Error(result.message ?? FAILURE_TEXT[result.reason] ?? "酷狗取流失败");
    warmCache(key, result.url);
    return {
      url: result.url,
      bitrate: result.br,
      level: result.level,
      trial: result.trial,
      expiresAt: null,
    };
  },

  async lyrics(nativeId): Promise<Lyrics> {
    const result = await kugouLyrics(Number(nativeId));
    return { lrc: result?.lrc ?? null, translation: null };
  },

  async album(nativeId): Promise<{ album: Album; tracks: Track[] }> {
    const bundle = await kugouAlbum(nativeId);
    if (!bundle) throw new Error("专辑内容获取失败");
    const d = bundle.detail;
    return {
      album: {
        id: trackId("kugou", String(d.id)),
        provider: "kugou",
        nativeId: String(d.id),
        name: d.name,
        artist: d.artist,
        cover: d.picUrl,
        year: d.year,
        songCount: d.songCount,
      },
      tracks: bundle.songs.map(toTrack),
    };
  },

  async artist(nativeId): Promise<{ artist: Artist; tracks: Track[]; albums: Album[] }> {
    const [detail, songs, albums] = await Promise.all([
      kugouArtist(nativeId).catch(() => null),
      kugouArtistSongs(nativeId, 50, 0).catch(() => []),
      kugouArtistAlbums(nativeId, 24, 0).catch(() => []),
    ]);
    if (!detail) throw new Error("歌手内容获取失败");
    return {
      artist: {
        id: trackId("kugou", String(detail.id)),
        provider: "kugou",
        nativeId: String(detail.id),
        name: detail.name,
        cover: detail.picUrl,
        songCount: detail.songCount,
        albumCount: detail.albumCount,
        briefDesc: detail.intro,
      },
      tracks: songs.map(toTrack),
      albums: albums.map<Album>((a) => ({
        id: trackId("kugou", String(a.id)),
        provider: "kugou",
        nativeId: String(a.id),
        name: a.name,
        artist: a.artist,
        cover: a.picUrl,
        year: a.year,
        songCount: a.songCount,
      })),
    };
  },

  async like(nativeId, liked): Promise<boolean> {
    if (!(await kugouLoginStatus())) throw new Error("酷狗需登录后收藏");
    return kugouLike(Number(nativeId), liked);
  },

  async likeList(): Promise<Track[]> {
    const songs = await kugouLikes(200);
    return songs.map(toTrack);
  },

  async myPlaylists(): Promise<Playlist[]> {
    // 未登录时 kugouMyPlaylists 会退到公开榜，那不是「我的歌单」
    if (!(await kugouLoginStatus())) return [];
    const list = await kugouMyPlaylists(60);
    return list.map((p) => ({
      id: trackId("kugou", String(p.id)),
      provider: "kugou",
      nativeId: String(p.id),
      name: p.name,
      creator: p.creator,
      cover: p.coverUrl,
      count: p.trackCount,
      owned: p.owned,
    }));
  },

  async playlist(nativeId): Promise<{ playlist: Playlist; tracks: Track[] }> {
    const [songs, creator] = await Promise.all([
      kugouPlaylistTracks(nativeId),
      kugouPlaylistCreator(nativeId).catch(() => ""),
    ]);
    return {
      playlist: {
        id: trackId("kugou", nativeId),
        provider: "kugou",
        nativeId,
        name: "酷狗歌单",
        creator,
        count: songs.length,
        cover: songs[0]?.album?.picUrl ?? null,
        owned: false,
      },
      tracks: songs.map(toTrack),
    };
  },

  async toplists(): Promise<Toplist[]> {
    const list = await kugouToplists();
    return list.map((rank) => ({
      id: trackId("kugou", rank.id),
      provider: "kugou" as const,
      nativeId: rank.id,
      name: rank.name,
      cover: rank.cover,
      updateFrequency: rank.freq,
    }));
  },

  async toplistTracks(nativeId): Promise<Track[]> {
    const songs = await kugouRankTracks(nativeId, 100);
    return songs.map(toTrack);
  },

  async discover(kind, limit = 12) {
    if (kind !== "newsongs") return { songs: [], playlists: [] };
    const songs = await kugouNewSongs(limit);
    return { songs: songs.map(toTrack), playlists: [] };
  },

  async myArtists(): Promise<Artist[]> {
    const list = await kugouFollowedArtists();
    return list.map<Artist>((a) => ({
      id: trackId("kugou", a.id),
      provider: "kugou",
      nativeId: a.id,
      name: a.name,
      cover: a.avatarUrl,
      albumCount: 0,
    }));
  },

  async account() {
    const acct = await kugouLoginStatus();
    if (!acct) {
      return { provider: "kugou" as const, loggedIn: false, nickname: null, avatar: null, vip: false, vipTier: 0, level: 0 };
    }
    return {
      provider: "kugou" as const,
      loggedIn: true,
      nickname: acct.nickname,
      avatar: acct.avatarUrl,
      vip: acct.vip === true,
      vipTier: acct.vip === true ? 1 : acct.vip === false ? 0 : null,
      level: 0,
    };
  },

  async qrStart() {
    const session = await kugouQrCreate();
    /* 本地服务没起来时上游连空码都拿不到；这时候摊牌比画一张破图强。 */
    if (!session.imageDataUrl) {
      throw new Error(kugouServerDetail() || "酷狗二维码获取失败，请稍后再试");
    }
    return { key: session.key, image: session.imageDataUrl, url: "" };
  },

  async qrPoll(key) {
    const result = await kugouQrCheck(key);
    return { status: result.status, message: result.message };
  },

  async logout() {
    return kugouLogout();
  },
  async comments(nativeId, cursor = "", limit = 20) {
    const page = await kugouComments(Number(nativeId), cursor, limit);
    if (!page) throw new Error("酷狗评论加载失败");
    return page;
  },

  async commentSend(nativeId, text) {
    return kugouCommentSend(Number(nativeId), text);
  },
};
