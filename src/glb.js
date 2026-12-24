import { inspect } from './generate.js'

// Single-mesh glTF 2.0, no external resources. The same encoder runs in Node and the browser.
export function encodeGLB({ config, geometry }) {
  const { min, max, vertices } = inspect(geometry)
  const arrays = ['position', 'normal', 'color'].map(key => geometry.attributes[key].array)
  const byteLength = arrays[0].byteLength
  const model = {
    asset: { version: '2.0', generator: 'GameForge 0.1' },
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: config.type, extras: { gameforge: config } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.92 } }],
    buffers: [{ byteLength: 3 * byteLength }],
    bufferViews: arrays.map((_, i) => ({ buffer: 0, byteOffset: byteLength * i, byteLength, target: 34962 })),
    accessors: arrays.map((_, i) => ({
      bufferView: i, componentType: 5126, count: vertices, type: 'VEC3',
      ...(i === 0 ? { min, max } : {}),
    })),
  }
  const json = new TextEncoder().encode(JSON.stringify(model))
  const paddedLength = Math.ceil(json.length / 4) * 4
  const binaryStart = 28 + paddedLength
  const bytes = new Uint8Array(binaryStart + 3 * byteLength)
  const view = new DataView(bytes.buffer)
  const write = (offset, value) => view.setUint32(offset, value, true)
  write(0, 0x46546c67) // glTF
  write(4, 2)
  write(8, bytes.length)
  write(12, paddedLength)
  write(16, 0x4e4f534a) // JSON
  bytes.fill(32, 20, 20 + paddedLength)
  bytes.set(json, 20)
  write(binaryStart - 8, 3 * byteLength)
  write(binaryStart - 4, 0x004e4942) // BIN
  arrays.forEach((arr, i) => {
    const start = binaryStart + byteLength * i
    for (let j = 0; j < arr.length; j++) view.setFloat32(start + j * 4, arr[j], true)
  })
  return bytes
}
