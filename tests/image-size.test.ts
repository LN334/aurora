import test from 'node:test'
import assert from 'node:assert/strict'

import { imageSizeOf } from '../electron/protocols/remote-protocol.ts'

/* 这些图都是现造的头部，不是真图片：`imageSizeOf` 只该读头部字段。 */

function png(width: number, height: number): Buffer {
  const buf = Buffer.alloc(33)
  buf.writeUInt32BE(0x89504e47, 0)
  buf.writeUInt32BE(0x0d0a1a0a, 4)
  buf.writeUInt32BE(13, 8)
  buf.write('IHDR', 12, 'latin1')
  buf.writeUInt32BE(width, 16)
  buf.writeUInt32BE(height, 20)
  return buf
}

function gif(width: number, height: number): Buffer {
  const buf = Buffer.alloc(24)
  buf.write('GIF89a', 0, 'latin1')
  buf.writeUInt16LE(width, 6)
  buf.writeUInt16LE(height, 8)
  return buf
}

function jpeg(width: number, height: number): Buffer {
  const buf = Buffer.alloc(32)
  buf[0] = 0xff
  buf[1] = 0xd8
  // APP0（长度 16）
  buf[2] = 0xff
  buf[3] = 0xe0
  buf.writeUInt16BE(16, 4)
  // SOF0：精度 8，高、宽各 2 字节
  const sof = 22
  buf[sof] = 0xff
  buf[sof + 1] = 0xc0
  buf.writeUInt16BE(17, sof + 2)
  buf[sof + 4] = 8
  buf.writeUInt16BE(height, sof + 5)
  buf.writeUInt16BE(width, sof + 7)
  return buf
}

function webpVp8x(width: number, height: number): Buffer {
  const buf = Buffer.alloc(40)
  buf.write('RIFF', 0, 'latin1')
  buf.writeUInt32LE(32, 4)
  buf.write('WEBP', 8, 'latin1')
  buf.write('VP8X', 12, 'latin1')
  buf.writeUIntLE(width - 1, 24, 3)
  buf.writeUIntLE(height - 1, 27, 3)
  return buf
}

test('封面尺寸：PNG 头部', () => {
  assert.deepEqual(imageSizeOf(png(96, 96)), { width: 96, height: 96 })
})

test('封面尺寸：GIF 头部', () => {
  assert.deepEqual(imageSizeOf(gif(64, 48)), { width: 64, height: 48 })
})

test('封面尺寸：JPEG 的 SOF 段', () => {
  assert.deepEqual(imageSizeOf(jpeg(300, 200)), { width: 300, height: 200 })
})

test('封面尺寸：WebP 的 VP8X 块', () => {
  assert.deepEqual(imageSizeOf(webpVp8x(400, 300)), { width: 400, height: 300 })
})

test('封面尺寸：认不出就给 null，交给 nativeImage 兜底', () => {
  assert.equal(imageSizeOf(Buffer.from('not an image at all, really')), null)
  assert.equal(imageSizeOf(Buffer.alloc(0)), null)
  assert.equal(imageSizeOf(Buffer.alloc(40)), null)
})
