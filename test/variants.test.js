import test from 'node:test'
import assert from 'node:assert/strict'
import { variantBatch } from '../src/variants.js'
import { presets, recipe } from '../src/recipes.js'
import { generate } from '../src/generate.js'

test('variants wrap at the seed limit, skip the original and continue after the last candidate', () => {
  const config = recipe('crystal', {seed: 999999997})
  const seeds = after => variantBatch(config, after, model => String(model.config.seed)).map(v => v.seed)
  const first = seeds(config.seed)
  assert.deepEqual(first, [999999998,999999999,0,1,2,3])
  assert.deepEqual(seeds(first.at(-1)), [4,5,6,7,8,9])
  assert.deepEqual(seeds(999999996), first)
  assert.deepEqual(seeds(config.seed), first)
})

test('each preset generates six distinct, reproducible models changing only the seed', () => {
  for (const type of Object.keys(presets)) {
    const config = recipe(type, {seed: 0, base: false, scatter: 7, height: 9.1, width: 133,
      shape: presets[type].shape[0], detail: 1, colors: ['#112233','#ee0121','#010101','#ffeacb']})
    const original = structuredClone(config)
    const rendered = []
    const batch = variantBatch(config, config.seed, ({geometry, config: candidate}) => {
      assert.deepEqual(candidate, {...original, seed: rendered.length + 1})
      const replica = generate(candidate).geometry
      for (const name of ['position', 'color']) {
        assert.deepEqual(geometry.attributes[name].array, replica.attributes[name].array)
      }
      replica.dispose()
      // Some seeds change only shading. Compare mesh data without recipe metadata.
      const bytes = name => Buffer.from(geometry.attributes[name].array.buffer)
      const mesh = Buffer.concat([bytes('position'), bytes('color')])
      assert.ok(!rendered.some(previous => previous.equals(mesh)), type)
      rendered.push(mesh)
      return String(candidate.seed)
    })
    assert.equal(batch.length, 6)
    assert.equal(rendered.length, 6)
    assert.deepEqual(config, original)
  }
})

test('identical previews are skipped and every temporary geometry is disposed on success or failure', () => {
  const config = recipe('rock', {seed: 0, detail: 0, base: false})
  let rendered = 0, released = 0
  function watch(render) {
    return variantBatch(config, config.seed, model => {
      rendered++
      const dispose = model.geometry.dispose.bind(model.geometry)
      model.geometry.dispose = () => { released++; dispose() }
      return render(model.config.seed)
    })
  }
  const batch = watch(seed => String(Math.max(seed, 3)))
  assert.deepEqual(batch.map(v => v.seed), [1,4,5,6,7,8])
  assert.equal(released, rendered)
  assert.throws(() => watch(() => 'data:,'), /unavailable/)
  assert.throws(() => watch(() => 'same image'), /distinct/)
  assert.throws(() => watch(seed => {
    if (seed === 4) throw Error('Read failed')
    return String(seed)
  }), /Read failed/)
  assert.equal(released, rendered)
  assert.ok(rendered <= 32)
})
