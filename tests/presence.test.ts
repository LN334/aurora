import assert from 'node:assert/strict'
import test from 'node:test'
import { songsMatchAlbum, songsMatchArtist } from '../src/features/online/presence-match.ts'
import type { OnlineSong } from '../src/features/online/types.ts'

function song(name: string, album: string, artists: string[]): OnlineSong {
  return {
    id: 1,
    name,
    artists: artists.map((artist, index) => ({ id: index + 1, name: artist })),
    album: { id: 1, name: album, picUrl: null },
    duration: 200,
    fee: 0
  }
}

test('专辑比对：同名专辑 + 对得上的歌手才算', () => {
  const songs = [song('蜃楼', '蜃楼', ['柯暮卿'])]
  assert.equal(songsMatchAlbum(songs, '蜃楼', '柯暮卿'), true)
  assert.equal(songsMatchAlbum(songs, '蜃楼', '别人'), false)
  assert.equal(songsMatchAlbum(songs, '别的专辑', '柯暮卿'), false)
})

test('专辑比对：空白与全角括号不影响判定', () => {
  const songs = [song('歌', '蛰伏（《武动乾坤》第七季）', ['柯暮卿'])]
  assert.equal(songsMatchAlbum(songs, '蛰伏 (《武动乾坤》第七季)', '柯暮卿'), true)
  assert.equal(songsMatchAlbum(songs, ' 蛰伏（《武动乾坤》第七季） ', '柯暮卿'), true)
})

test('专辑比对：多位歌手写在一栏时任一命中即可', () => {
  const songs = [song('歌', '合辑', ['甲', '乙'])]
  assert.equal(songsMatchAlbum(songs, '合辑', '甲 / 乙'), true)
  assert.equal(songsMatchAlbum(songs, '合辑', '甲, 丙'), true)
  assert.equal(songsMatchAlbum(songs, '合辑', '丙 / 丁'), false)
})

test('专辑比对：没给歌手时只比专辑名', () => {
  const songs = [song('歌', '精选集', ['谁'])]
  assert.equal(songsMatchAlbum(songs, '精选集', ''), true)
  assert.equal(songsMatchAlbum(songs, '另一张', ''), false)
})

test('艺人比对：合唱也算有这个人', () => {
  const songs = [song('歌', '专辑', ['甲', '乙'])]
  assert.equal(songsMatchArtist(songs, '乙'), true)
  assert.equal(songsMatchArtist(songs, '丙'), false)
})

test('艺人比对：大小写与空白归一后相同才算', () => {
  const songs = [song('歌', '专辑', ['The Weeknd'])]
  assert.equal(songsMatchArtist(songs, 'the weeknd'), true)
  assert.equal(songsMatchArtist(songs, 'Weeknd'), false)
})

test('空输入不误判', () => {
  const songs = [song('歌', '', [''])]
  assert.equal(songsMatchAlbum(songs, '', ''), false)
  assert.equal(songsMatchArtist(songs, '  '), false)
})
