import test from 'node:test'
import assert from 'node:assert/strict'
import { OrthographicCamera, Vector3 } from 'three'
import { encodeGLB, readRecipe } from '../src/glb.js'
import { iconCamera, spriteCameras } from '../src/framing.js'
import { generate } from '../src/generate.js'
import { presets, recipe } from '../src/recipes.js'

test('recover all 18 exported recipes without reading the binary payload', async () => {
  for (const type of Object.keys(presets)) {
    for (const detail of [0, 1, 2]) {
      const model = generate({type, detail, seed: 0, width: 148, base: detail !== 0})
      const glb = encodeGLB(model)
      const start = 28 + new DataView(glb.buffer).getUint32(12, true)
      const blob = new Blob([glb])
      const recovered = await readRecipe({
        size: blob.size,
        slice(from, to) {
          assert.ok(to <= start)
          return blob.slice(from, to)
        },
      })
      assert.deepEqual(recovered, model.config)
      assert.deepEqual(encodeGLB(generate(recovered)), glb)
    }
  }
})

test('bound all recipe reads and reject invalid JSON, versions and chunk sizes', async () => {
  const glb = encodeGLB(generate({type:'maple'}))
  const start = 20 + new DataView(glb.buffer).getUint32(12, true)
  for (const [index, value] of [[0,0],[4,1],[8,1],[12,0],[12,65540],[12,15],[16,0],[start,4],[start+4,0]]) {
    const bytes = glb.slice()
    new DataView(bytes.buffer).setUint32(index, value, true)
    await assert.rejects(readRecipe(new Blob([bytes])))
  }
  const json = new TextDecoder().decode(glb.slice(20, start))
  for (const [key, bad] of [['GameForge 0.1','GameForge 2.0'],['gameforge','unrelated'],
    ['"base":true','"base":null'],['"colors"', '"colour"'],['"seed":7205','"seed":-123']]) {
    assert.ok(json.includes(key))
    await assert.rejects(readRecipe(new Blob([glb.slice(0,20), json.replace(key, bad), glb.slice(start)])))
  }
  for (const data of [glb.slice(0,15), glb.slice(0,-1), '{"type":"pine","extra":1}',
    '{"type":"pine"}'+' '.repeat(65536), '{}', 'null', new Uint8Array([255,255])]) {
    await assert.rejects(readRecipe(new Blob([data])))
  }
  assert.deepEqual(await readRecipe(new Blob(['{"type":"pine"}'])), recipe('pine'))
})

test('icon camera centers each silhouette with a 6% margin without changing the view', () => {
  const p = new Vector3()
  for (const type of Object.keys(presets)) {
    for (const base of [true, false]) {
      const { geometry } = generate({type, base, width:base ? 160 : 55})
      const { position } = geometry.attributes
      for (const angle of [[0,1,40],[10,33,-15],[-22,8,-9]]) {
        const camera = new OrthographicCamera(-3,3,2,-2,0.01,500)
        camera.position.set(...angle)
        camera.lookAt(0, 1, 0)
        camera.zoom = 4
        camera.updateProjectionMatrix()
        const view = iconCamera(geometry, camera)
        assert.equal(camera.zoom, 4)
        assert.deepEqual(camera.position.toArray(), angle)
        assert.ok(camera.quaternion.equals(view.quaternion))
        let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity
        for (let i=0; i<position.count; i++) {
          p.fromBufferAttribute(position, i).project(view)
          left = Math.min(left, p.x)
          right = Math.max(right, p.x)
          bottom = Math.min(bottom, p.y)
          top = Math.max(top, p.y)
        }
        assert.ok(Math.abs(left + right) < 1e-6 && Math.abs(bottom + top) < 1e-6)
        assert.ok(Math.abs(Math.max(right, top) - 0.88) < 1e-6)
      }
    }
  }
})

for (const directions of [4, 8, 16]) test(`${directions} sprite views share the pivot, scale, elevation and silhouette margin`, () => {
  const point = new Vector3()
  for (const type of Object.keys(presets)) {
    for (const base of [false, true]) {
      const { geometry } = generate({type, base, detail: 2, height: base ? 20 : 0.5,
        width: base ? 160 : 55, scatter: 100, seed: 42})
      const { position } = geometry.attributes
      const target = new Vector3(0, geometry.boundingBox.max.y * 0.4, 0)
      for (const direction of [[0,0,1], [0.59,0.49,1], [-1,30,0.1], [0,1,0]]) {
        const camera = new OrthographicCamera(-4,4,2,-2,0.01,500)
        camera.position.copy(target).addScaledVector(new Vector3(...direction).normalize(), geometry.boundingSphere.radius * 4)
        camera.lookAt(target)
        camera.zoom = 6
        camera.updateProjectionMatrix()
        const original = camera.clone()
        const shots = spriteCameras(geometry, camera, directions)
        assert.equal(shots.length, directions)
        assert.deepEqual(camera.position, original.position)
        assert.ok(camera.quaternion.equals(original.quaternion))
        assert.deepEqual(camera.projectionMatrix, original.projectionMatrix)
        assert.equal(camera.zoom, 6)
        const pivot = new Vector3().project(shots[0])
        let furthest = 0
        for (const [i, shot] of shots.entries()) {
          const angle = i * 2 * Math.PI / directions
          const c = Math.cos(angle), s = Math.sin(angle)
          const rotate = ({x, y, z}) => new Vector3(x * c + z * s, y, z * c - x * s)
          const forward = original.getWorldDirection(new Vector3())
          assert.ok(shot.position.distanceTo(rotate(original.position)) < 1e-8)
          assert.ok(shot.getWorldDirection(point).distanceTo(rotate(forward)) < 1e-8)
          assert.ok(new Vector3().project(shot).distanceTo(pivot) < 1e-8)
          assert.deepEqual(shot.projectionMatrix, shots[0].projectionMatrix)
          assert.equal(shot.zoom, 1)
          for (let j = 0; j < position.count; j++) {
            point.fromBufferAttribute(position, j).project(shot)
            assert.ok(Math.abs(point.z) < 1)
            furthest = Math.max(furthest, Math.abs(point.x), Math.abs(point.y))
          }
        }
        assert.ok(Math.abs(furthest - 0.88) < 1e-6, type + ' common frame')
      }
    }
  }
})
