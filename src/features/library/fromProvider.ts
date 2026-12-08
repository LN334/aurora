import type {
  ProviderAlbum,
  ProviderArtist,
  ProviderPlaylist,
  ProviderTrack,
} from "../../bridge/env";
import type { Album, Artist, Playlist, SourceId, Track } from "./model";

/** provider 层的统一形状 → 界面层的模型。只这一处做转换，页面不各自映射。 */

/**
 * 封面地址统一升级到 https。
 *
 * 网易云的歌单接口回的是明文 http（`user_playlist` 尤其明显），而页面 CSP 的 img-src
 * 只放行 https —— 不换协议，整排歌单就是一张张破图。图床本身两家协议都收。
 */
export function httpsUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.startsWith("http://") ? "https://" + url.slice(7) : url;
}

export function trackFromProvider(s: ProviderTrack): Track {
  return {
    id: s.id,
    title: s.title,
    artist: s.artists.join(" / "),
    album: s.album,
    albumId: s.albumId,
    artistId: s.artistId,
    artistRefs: s.artists.map((name, i) => ({
      id: s.artistIds?.[i] ?? (i === 0 ? s.artistId ?? null : null),
      name,
    })),
    duration: s.duration,
    source: s.provider as SourceId,
    cover: httpsUrl(s.cover),
    nativeId: s.nativeId,
  };
}

export function albumFromProvider(a: ProviderAlbum): Album {
  return {
    id: a.id,
    name: a.name,
    artist: a.artist,
    year: a.year,
    songCount: a.songCount,
    source: a.provider as SourceId,
    cover: httpsUrl(a.cover),
  };
}

export function artistFromProvider(a: ProviderArtist): Artist {
  return {
    id: a.id,
    name: a.name,
    count: a.songCount ?? 0,
    albumCount: a.albumCount,
    briefDesc: a.briefDesc,
    source: a.provider as SourceId,
    cover: httpsUrl(a.cover),
  };
}

export function playlistFromProvider(p: ProviderPlaylist): Playlist {
  return {
    id: p.id,
    nativeId: p.nativeId,
    name: p.name,
    creator: p.creator,
    count: p.count,
    owned: p.owned,
    source: p.provider as SourceId,
    cover: httpsUrl(p.cover),
  };
}
