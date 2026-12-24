import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import validator from 'gltf-validator'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { generate, inspect } from '../src/generate.js'
import { encodeGLB } from '../src/glb.js'
import { presets, recipe, parsePrompt } from '../src/recipes.js'

const loader = new GLTFLoader()
for (const type of Object.keys(presets)) {
  test(type + ' GLB validates and round-trips at all three detail levels', async () => {
    let previous = 0
    for (const detail of [0, 1, 2]) {
      const asset = generate({type, detail})
      const bytes = encodeGLB(asset)
      const {issues} = await validator.validateBytes(bytes)
      assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages))
      const gltf = await loader.parseAsync(bytes.buffer, '')
      const [mesh] = gltf.scene.children
      assert.deepEqual(mesh.userData.gameforge, asset.config)
      assert.deepEqual(inspect(mesh.geometry), asset.stats)
      for (const attr of ['position', 'normal', 'color']) {
        assert.deepEqual(mesh.geometry.getAttribute(attr).array, asset.geometry.getAttribute(attr).array)
      }
      assert.ok(asset.stats.triangles > previous)
      previous = asset.stats.triangles
    }
  })
  test(type + ' is reproducible and sensitive to seed', () => {
    const input = {type, seed: 0}
    const original = generate(input)
    const second = generate({...input, seed: 42})
    assert.deepEqual(encodeGLB(original), encodeGLB(generate(original.config)))
    assert.notDeepEqual(original.geometry.attributes.position.array, second.geometry.attributes.position.array)
  })
  test(type + ' stays grounded, centered and finite at parameter limits', () => {
    for (const seed of [0, 7, 999999999]) {
      for (const detail of [0, 1, 2]) {
        for (const base of [true, false]) {
          for (const extreme of [0, 1]) {
            const height = extreme ? 20 : 0.5
            const {stats} = generate({type, base, detail, seed, height,
              shape: presets[type].shape[extreme], width: extreme ? 160 : 55, scatter: extreme * 100})
            assert.ok(Math.abs(stats.max[1] - height) < 1e-5)
            assert.equal(stats.min[1], 0)
            for (const i of [0, 2]) assert.ok(Math.abs(stats.max[i] + stats.min[i]) < 1e-5)
          }
        }
      }
    }
  })
}

test('rejects invalid recipes and geometry before export', () => {
  for (const invalid of [
    {height: 0}, {seed: 1.5}, {seed: -1}, {width: Infinity}, {shape: 90}, {base: 'false'},
    {detail: 3}, {scatter: 200}, {colors: ['red']}, {unexpected: true},
  ]) assert.throws(() => recipe('pine', invalid))
  for (const type of ['toString', '__proto__', 'boat']) assert.throws(() => generate({type}))
  for (const damage of [
    g => g.attributes.position.setX(0, NaN),
    g => g.attributes.normal.setXYZ(0, 0, 0, 0),
    g => g.attributes.color.setX(0, -1),
    g => g.attributes.position.array.fill(0, 0, 9),
    g => g.translate(0, 0.2, 0),
  ]) {
    const asset = generate({type: 'rock'})
    damage(asset.geometry)
    assert.throws(() => encodeGLB(asset))
  }
})

test('English and Chinese prompts map to matching parameters', () => {
  const c = parsePrompt('blue cottage 6 m detailed seed 42')
  assert.deepEqual(c, parsePrompt('蓝色木屋 6 米 精细 种子 42'))
  assert.deepEqual(c, parsePrompt('藍色木屋 6 公尺 精細 種子 42'))
  assert.equal(c.colors[0], '#477bb1')
  assert.equal(c.seed, 42)
  assert.equal(c.height, 6)
  assert.equal(c.detail, 2)
  assert.equal(parsePrompt('unknown subject'), null)
  assert.equal(parsePrompt('高大的松树 无底座').base, false)
  assert.equal(parsePrompt('wide rocks without a base').width, 135)
  assert.equal(parsePrompt('秋天的枫树').type, 'maple')
  assert.equal(parsePrompt('stone tower').type, 'tower')
  assert.equal(parsePrompt('magic crystal').type, 'crystal')
})

test('example recipes are usable', async () => {
  for (const file of ['blue-cottage', 'woodland']) {
    const inputs = JSON.parse(await readFile(new URL('../examples/' + file + '.json', import.meta.url)))
    for (const config of [inputs].flat()) assert.ok(generate(config).stats.triangles > 0)
  }
})

test('Japanese, Korean and Spanish modifiers match the same recipe across languages', () => {
  for (const descriptions of [
    ['blue cottage 6 m detailed seed 42', '青い小屋 ６メートル 精密 シード：４２',
      '파란 오두막 6미터 정교하게 시드 42', 'CABAÑA azul de 6 metros detallada semilla 42'],
    ['wide red tower 8.5 m no base', '幅広の赤い塔 ８．５ｍ 台座なし',
      '넓은 빨간 탑 8.5미터 받침대 없이', 'torre roja ancha de 8,5 metros sin base'],
    ['simple small green pine', '簡単な小さい緑の松', '단순한 작은 초록 소나무', 'pino pequeño verde sencillo'],
    ['tall slim purple crystal seed 0', '高い細い紫の水晶 シード0', '높은 좁은 보라색 수정 시드0', 'cristal alto estrecho morado semilla 0'],
    ['white rock', '白い岩', '흰색 바위', 'roca blanca'],
    ['yellow maple', '黄色のカエデ', '노란 단풍나무', 'arce amarillo'],
  ]) {
    const expected = parsePrompt(descriptions[0])
    assert.ok(expected)
    for (const phrase of descriptions.slice(1)) assert.deepEqual(parsePrompt(phrase), expected, phrase)
  }
  assert.equal(parsePrompt('espinos y retorcer'), null)
  assert.equal(parsePrompt('caban\u0303a 23,9 metros').height, 20)
  assert.equal(parsePrompt('모르는 대상'), null)
})
