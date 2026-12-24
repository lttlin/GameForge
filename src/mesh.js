import {
  BoxGeometry, BufferGeometry, Color, Euler, Float32BufferAttribute,
  IcosahedronGeometry, Quaternion, Vector3,
} from 'three'

export const tau = Math.PI * 2
export const mix = (a, b, t) => new Color(a).lerp(new Color(b), t)
export const tint = (color, factor) => new Color(color).multiplyScalar(factor)
const up = new Vector3(0, 1, 0)
const unitBox = new BoxGeometry().toNonIndexed().getAttribute('position')
const spheres = [0, 1, 2].map(level => new IcosahedronGeometry(1, level).getAttribute('position'))

// Mulberry32 with a locally held 32-bit state. Each generation starts a new stream.
export function randomStream(seed) {
  let state = seed
  return (min = 0, max = 1) => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ state >>> 15, 1 | state)
    t ^= t + Math.imul(t ^ t >>> 7, 61 | t)
    return min + (max - min) * ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

// Flatten the construction into one draw call. Duplicated vertices preserve hard
// normals and allow separate face colors even in engines without flat shading.
export class Builder {
  constructor(config) {
    this.config = config
    this.rand = randomStream(config.seed)
    this.positions = []
    this.colors = []
  }

  triangle(a, b, c, color) {
    this.positions.push(...a, ...b, ...c)
    const {r, g, b: blue} = new Color(color)
    for (let i = 0; i < 3; i++) this.colors.push(Math.min(r, 1), Math.min(g, 1), Math.min(blue, 1))
  }

  solid(source, center, dimensions, color, rotation, variation = 0) {
    const pos = new Vector3(...center)
    const scale = new Vector3(...dimensions)
    const q = rotation instanceof Quaternion ? rotation :
      new Quaternion().setFromEuler(new Euler(...rotation))
    const point = i => new Vector3().fromBufferAttribute(source, i)
      .multiply(scale).applyQuaternion(q).add(pos).toArray()
    for (let i = 0; i < source.count; i += 3) {
      const shade = variation ? tint(color, this.rand(1 - variation, 1 + variation)) : color
      this.triangle(point(i), point(i + 1), point(i + 2), shade)
    }
  }

  box(center, dimensions, color, rotation = []) {
    this.solid(unitBox, center, dimensions, color, rotation)
  }

  beam(a, b, thickness, color, depth = thickness) {
    const start = new Vector3(...a)
    const end = new Vector3(...b)
    const dir = end.clone().sub(start)
    const size = [thickness, dir.length(), depth]
    this.box(start.lerp(end, 0.5).toArray(), size, color, new Quaternion().setFromUnitVectors(up, dir.normalize()))
  }

  blob(center, radii, color, detail = 0) {
    this.solid(spheres[detail], center, radii, color, [0, this.rand(0, tau), 0], 0.18)
  }

  // A profile is a stack of horizontal rings [height, x radius, z radius, dx, dz].
  // Color callbacks receive the belt index, side index, and triangle in the quad.
  profile([x, y, z], rings, sides, color, jitter = 0, offset = 0) {
    const radii = Array.from({length: sides}, () => jitter ? this.rand(1 - jitter, 1 + jitter) : 1)
    const levels = rings.map(([h, rx, rz = rx, dx = 0, dz = 0]) => {
      const middle = [x + dx, y + h, z + dz]
      const points = radii.map((r, i) => {
        const a = offset + tau * i / sides
        return [middle[0] + Math.sin(a) * rx * r, middle[1], middle[2] + Math.cos(a) * rz * r]
      })
      return {middle, points}
    })
    const paint = typeof color === 'function' ? color : () => color
    const last = levels.length - 1
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      for (let k = 0; k < last; k++) {
        const a = levels[k].points
        const b = levels[k + 1].points
        this.triangle(a[i], a[j], b[i], paint(k, i, 0))
        this.triangle(b[i], a[j], b[j], paint(k, i, 1))
      }
      const low = levels[0], high = levels[last]
      this.triangle(low.middle, low.points[j], low.points[i], paint(0, i, 0))
      this.triangle(high.middle, high.points[i], high.points[j], paint(last - 1, i, 1))
    }
  }

  finish() {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    geometry.computeBoundingBox()
    const {min, max} = geometry.boundingBox
    // Bottom-centre pivot for placement. Height includes the optional terrain.
    const y = this.config.height / (max.y - min.y)
    const xz = y * this.config.width / 100
    geometry.translate(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2)
    geometry.scale(xz, y, xz)
    geometry.computeVertexNormals()
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    return geometry
  }
}
