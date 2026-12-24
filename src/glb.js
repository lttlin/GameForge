import { inspect } from './generate.js'
import { recipe } from './recipes.js'

const generator = 'GameForge 0.1'
const maxJSON = 64 * 1024

// Read a recipe, never third-party meshes, textures, links or scripts.
// GLB input needs only the header, the bounded JSON chunk and the BIN header.
export async function readRecipe(file) {
  const head = new DataView(await file.slice(0, 20).arrayBuffer())
  const json = async blob => JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(await blob.arrayBuffer()))
  if (head.byteLength < 4 || head.getUint32(0, true) !== 0x46546c67) {
    if (file.size > maxJSON) throw Error('Recipe too large')
    const data = await json(file)
    return recipe(data.type, data)
  }
  if (head.byteLength < 20 || head.getUint32(4, true) !== 2 || head.getUint32(8, true) !== file.size ||
      head.getUint32(16, true) !== 0x4e4f534a) throw Error('Invalid GLB header')
  const length = head.getUint32(12, true)
  const bin = 20 + length
  if (!length || length > maxJSON || length % 4 || bin + 8 >= file.size) throw Error('Invalid JSON chunk')
  const data = await json(file.slice(20, bin))
  const binary = new DataView(await file.slice(bin, bin + 8).arrayBuffer())
  const bytes = binary.getUint32(0, true)
  if (binary.getUint32(4, true) !== 0x004e4942 || bytes % 4 || bin + 8 + bytes !== file.size ||
      data?.asset?.version !== '2.0' || data.asset.generator !== generator ||
      !Array.isArray(data.buffers) || data.buffers.length !== 1 ||
      data.buffers[0]?.byteLength !== bytes || 'uri' in data.buffers[0] ||
      !Array.isArray(data.nodes) || data.nodes.length !== 1) throw Error('Not a GameForge GLB')
  const config = data.nodes[0]?.extras?.gameforge
  const result = recipe(config?.type, config)
  if (Object.keys(config).length !== Object.keys(result).length) throw Error('Incomplete embedded recipe')
  return result
}

// Single-mesh glTF 2.0, no external resources. The same encoder runs in Node and the browser.
export function encodeGLB({ config, geometry }) {
  const { min, max, vertices } = inspect(geometry)
  const arrays = ['position', 'normal', 'color'].map(key => geometry.attributes[key].array)
  const byteLength = arrays[0].byteLength
  const model = {
    asset: { version: '2.0', generator },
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
