import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { readRecipe } from '../src/glb.js'

test('batch diagnostics identify the recipe without echoing JSON or local paths', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'gameforge-check-'))
  t.after(() => rm(dir, {recursive:true, force:true}))
  const file = join(dir, 'local-draft.json')
  const target = join(dir, 'models')
  const run = () => {
    const result = spawnSync(process.execPath, ['scripts/batch.js', file, target], {encoding:'utf8'})
    assert.ok(!result.stderr.includes(dir))
    assert.doesNotMatch(result.stdout + result.stderr, /private-example|local-draft|gameforge-check-/)
    return result
  }
  assert.equal(run().status, 1)
  await writeFile(file, 'private-example')
  assert.match(run().stderr, /UTF-8 JSON/)
  await writeFile(file, '[{"type":"pine"},{"type":"rock","private-example":true}]')
  assert.match(run().stderr, /recipe #2/)
  assert.deepEqual(await readdir(dir), ['local-draft.json'])
  await writeFile(file, '{"type":"pine","seed":4}')
  assert.equal(run().status, 0)
  const output = join(target, '001-pine-4.glb')
  const first = await readFile(output)
  assert.equal((await readRecipe(new Blob([first]))).seed, 4)
  assert.match(run().stderr, /File exists/)
  assert.deepEqual(await readFile(output), first)
})
