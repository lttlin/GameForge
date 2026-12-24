import { Vector3 } from 'three'
import { Builder } from './mesh.js'
import { recipe } from './recipes.js'
import { terrain, rock, pine, maple, crystal } from './models/nature.js'
import { cottage, tower } from './models/buildings.js'

const generators = { cottage, pine, rock, tower, maple, crystal }
const radii = { cottage: 3.26, pine: 1.65, maple: 1.94, rock: 2.29, tower: 2.19, crystal: 1.91 }

export function generate(input) {
  const config = recipe(input.type, input)
  const b = new Builder(config)
  generators[config.type](b)
  if (config.base) terrain(b, radii[config.type], config.type === 'cottage')
  const geometry = b.finish()
  return { config, geometry, stats: inspect(geometry) }
}

// Validation is shared by generation, export and round-trip tests.
// Geometry is an unindexed triangle list in asset-local space.
export function inspect(geometry) {
  const {position, normal, color} = geometry.attributes
  const count = position?.count
  if (geometry.index || !count || count % 3 || [position, normal, color].some(a =>
    !a || a.count !== count || a.itemSize !== 3 || !a.array.every(Number.isFinite))) {
    throw Error('Expected finite triangle positions, normals and RGB colors')
  }
  if (!color.array.every(x => x >= 0 && x <= 1)) throw Error('Color outside [0,1]')
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3()
  for (let i = 0; i < count; i += 3) {
    a.fromBufferAttribute(position, i)
    b.fromBufferAttribute(position, i + 1).sub(a)
    c.fromBufferAttribute(position, i + 2).sub(a)
    b.cross(c)
    if (b.lengthSq() < 1e-22) throw Error('Degenerate triangle')
    b.normalize()
    for (let j = 0; j < 3; j++) {
      n.fromBufferAttribute(normal, i + j)
      if (n.distanceToSquared(b) > 1e-6) throw Error('Invalid face normal')
    }
  }
  geometry.computeBoundingBox()
  const box = geometry.boundingBox
  const size = box.getSize(a).toArray()
  if (Math.abs(box.min.y) > 1e-5 || size.some(v => v <= 0)) throw Error('Invalid ground contact or extent')
  return { vertices: count, triangles: count / 3, min: box.min.toArray(), max: box.max.toArray(), size }
}
