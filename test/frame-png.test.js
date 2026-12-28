import test from 'node:test'
import assert from 'node:assert/strict'
import { crc32, deflateSync, inflateSync } from 'node:zlib'
import { framePng } from '../src/frame-png.js'
import { sheetLayout } from '../src/sheets.js'

function chunk(type, data) {
  const result = Buffer.alloc(data.length + 12)
  result.writeUInt32BE(data.length)
  result.write(type, 4)
  result.set(data, 8)
  result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4)
  return result
}

// Exercise all five PNG filters, including predictors that cross cell edges.
function fixture(layout) {
  const {width, height} = layout
  const stride = width * 4
  const raw = Buffer.alloc(stride * height)
  const rows = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    const filter = y % 5
    rows[y * (stride + 1)] = filter
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x
      raw[i] = x % 4 === 3 ? (x >> 2) + y : x * 31 + y * 17 + (x >> 6)
      const a = x >= 4 ? raw[i - 4] : 0, b = y ? raw[i - stride] : 0
      const c = x >= 4 && y ? raw[i - stride - 4] : 0
      const distances = [a, b, c].map(n => Math.abs(n - (a + b - c)))
      const paeth = [a, b, c][distances.indexOf(Math.min(...distances))]
      rows[i + y + 1] = raw[i] - [0, a, b, Math.floor((a + b) / 2), paeth][filter]
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height, 4)
  header.set([8, 6], 8)
  const data = deflateSync(rows)
  const png = new Blob([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('sRGB', [0]), chunk('IDAT', data.subarray(0, 23)), chunk('IDAT', data.subarray(23)),
    chunk('IEND', [])], {type: 'image/png'})
  return {png, raw, layout}
}

test('single PNGs match the exact sheet rectangle, including transparent and translucent RGBA', async () => {
  const sheet = fixture(sheetLayout(16, 128))
  const source = Buffer.from(await sheet.png.arrayBuffer())
  for (const index of [0, 6, 15]) {
    const {x, y, w, h} = sheet.layout.frames[index]
    const file = await framePng(sheet, index)
    assert.equal(file.type, 'image/png')
    const bytes = Buffer.from(await file.arrayBuffer())
    assert.deepEqual(bytes.subarray(0, 8), source.subarray(0, 8))
    const blocks = {}
    for (let offset = 8; offset < bytes.length;) {
      const end = offset + 8 + bytes.readUInt32BE(offset)
      assert.equal(bytes.readUInt32BE(end), crc32(bytes.subarray(offset + 4, end)))
      blocks[bytes.toString('ascii', offset + 4, offset + 8)] = bytes.subarray(offset + 8, end)
      offset = end + 4
    }
    assert.deepEqual(Object.keys(blocks), ['IHDR', 'sRGB', 'IDAT', 'IEND'])
    assert.deepEqual([blocks.IHDR.readUInt32BE(), blocks.IHDR.readUInt32BE(4)], [w, h])
    assert.deepEqual(blocks.IHDR.subarray(8), Buffer.from([8, 6, 0, 0, 0]))
    assert.deepEqual(blocks.sRGB, Buffer.from([0]))
    const rows = inflateSync(blocks.IDAT)
    assert.equal(rows.length, (w * 4 + 1) * h)
    for (let i = 0; i < h; i++) {
      const offset = i * (w * 4 + 1), from = ((y + i) * sheet.layout.width + x) * 4
      assert.equal(rows[offset], 0)
      assert.deepEqual(rows.subarray(offset + 1, offset + 1 + w * 4), sheet.raw.subarray(from, from + w * 4))
    }
  }
  assert.deepEqual(Buffer.from(await sheet.png.arrayBuffer()), source)
})

test('stale reads, invalid selections and mismatched sheets cannot produce a frame', async () => {
  const sheet = fixture(sheetLayout(4, 64))
  for (const index of [-1, 4, 1.5]) await assert.rejects(framePng(sheet, index), RangeError)
  await assert.rejects(framePng({...sheet, layout: sheetLayout()}, 0), /Unexpected/)
  const controller = new AbortController()
  const old = framePng(sheet, 3, controller.signal)
  controller.abort()
  await assert.rejects(old, {name: 'AbortError'})
  assert.ok((await framePng(sheet, 0, new AbortController().signal)).size)
})
