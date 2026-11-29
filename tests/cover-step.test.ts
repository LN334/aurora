import assert from 'node:assert/strict'
import { test } from 'node:test'
import { coverStep, remoteImageUrl, sizedImage } from '../src/features/player/urls.ts'

/*
 * 封面尺寸梯级。
 *
 * 背景是「点进详情页封面又白一下」：卡片要 360、详情要 400，主进程按尺寸分
 * 档缓存，于是同一张封面被下两遍。梯级把两档并成一个地址——缓存键相同，
 * 第二页直接命中。
 */

const cover = 'http://p1.music.126.net/abc==/109951173.jpg'

test('近似的尺寸并到同一档', () => {
  assert.equal(coverStep(360), 400)
  assert.equal(coverStep(400), 400)
  assert.equal(coverStep(300), 400)
})

test('小尺寸不被抬高：列表行仍要小图', () => {
  assert.equal(coverStep(96), 96)
  assert.equal(coverStep(120), 128)
  assert.equal(coverStep(240), 240)
})

test('大图有自己的档', () => {
  assert.equal(coverStep(1000), 1000)
  assert.equal(coverStep(2000), 1000)
})

test('非法尺寸当没给', () => {
  assert.equal(coverStep(0), 0)
  assert.equal(coverStep(-3), 0)
  assert.equal(coverStep(Number.NaN), 0)
})

test('卡片与详情页拿到同一个上游地址', () => {
  const card = sizedImage(cover, 360)
  const detail = sizedImage(cover, 400)
  assert.equal(card, detail)
  assert.match(card, /param=400y400/)
})

test('代理地址也按同一档给', () => {
  const card = remoteImageUrl('https://y.gtimg.cn/a.jpg', 360)
  const detail = remoteImageUrl('https://y.gtimg.cn/a.jpg', 400)
  assert.equal(card, detail)
  assert.match(card, /\/image\/n400\//)
})

test('已经带 param 的地址不再套一层', () => {
  const art = remoteImageUrl(sizedImage(cover, 360), 360)
  assert.equal(art.includes('/image/n'), false)
})
