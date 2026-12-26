import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveObjectURL } from 'node:buffer'
import { readFile } from 'node:fs/promises'
import { spriteCameras } from '../src/framing.js'
import { createSheetPreview, frameViewport, sheetLayout, sheetManifest } from '../src/sheets.js'

test('all 12 layouts tile the PNG exactly, correcting only the WebGL row origin', () => {
  for (const [count, columns, rows] of [[4,2,2], [8,4,2], [16,4,4]]) {
    for (const size of [64, 128, 256, 512]) {
      const layout = sheetLayout(count, size)
      assert.deepEqual([layout.columns, layout.rows], [columns, rows])
      assert.deepEqual([layout.width, layout.height], [columns * size, rows * size])
      assert.ok(layout.width <= 2048 && layout.height <= 2048)
      assert.equal(layout.frames.length, count)
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < columns; col++) {
          const index = row * columns + col
          const frame = layout.frames[index]
          assert.deepEqual(frame, {index, angle: 360 * index / count, x: col * size, y: row * size, w: size, h: size})
          assert.deepEqual(frameViewport(layout.height, frame), [col * size, (rows - 1 - row) * size, size, size])
        }
      }
    }
  }
})

test('the default preserves the quick export and custom metadata matches the source and PNG', async () => {
  const config = JSON.parse(await readFile(new URL('../examples/blue-cottage.json', import.meta.url), 'utf8'))
  const original = structuredClone(config)
  const standard = sheetManifest(config, sheetLayout())
  assert.equal(standard.image, 'gameforge-cottage-48326-sprites.png')
  assert.deepEqual([standard.width, standard.height, standard.directions], [1024, 512, 8])
  assert.deepEqual(standard.frames[4], {index: 4, angle: 180, x: 0, y: 256, w: 256, h: 256})
  const custom = JSON.parse(JSON.stringify(sheetManifest(config, sheetLayout(16, 128))))
  assert.equal(custom.version, 1)
  assert.equal(custom.image, 'gameforge-cottage-48326-sprites-16x128.png')
  assert.equal(custom.origin, 'top-left')
  assert.equal(custom.axis, '+Y')
  assert.deepEqual(custom.frames[15], {index: 15, angle: 337.5, x: 384, y: 384, w: 128, h: 128})
  assert.deepEqual(config, original)
})

test('invalid counts and sizes are rejected before allocating views or an oversized PNG', () => {
  for (const count of [0, 6, -4, 8.1, '8', null, NaN, Infinity, 1e9]) {
    assert.throws(() => sheetLayout(count), RangeError)
    assert.throws(() => spriteCameras(null, null, count), RangeError)
  }
  for (const size of [0, 32, -64, 128.1, '256', null, NaN, Infinity, 1024]) {
    assert.throws(() => sheetLayout(8, size), RangeError)
  }
})

const blob = text => new Blob([text], {type: 'image/png'})
const decoded = layout => ({naturalWidth: layout.width, naturalHeight: layout.height})

test('a later render wins if an older encoder completes or rejects after it', async () => {
  for (const fail of [false, true]) {
    const slow = Promise.withResolvers()
    const latest = sheetLayout(4, 128)
    const png = blob('new')
    let reads = 0
    const preview = createSheetPreview(layout => layout === latest ? png : slow.promise,
      () => { reads++; return decoded(latest) })
    const stale = preview.update(sheetLayout())
    const result = await preview.update(latest)
    if (fail) slow.reject(Error('Old encode failed'))
    else slow.resolve(blob('old'))
    assert.equal(await stale, undefined)
    assert.equal(reads, 1)
    assert.equal(result.layout, latest)
    assert.equal(result.png, png)
    assert.equal(await resolveObjectURL(result.url).text(), 'new')
    preview.clear()
    assert.equal(resolveObjectURL(result.url), undefined)
  }
})

test('changing settings or closing during decode revokes the old URL immediately', async () => {
  for (const close of [true, false]) {
    const waiting = Promise.withResolvers()
    const started = Promise.withResolvers()
    const latest = sheetLayout(16, 512)
    let first = true
    const preview = createSheetPreview(() => blob('encoded'), url => {
      if (!first) return decoded(latest)
      first = false
      started.resolve(url)
      return waiting.promise
    })
    const old = preview.update(sheetLayout())
    const url = await started.promise
    assert.ok(resolveObjectURL(url))
    const next = close ? preview.clear() : preview.update(latest)
    assert.equal(resolveObjectURL(url), undefined)
    waiting.reject(Error('Revoked during decode'))
    assert.equal(await old, undefined)
    if (!close) {
      const current = await next
      assert.ok(resolveObjectURL(current.url))
      preview.clear()
      assert.equal(resolveObjectURL(current.url), undefined)
    }
  }
})

test('failed encodes and mismatched or unreadable images disable the pair and permit a retry', async () => {
  const layout = sheetLayout()
  for (const invalid of [null, new Blob([], {type: 'image/png'}), new Blob(['text'])]) {
    const preview = createSheetPreview(() => invalid, () => assert.fail('unexpected decode'))
    await assert.rejects(preview.update(layout), /encoding/)
  }
  let attempt = 0, lastUrl
  const preview = createSheetPreview(() => blob('data'), url => {
    lastUrl = url
    if (++attempt === 1) throw Error('Unreadable')
    return decoded(attempt === 2 ? sheetLayout(4, 64) : layout)
  })
  await assert.rejects(preview.update(layout), /Unreadable/)
  assert.equal(resolveObjectURL(lastUrl), undefined)
  await assert.rejects(preview.update(layout), /dimensions/)
  assert.equal(resolveObjectURL(lastUrl), undefined)
  assert.equal((await preview.update(layout)).layout, layout)
  preview.clear()
  preview.clear()
  assert.equal(resolveObjectURL(lastUrl), undefined)
})
