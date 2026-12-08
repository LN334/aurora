import * as nd from "../netease/client";
import { loadSettings } from "../settings";
import { qualityForFrom } from "../quality";
import { cacheKey, cachedUrl, warmCache } from "../cache/warm";
import type { NeteaseAlbumRef, NeteaseArtist, NeteaseQuality, NeteaseSong } from "../netease/types";
import {
  trackId,
  type AccountInfo,
  type Album,
  type Artist,
  type Capability,
  type Lyrics,
  type Playlist,
  type Provider,
  type QrPoll,
  type QrSession,
  type SearchResult,
  type Stream,
  type Toplist,
  type Track,
} from "./types";

/**
 * 网易云 adapter。
 *
 * 协议细节（a-bogus、cookie、加密调用）留在 `electron/netease/client.ts` 里
 * 不动 —— 那是逆向出来的资产，重写等于重做一遍研究。这里只做一件事：把
 * 它的形状翻译成统一形状。加第五家时，新 adapter 抄这份的骨架即可。
 */
/** 封面统一走 https：http 会被渲染层的 CSP 挡掉。 */
function normalizeCover(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.startsWith("http://") ? "https://" + url.slice(7) : url;
}

function artistNames(artists: NeteaseArtist[]): string[] {
  return artists.map((a) => a.name).filter(Boolean);
}

function albumRef(album: NeteaseAlbumRef | undefined): { name: string; id: string | null; cover: string | null } {
  if (!album) return { name: "", id: null, cover: null };
  return { name: album.name, id: String(album.id), cover: normalizeCover(album.picUrl) };
}

function toTrack(song: NeteaseSong): Track {
  const album = albumRef(song.album);
  return {
    id: trackId("netease", song.id),
    provider: "netease",
    nativeId: String(song.id),
    title: song.name,
    artists: artistNames(song.artists),
    album: album.name,
    albumId: album.id,
    duration: song.duration,
    cover: album.cover,
    fee: song.fee,
    artistId: song.artists[0]?.id ? String(song.artists[0].id) : null,
    artistIds: song.artists.map((a) => (a.id ? String(a.id) : null)),
  };
}

function toPlaylist(p: {
  id: number;
  name: string;
  coverUrl: string | null;
  trackCount: number;
  creator: string;
  subscribed: boolean;
}): Playlist {
  return {
    id: trackId("netease", p.id),
    provider: "netease",
    nativeId: String(p.id),
    name: p.name,
    creator: p.creator,
    cover: p.coverUrl,
    count: p.trackCount,
    owned: !p.subscribed,
  };
}

const capabilities: Capability[] = [
  "search",
  "stream",
  "lyrics",
  "myPlaylists",
  "playlistCreate",
  "playlistAdd",
  "playlistTracks",
  "dailyRecommend",
  "privateFm",
  "album",
  "artist",
  "artistSongs",
  "likeList",
  "like",
  "login",
  "toplists",
  "toplistTracks",
  "playlist",
  "discover",
  "topAlbums",
  "topArtists",
  "myAlbums",
  "myArtists",
  "comments",
  "commentSend",
  "commentLike",
];

export const neteaseProvider: Provider = {
  id: "netease",
  label: "网易云",
  accent: "#e8493c",
  capabilities,

  async search(query, limit = 30, type: "song" | "album" | "artist" = "song"): Promise<SearchResult> {
    const result = await nd.neteaseSearch(query, type, limit);
    return {
      songs: result.songs.map(toTrack),
      albums: result.albums.map<Album>((a) => ({
        id: trackId("netease", a.id),
        provider: "netease",
        nativeId: String(a.id),
        name: a.name,
        artist: a.artist,
        cover: normalizeCover(a.picUrl),
        year: a.year,
        songCount: a.songCount,
      })),
      artists: result.artists.map<Artist>((a) => ({
        id: trackId("netease", a.id),
        provider: "netease",
        nativeId: String(a.id),
        name: a.name,
        cover: normalizeCover(a.picUrl),
        albumCount: a.albumCount,
      })),
    };
  },

  async stream(nativeId): Promise<Stream> {
    const key = cacheKey("netease", nativeId);
    const hit = await cachedUrl(key);
    if (hit) return { url: hit, bitrate: 0, level: "缓存", trial: false, expiresAt: null };
    const quality = qualityForFrom(loadSettings(), "netease") as NeteaseQuality;
    const result = await nd.neteaseStreamUrl(Number(nativeId), quality);
    if (!result.ok) {
      throw new Error(result.message || "取流失败：" + result.reason);
    }
    /*
     * 上游给的媒体地址常是 http，而渲染层 CSP 只放行 https。
     * 同一首歌的 https 版本一样能取到（网易云 CDN 两个协议都开），
     * 所以在这里一次换掉，别让界面上到处再判协议。
     */
    const url = result.stream.url.replace(/^http:\/\//, "https://");
    warmCache(key, url);
    return {
      url,
      bitrate: result.stream.br,
      level: result.stream.level,
      trial: result.stream.trial,
      expiresAt: null,
    };
  },

  async lyrics(nativeId): Promise<Lyrics> {
    const result = await nd.neteaseLyrics(Number(nativeId));
    return {
      lrc: result?.lrc ?? null,
      translation: result?.translation ?? null,
      instrumental: result?.instrumental,
    };
  },

  async myPlaylists(): Promise<Playlist[]> {
    const list = await nd.neteaseMyPlaylists();
    return list.map(toPlaylist);
  },

  async playlistCreate(name: string): Promise<Playlist | null> {
    const created = await nd.neteasePlaylistCreate(name);
    if (!created) return null;
    return {
      id: trackId("netease", created.id),
      provider: "netease",
      nativeId: String(created.id),
      name: created.name,
      creator: "",
      cover: null,
      count: 0,
      owned: true,
    };
  },

  async playlistAdd(nativeId: string, songIds: string[]): Promise<boolean> {
    return nd.neteasePlaylistAddTracks(Number(nativeId), songIds.map(Number));
  },

  async playlistTracks(nativeId): Promise<Track[]> {
    const songs = await nd.neteasePlaylistTracks(Number(nativeId));
    return songs.map(toTrack);
  },

  async dailyRecommend(): Promise<Track[]> {
    const songs = await nd.neteaseDailySongs();
    return songs.map(toTrack);
  },

  async privateFm(limit = 3): Promise<Track[]> {
    const songs = await nd.neteasePersonalFm(limit);
    return songs.map(toTrack);
  },

  async likeList(): Promise<Track[]> {
    const songs = await nd.neteaseLikeList();
    return songs.map(toTrack);
  },

  async like(nativeId, liked): Promise<boolean> {
    if (!(await nd.neteaseLoginStatus())) throw new Error("网易云需登录后收藏");
    return nd.neteaseLike(Number(nativeId), liked);
  },

  async toplists(): Promise<Toplist[]> {
    const list = await nd.neteaseToplists();
    return list.map<Toplist>((item) => ({
      id: trackId("netease", item.id),
      provider: "netease",
      nativeId: String(item.id),
      name: item.name,
      cover: normalizeCover(item.cover),
      updateFrequency: item.updateFrequency,
    }));
  },

  async toplistTracks(nativeId): Promise<Track[]> {
    const songs = await nd.neteaseToplistTracks(Number(nativeId));
    return songs.map(toTrack);
  },

  async album(nativeId): Promise<{ album: Album; tracks: Track[] }> {
    const raw = await nd.neteaseAlbum(Number(nativeId));
    if (!raw) throw new Error("专辑不存在或取不到");
    return {
      album: {
        id: trackId("netease", raw.id),
        provider: "netease",
        nativeId: String(raw.id),
        name: raw.name,
        artist: raw.artist,
        cover: normalizeCover(raw.coverUrl),
        year: raw.year,
        songCount: raw.songs.length,
      },
      tracks: raw.songs.map(toTrack),
    };
  },

  async artist(nativeId): Promise<{ artist: Artist; tracks: Track[]; albums: Album[] }> {
    const id = Number(nativeId);
    const [detail, songs, albums] = await Promise.all([
      nd.neteaseArtistDetail(id).catch(() => null),
      nd.neteaseArtistSongs(id, 50).catch(() => []),
      nd.neteaseArtistAlbums(id, 24).catch(() => []),
    ]);
    const name = detail?.name ?? "未知艺人";
    return {
      artist: {
        id: trackId("netease", id),
        provider: "netease",
        nativeId: String(id),
        name,
        cover: normalizeCover(detail?.coverUrl ?? null),
        albumCount: detail?.albumCount ?? albums.length,
        songCount: detail?.songCount ?? songs.length,
        briefDesc: detail?.briefDesc ?? "",
      },
      tracks: songs.map(toTrack),
      albums: albums.map<Album>((a) => ({
        id: trackId("netease", a.id),
        provider: "netease",
        nativeId: String(a.id),
        name: a.name,
        artist: name,
        cover: normalizeCover(a.coverUrl),
        year: a.year,
        songCount: a.songCount,
      })),
    };
  },

  async playlist(nativeId): Promise<{ playlist: Playlist; tracks: Track[] }> {
    const id = Number(nativeId);
    const [meta, songs] = await Promise.all([
      nd.neteasePlaylistMeta(id).catch(() => null),
      // 曲目取不到不该让整页变白：头部照显示，页面自己说一句「曲目没取到」
      nd.neteasePlaylistTracks(id, 200).catch(() => []),
    ]);
    return {
      playlist: {
        id: trackId("netease", id),
        provider: "netease",
        nativeId: String(id),
        name: meta?.name ?? "歌单",
        creator: meta?.creator ?? "",
        cover: normalizeCover(meta?.coverUrl ?? null),
        count: meta?.trackCount ?? songs.length,
        owned: meta ? !meta.subscribed : false,
      },
      tracks: songs.map(toTrack),
    };
  },

  async discover(kind, limit = 12, offset = 0): Promise<{ songs: Track[]; playlists: Playlist[] }> {
    const result = await nd.neteaseDiscover(kind, limit, offset);
    return {
      songs: result.songs.map(toTrack),
      playlists: result.playlists.map<Playlist>((p) => ({
        id: trackId("netease", p.id),
        provider: "netease",
        nativeId: String(p.id),
        name: p.name,
        creator: p.creator,
        cover: normalizeCover(p.coverUrl),
        count: p.trackCount,
        owned: false,
      })),
    };
  },

  async topArtists(limit = 30, offset = 0): Promise<Artist[]> {
    const list = await nd.neteaseTopArtists(limit, offset);
    return list.map<Artist>((a) => ({
      id: trackId("netease", a.id),
      provider: "netease",
      nativeId: String(a.id),
      name: a.name,
      cover: normalizeCover(a.avatarUrl),
      albumCount: a.albumCount,
      songCount: a.musicCount,
    }));
  },

  async topAlbums(limit = 24, offset = 0): Promise<Album[]> {
    /*
     * 首页「推荐专辑」要能换批，而 album_newest 匿名只回 12 张，area/offset 都被忽略，
     * 一页都翻不动。改取本周热门专辑（几十张）；这条挂了再退回新碟，至少还剩一页。
     */
    const week = await nd.neteaseWeekAlbums(limit).catch(() => []);
    const list = week.length > 0 ? week : await nd.neteaseTopAlbums(limit, offset);
    return list.slice(0, limit).map<Album>((a) => ({
      id: trackId("netease", a.id),
      provider: "netease",
      nativeId: String(a.id),
      name: a.name,
      artist: a.artistName,
      cover: normalizeCover(a.coverUrl),
      year: a.year,
      songCount: a.songCount,
    }));
  },

  /** 收藏的专辑：未登录上游就给空，这里也照实空着。 */
  async myAlbums(limit = 200, offset = 0): Promise<Album[]> {
    const list = await nd.neteaseAlbumSublist(limit, offset);
    return list.map<Album>((a) => ({
      id: trackId("netease", a.id),
      provider: "netease",
      nativeId: String(a.id),
      name: a.name,
      artist: a.artistName,
      cover: normalizeCover(a.coverUrl),
      year: a.year,
      songCount: a.songCount,
    }));
  },

  async myArtists(limit = 200, offset = 0): Promise<Artist[]> {
    const list = await nd.neteaseArtistSublist(limit, offset);
    return list.map<Artist>((a) => ({
      id: trackId("netease", a.id),
      provider: "netease",
      nativeId: String(a.id),
      name: a.name,
      cover: normalizeCover(a.avatarUrl),
      albumCount: a.albumCount,
      songCount: a.musicCount,
    }));
  },

  async account(): Promise<AccountInfo> {
    const me = await nd.neteaseLoginStatus();
    if (!me) {
      return { provider: "netease", loggedIn: false, nickname: null, avatar: null, vip: false, vipTier: 0, level: 0 };
    }
    return {
      provider: "netease",
      loggedIn: true,
      nickname: me.nickname,
      avatar: normalizeCover(me.avatarUrl),
      vip: me.vip,
      vipTier: me.vip ? 1 : 0,
      level: me.level,
    };
  },

  async qrStart(): Promise<QrSession> {
    const s = await nd.neteaseQrCreate();
    return { key: s.key, image: s.imageDataUrl, url: s.url };
  },

  async qrPoll(key: string): Promise<QrPoll> {
    const r = await nd.neteaseQrCheck(key);
    return { status: r.status, message: r.message };
  },

  async logout(): Promise<boolean> {
    return nd.neteaseLogout();
  },
  async comments(nativeId, cursor = "", limit = 20) {
    const page = await nd.neteaseComments(Number(nativeId), cursor, limit);
    if (!page) throw new Error("网易云评论加载失败");
    return page;
  },

  async commentSend(nativeId, text) {
    return nd.neteaseCommentSend(Number(nativeId), text);
  },

  async commentLike(nativeId, commentId, liked) {
    return nd.neteaseCommentLike(Number(nativeId), Number(commentId), liked);
  },
};
