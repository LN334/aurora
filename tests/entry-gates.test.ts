import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canOpenAlbumPage, canOpenArtistPage, registerProvider } from '../src/features/online/registry.ts'
import type { OnlineMusicProvider, ProviderCapabilities } from '../src/features/online/types.ts'

/*
 * 这两条判据守的是「名字做不做得成按钮」。
 *
 * 光看 id 不够：QQ 没有艺人接口（`artists: false`，catalog 里也刻意没写空实现），
 * 汽水没有专辑页。照着 id 给按钮，点下去只落到「这个平台还没有艺人页」——用户看到
 * 的就是「点了没反应」。判据必须问能力表，而不是问「有没有 id」。
 */

const NOTHING: ProviderCapabilities = {
  search: false,
  playback: false,
  lyrics: false,
  auth: false,
  playlists: false,
  albums: false,
  artists: false,
  recommendations: false,
  userCloud: false,
  likes: false,
  comments: false,
  commentSend: false,
  commentLike: false
}

function fake(
  id: string,
  declared: Partial<ProviderCapabilities>,
  shape: Partial<OnlineMusicProvider> = {}
): OnlineMusicProvider {
  return {
    id,
    displayName: id.toUpperCase(),
    summary: '',
    disclosure: '',
    anonymousNote: '',
    capabilities: { ...NOTHING, ...declared },
    ...shape
  } as unknown as OnlineMusicProvider
}

test('声明了艺人页、也真的实现了，才算开得出来', () => {
  registerProvider(fake('qq', {}))
  assert.equal(canOpenArtistPage('qq'), false)

  registerProvider(fake('netease', { artists: true }, { catalog: { artist: async () => null } as never }))
  assert.equal(canOpenArtistPage('netease'), true)
})

test('只声明不实现仍然不给按钮（那就是死入口）', () => {
  registerProvider(fake('kugou', { artists: true }))
  assert.equal(canOpenArtistPage('kugou'), false)
})

test('专辑页同一套判据，汽水这种没专辑接口的不给入口', () => {
  registerProvider(fake('qishui', { albums: false }))
  assert.equal(canOpenAlbumPage('qishui'), false)

  registerProvider(fake('kugou2', { albums: true }, { catalog: { album: async () => null } as never }))
  assert.equal(canOpenAlbumPage('kugou2'), true)
})

test('不认识的平台一律不给按钮', () => {
  assert.equal(canOpenArtistPage('nope'), false)
  assert.equal(canOpenAlbumPage('nope'), false)
})
