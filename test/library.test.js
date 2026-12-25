import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { recipe } from '../src/recipes.js'
import { backupKiB, recipeKey, restoreBackup, readBackup, mergeBackup, savedLimit } from '../src/library.js'

const json = value => new Blob([JSON.stringify(value, null, 2)], {type: 'application/json'})
const pine = recipe('pine')
const maple = recipe('maple')
const rock = recipe('rock')
const rows = count => Array.from({length: count}, (_, seed) => recipe('cottage', {seed}))

test('batch examples expand to full recipes, and backups round-trip in order', async () => {
  const file = await readFile(new URL('../examples/woodland.json', import.meta.url))
  const result = await restoreBackup(new Blob([file]), [])
  const expected = JSON.parse(file).map(c => recipe(c.type, c))
  assert.deepEqual(result, {items: expected, added: 6, skipped: 0})
  assert.deepEqual(await restoreBackup(json(result.items), []), result)
  assert.deepEqual(await restoreBackup(json(expected), result.items), {items: expected, added: 0, skipped: 6})
})

test('deduplication ignores order of fields, omitted defaults and hex case, but preserves variations', async () => {
  const saved = Object.freeze([pine, rock])
  const alternate = {...pine, base: false}
  const palette = {...pine, colors: ['#abcdef', ...pine.colors.slice(1)]}
  const merged = await restoreBackup(json([
    {type: 'pine'}, {seed: maple.seed, type: 'maple'}, maple, alternate, palette,
    {...palette, colors: palette.colors.map(color => color.toUpperCase())},
  ]), saved)
  assert.deepEqual(merged, {items: [pine, rock, maple, alternate, palette], added: 3, skipped: 3})
  assert.notEqual(recipeKey(pine), recipeKey(alternate))
  assert.deepEqual(saved, [pine, rock])
})

test('invalid or unreadable files report only safe diagnostics and never partially merge', async () => {
  const saved = [pine]
  const invalid = [
    json(null), json(rock), json([]), new Blob(['[{"type":']), new Blob([new Uint8Array([0xff])]),
    {size: 4, arrayBuffer: async () => { throw Error('synthetic read failure') }},
  ]
  for (const file of invalid) {
    assert.deepEqual(await restoreBackup(file, saved), {error:'backupInvalid'})
  }
  for (const row of [null, [], 1, {type:'unknown'}, {...pine, badField: true},
    {...rock, colors:['bad']}, {...pine, height:0}, {...rock, seed:-1}]) {
    assert.deepEqual(await restoreBackup(json([maple, row, pine]), saved), {error:'backupBadRow', index:2})
  }
  assert.deepEqual(saved, [pine])
})

test('input byte and entry limits apply before deduplication, saved limit applies afterwards', async () => {
  const limit = backupKiB * 1024
  const file = json([pine])
  const exact = new Blob([file, ' '.repeat(limit - file.size)])
  assert.equal((await restoreBackup(exact, [])).added, 1)
  let read = false
  const huge = {size: limit + 1, arrayBuffer: () => { read = true }}
  assert.deepEqual(await restoreBackup(huge, []), {error:'backupTooLarge'})
  assert.equal(read, false)
  assert.deepEqual(await restoreBackup(json(Array(savedLimit+1).fill({type:'rock'})), []), {error:'backupTooMany'})
  const full = rows(savedLimit)
  assert.ok(json(full).size <= limit)
  assert.deepEqual((await restoreBackup(json(full), [])).items, full)
  assert.equal((await restoreBackup(json(full), full)).skipped, savedLimit)
  const existing = full.slice(0, -1)
  assert.equal((await restoreBackup(json([pine, pine]), existing)).items.length, savedLimit)
  assert.deepEqual(await restoreBackup(json([pine, maple]), existing), {error:'savedLimit'})
  assert.equal(existing.length, savedLimit - 1)
})

test('a delayed restore rechecks duplicates and available capacity against the latest collection', async () => {
  const {recipes} = await readBackup(json([pine, rock, pine]))
  assert.deepEqual(mergeBackup([maple, rock], recipes), {items: [maple, rock, pine], added: 1, skipped: 2})
  assert.deepEqual(mergeBackup([maple], recipes), {items: [maple, pine, rock], added: 2, skipped: 1})
  assert.deepEqual(mergeBackup(rows(savedLimit - 1), recipes), {error: 'savedLimit'})
})
