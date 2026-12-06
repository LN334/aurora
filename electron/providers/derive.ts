import { trackId, type Album, type Artist, type ProviderId, type Track } from "./types";

/**
 * 上游没有按分类搜索的接口时，从歌曲结果里推出专辑与歌手。
 *
 * 酷狗只有 `/search/song`，汽水只认关键词，QQ 的分类参数也到不了上游；
 * 但一次搜歌返回的 20 条里已经带着 albumId / artistId / 封面，
 * 足够拼出「这人有哪些专辑」的第一屏。这里是尽力而为，不是完整目录。
 */

export function albumsFromTracks(tracks: Track[], provider: ProviderId, limit = 30): Album[] {
  const seen = new Set<string>();
  const out: Album[] = [];
  for (const t of tracks) {
    const nativeId = t.albumId;
    if (!nativeId || seen.has(nativeId)) continue;
    seen.add(nativeId);
    out.push({
      id: trackId(provider, nativeId),
      provider,
      nativeId,
      name: t.album || "未知专辑",
      artist: t.artists[0] ?? "",
      cover: t.cover,
      year: null,
      songCount: 0,
    });
    if (out.length >= limit) break;
  }
  return out;
}

export function artistsFromTracks(tracks: Track[], provider: ProviderId, limit = 30): Artist[] {
  const seen = new Set<string>();
  const out: Artist[] = [];
  for (const t of tracks) {
    const nativeId = t.artistId;
    if (!nativeId || seen.has(nativeId)) continue;
    seen.add(nativeId);
    out.push({
      id: trackId(provider, nativeId),
      provider,
      nativeId,
      name: t.artists[0] ?? "未知歌手",
      songCount: 0,
      albumCount: 0,
      cover: null,
    });
    if (out.length >= limit) break;
  }
  return out;
}
