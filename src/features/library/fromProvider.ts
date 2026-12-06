import type {
  ProviderAlbum,
  ProviderArtist,
  ProviderPlaylist,
  ProviderTrack,
} from "../../bridge/env";
import type { Album, Artist, Playlist, SourceId, Track } from "./model";

/** provider 层的统一形状 → 界面层的模型。只这一处做转换，页面不各自映射。 */

export function trackFromProvider(s: ProviderTrack): Track {
  return {
    id: s.id,
    title: s.title,
    artist: s.artists.join(" / "),
    album: s.album,
    albumId: s.albumId,
    artistId: s.artistId,
    duration: s.duration,
    source: s.provider as SourceId,
    cover: s.cover,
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
    cover: a.cover,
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
    cover: a.cover,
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
    cover: p.cover,
  };
}
