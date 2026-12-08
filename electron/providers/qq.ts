import {
  qqAlbum,
  qqCommentSend,
  qqComments,
  qqCollectedAlbums,
  qqLoginStatus,
  qqLogout,
  qqLiked,
  qqLikeByMid,
  qqLyrics,
  qqMyPlaylists,
  qqNewSongs,
  qqPlaylistTracks,
  qqQrCheck,
  qqQrCreate,
  qqSearch,
  qqSongIdOfMid,
  qqStreamUrl,
  qqToplists,
} from "../qq/client";
import { qqFollowedArtists } from "../qq/client";
import type { QqAccount, QqSong } from "../qq/types";
import { loadSettings } from "../settings";
import { qualityForFrom } from "../quality";
import { cacheKey, cachedUrl, warmCache } from "../cache/warm";
import { albumsFromTracks, artistsFromTracks } from "./derive";
import { trackId, type Album, type Artist, type Lyrics, type Playlist, type Provider, type Stream, type Toplist, type Track } from "./types";

/**
 * QQ 音乐。
 *
 * 上游（@yakult-green-tea/qq-music-api）是个 Koa 服务，旧仓的 electron/qq 已经
 * 把它拉起来并做了全部接口调用与归一化，这里只把结果翻译成统一形状，
 * 不再自己拼 HTTP 请求。
 */

function toTrack(song: QqSong): Track {
  return {
    id: trackId("qq", song.songmid),
    provider: "qq",
    /* 播放身份用 songmid：数字 id 只在本机这次的搜索缓存里查得到 */
    nativeId: song.songmid,
    title: song.name,
    artists: song.artists.map((a) => a.name).filter(Boolean),
    album: song.album?.name ?? "",
    albumId: song.album?.id ? String(song.album.id) : null,
    artistId: song.artists[0]?.id ? String(song.artists[0].id) : null,
    /* 跳艺人页用 mid：数字 id 只在本机缓存里有，别的接口不认。 */
    artistIds: song.artists.map((a) => (a.mid ? a.mid : a.id ? String(a.id) : null)),
    duration: Math.round(song.duration || 0),
    cover: song.album?.picUrl ?? null,
    fee: song.fee ?? 0,
  };
}

const FAILURE_TEXT: Record<string, string> = {
  login: "这首歌要登录 QQ 音乐后才能播放",
  vip: "这首歌是会员专享，当前账号听不了",
  paid: "这首歌需要购买才能播放",
  unavailable: "这首歌在 QQ 音乐已下架",
  unknown: "该曲无法播放，请尝试其他版本",
  network: "QQ 音乐连不上，稍后再试",
};

/** 设置里那四档与 QQ 的四档同名，落到这里只做一次白名单，避免脏值直达上游。 */
const QQ_QUALITIES = ["standard", "higher", "exhigh", "lossless"] as const;
type QqQualityName = (typeof QQ_QUALITIES)[number];

function qqQuality(): QqQualityName {
  /* QQ 只到无损，更高档位与网易云不对应，越界值收成该平台默认档。 */
  return qualityForFrom(loadSettings(), "qq") as QqQualityName;
}

export const qqProvider: Provider = {
  id: "qq",
  label: "QQ音乐",
  accent: "#2ec27e",
  capabilities: [
      "search",
      "stream",
      "lyrics",
      "playlist",
      "album",
      "login",
      "myAlbums",
      "myPlaylists",
      "likeList",
      "like",
      "comments",
      "commentSend",
      "discover",
      "toplists",
      "toplistTracks",
    ],

  async search(
    query,
    limit = 30,
    type: "song" | "album" | "artist" = "song",
  ): Promise<{ songs: Track[]; albums: Album[]; artists: Artist[] }> {
    const result = await qqSearch(query, "song", limit);
    const tracks = result.songs.map(toTrack);
    const albums = result.albums.map<Album>((a) => ({
        id: trackId("qq", String(a.id)),
        provider: "qq",
        nativeId: String(a.id),
        name: a.name,
        artist: a.artist,
        cover: a.picUrl,
        year: a.year,
        songCount: a.songCount,
      }));
    const artists = result.artists.map<Artist>((a) => ({
      id: trackId("qq", String(a.id)),
      provider: "qq",
      nativeId: String(a.id),
      name: a.name,
      cover: a.picUrl,
      albumCount: a.albumCount,
    }));

    /* QQ 的分类参数到不了上游，只能拿搜到的歌再补一层（去重后并进来看得着的那几条） */
    const seenA = new Set(albums.map((a) => a.nativeId));
    for (const a of albumsFromTracks(tracks, "qq")) {
      if (!seenA.has(a.nativeId)) {
        seenA.add(a.nativeId);
        albums.push(a);
      }
    }
    const seenR = new Set(artists.map((a) => a.nativeId));
    for (const r of artistsFromTracks(tracks, "qq")) {
      if (!seenR.has(r.nativeId)) {
        seenR.add(r.nativeId);
        artists.push(r);
      }
    }

    if (type === "album") return { songs: [], albums, artists: [] };
    if (type === "artist") return { songs: [], albums: [], artists };
    return { songs: tracks, albums, artists };
  },

  async stream(nativeId): Promise<Stream> {
    const key = cacheKey("qq", nativeId);
    const hit = await cachedUrl(key);
    if (hit) return { url: hit, bitrate: 0, level: "缓存", trial: false, expiresAt: null };
    const result = await qqStreamUrl(nativeId, qqQuality());
    if (!result.ok) throw new Error(FAILURE_TEXT[result.reason] ?? result.message ?? "QQ 音乐取流失败");
    warmCache(key, result.url);
    return {
      url: result.url,
      bitrate: result.br,
      level: result.level,
      trial: result.trial,
      expiresAt: null,
    };
  },

async toplists(): Promise<Toplist[]> {
    const boards = await qqToplists()
    return boards.map((board) => ({
      id: trackId("qq", String(board.id)),
      provider: "qq",
      nativeId: String(board.id),
      name: board.name,
      cover: board.cover || null,
      updateFrequency: board.updateTime ? "更新于 " + board.updateTime : "",
    }))
  },

  async toplistTracks(nativeId): Promise<Track[]> {
    const songs = await qqPlaylistTracks(nativeId)
    return songs.map(toTrack)
  },

  async lyrics(nativeId): Promise<Lyrics> {
    const result = await qqLyrics(nativeId);
    return { lrc: result?.lrc ?? null, translation: result?.translation ?? null };
  },

  async like(nativeId, liked): Promise<boolean> {
    if (!(await qqLoginStatus())) throw new Error("QQ音乐需登录后收藏");
    return qqLikeByMid(nativeId, liked);
  },

  async likeList(): Promise<Track[]> {
    const songs = await qqLiked();
    return songs.map(toTrack);
  },

  async myPlaylists(): Promise<Playlist[]> {
    const list = await qqMyPlaylists(60);
    return list.map((p) => ({
      id: trackId("qq", String(p.id)),
      provider: "qq",
      nativeId: String(p.id),
      name: p.name,
      creator: p.creator,
      cover: p.coverUrl,
      count: p.trackCount,
      owned: p.owned,
    }));
  },

  async playlist(nativeId): Promise<{ playlist: Playlist; tracks: Track[] }> {
    const songs = await qqPlaylistTracks(nativeId);
    return {
      playlist: {
        id: trackId("qq", nativeId),
        provider: "qq",
        nativeId,
        name: "QQ 歌单",
        creator: "",
        count: songs.length,
        cover: songs[0]?.album?.picUrl ?? null,
        owned: false,
      },
      tracks: songs.map(toTrack),
    };
  },

  /** 收藏的专辑：未登录上游给空，这里照实空着。 */
  async discover(kind, limit = 12): Promise<{ songs: Track[]; playlists: Playlist[] }> {
    /* 只补新歌这一路：推荐歌单要登录，未登录时上游给空，不如不做 */
    if (kind !== "newsongs") return { songs: [], playlists: [] };
    const songs = await qqNewSongs(limit);
    return { songs: songs.map(toTrack), playlists: [] };
  },

  async myAlbums(limit = 200): Promise<Album[]> {
    const list = await qqCollectedAlbums(limit);
    return list.map<Album>((a) => ({
      id: trackId("qq", a.id),
      provider: "qq",
      nativeId: String(a.id),
      name: a.name,
      artist: a.artistName,
      cover: a.coverUrl,
      year: a.year,
      songCount: a.songCount,
    }));
  },

  async myArtists(limit = 200): Promise<Artist[]> {
    const list = await qqFollowedArtists(limit);
    return list.map<Artist>((a) => ({
      id: trackId("qq", a.mid || String(a.id)),
      provider: "qq",
      nativeId: a.mid || String(a.id),
      name: a.name,
      cover: a.avatarUrl,
      albumCount: a.albumCount ?? 0,
      songCount: a.musicCount,
    }));
  },

  async album(nativeId): Promise<{ album: Album; tracks: Track[] }> {
    const numeric = Number(nativeId);
    if (!Number.isFinite(numeric)) throw new Error("这张专辑没有取到内容");
    const bundle = await qqAlbum(numeric);
    if (!bundle) throw new Error("这张专辑没有取到内容");
    const d = bundle.detail;
    return {
      album: {
        id: trackId("qq", String(d.id)),
        provider: "qq",
        nativeId: String(d.id),
        name: d.name,
        artist: d.artistName,
        cover: d.coverUrl,
        year: d.year,
        songCount: d.trackCount,
      },
      tracks: bundle.songs.map(toTrack),
    };
  },

  async account() {
    const acct: QqAccount | null = await qqLoginStatus();
    if (!acct) {
      return { provider: "qq" as const, loggedIn: false, nickname: null, avatar: null, vip: false, vipTier: 0, level: 0 };
    }
    return {
      provider: "qq" as const,
      loggedIn: true,
      nickname: acct.nickname,
      avatar: acct.avatarUrl,
      vip: acct.vip === true,
      vipTier: acct.vip === true ? 1 : acct.vip === false ? 0 : null,
      level: 0,
    };
  },

  async qrStart() {
    const session = await qqQrCreate();
    return { key: session.key, image: session.imageDataUrl, url: "" };
  },

  async qrPoll(key) {
    const result = await qqQrCheck(key);
    return { status: result.status, message: result.message };
  },

  async logout() {
    return await qqLogout();
  },
  async comments(nativeId, cursor = "", limit = 20) {
    const id = qqSongIdOfMid(nativeId);
    if (!id) throw new Error("请先搜索并播放过该曲后再查看评论");
    const page = await qqComments(id, cursor, limit);
    if (!page) throw new Error("QQ音乐评论加载失败");
    return page;
  },

  async commentSend(nativeId, text) {
    const id = qqSongIdOfMid(nativeId);
    if (!id) throw new Error("请先搜索并播放过该曲后再发表评论");
    return qqCommentSend(id, text);
  },
};
