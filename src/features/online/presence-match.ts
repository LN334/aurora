import type { OnlineSong } from './types.ts'
import { normalizeName } from './unify.ts'

/**
 * 一轮搜索结果里有没有「这张专辑 / 这位艺人」。
 *
 * 单独成文件是为了能脱离渲染层跑单测：`presence.ts` 里有 React 与平台注册表，
 * 在 `node --test` 里 import 不进来。
 */

/** 专辑：回来的歌里有同名专辑，且歌手对得上（没给歌手时只比专辑名）。 */
export function songsMatchAlbum(
  songs: readonly OnlineSong[],
  name: string,
  artistName: string
): boolean {
  const want = normalizeName(name)
  if (!want) return false
  const artists = new Set(
    normalizeName(artistName)
      .split(/[/、,&]|feat\.|ft\./i)
      .map((part) => part.trim())
      .filter(Boolean)
  )
  return songs.some((song) => {
    const album = song.album
    if (!album?.name) return false
    if (normalizeName(album.name) !== want) return false
    if (artists.size === 0) return true
    const names = (song.artists ?? []).map((one) => normalizeName(one.name)).filter(Boolean)
    return names.some((one) => artists.has(one))
  })
}

/** 艺人：回来的歌里有这个人唱过（合唱也算，`artists` 里出现即算）。 */
export function songsMatchArtist(songs: readonly OnlineSong[], name: string): boolean {
  const want = normalizeName(name)
  if (!want) return false
  return songs.some((song) => (song.artists ?? []).some((one) => normalizeName(one.name) === want))
}
