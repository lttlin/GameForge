import { mix, tau, tint } from '../mesh.js'

export function spruce(b, x, z, h, width, tiers, palette) {
  const [light, dark, bark] = palette
  const {rand, config: {detail}} = b
  const n = 6 + detail * 2
  b.profile([x, 0, z], [[0, h * 0.049], [h * 0.59, h * 0.021]], n, bark)
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1)
    const r = width * (1 - 0.5 * t) * rand(0.94, 1.06)
    const y = h * (0.17 + t * 0.55)
    const length = Math.min(h - y, h * (0.21 + 0.48 / tiers))
    const base = mix(dark, light, 0.34 + t * 0.66)
    const phase = rand(0, tau)
    const rings = [[0, r * 0.76], [length * 0.095, r], [length, r * 0.027]]
    if (detail === 2) rings.splice(2, 0, [length * 0.45, r * 0.53])
    b.profile([x, y, z], rings, n,
      k => tint(base, (k === 0 ? 0.59 : 1) * rand(0.79, 1.17)), 0.11, phase)
  }
}

export function pine(b) {
  const {shape, colors} = b.config
  spruce(b, 0, 0, 4.9, 1.26, shape, colors)
  if (b.config.base) {
    for (let i = 0; i < 5; i++) {
      const a = b.rand(0, tau)
      b.blob([Math.sin(a) * 0.8, 0.12, Math.cos(a) * 0.8], [0.34, 0.27, 0.3], colors[3])
    }
  }
}

export function maple(b) {
  const {rand, config: {shape, colors: [leaf, shade, wood, sun], detail}} = b
  const lean = rand(-0.23, 0.23)
  b.profile([0, 0, 0], [[0, 0.38], [0.38, 0.26], [1.53, 0.2, 0.2, lean], [3.4, 0.08]], 6 + detail * 2,
    () => tint(wood, rand(0.8, 1.15)), 0.09)
  for (let i = 0; i < shape; i++) {
    const a = tau * i / shape + rand(-0.23, 0.23)
    const x = Math.sin(a) * rand(1.01, 1.42)
    const z = Math.cos(a) * rand(1.04, 1.35)
    const y = rand(2.38, 3.28)
    const joint = [x * 0.76, y - 0.78, z * 0.76]
    b.beam([lean, 1.36, 0], joint, 0.18, wood)
    b.beam(joint, [x, y, z], 0.14, wood)
    const c = i % 3 === 0 ? shade : leaf
    b.blob([x, y, z], [0.98, 0.87, 0.99], c, detail)
    if (detail) b.blob([x * 1.22, y + 0.37, z], [0.58, 0.61, 0.58], mix(c, sun, 0.35))
  }
  b.blob([0, 3.24, 0], [1.48, 1.13, 1.43], leaf, detail)
  b.blob([lean * 2, 3.93, 0], [0.89, 0.76, 0.88], mix(leaf, sun, 0.65), detail)
}

export function rock(b) {
  const {rand, config: {shape, colors: [stone, shade, moss, grass], detail}} = b
  for (let i = 0; i < shape; i++) {
    const a = tau * i / (shape - 1 || 1)
    const r = i ? rand(0.42, 0.82) : 1.31
    const h = r * rand(1.05, 1.64)
    const x = i ? Math.sin(a) * 1.32 : 0, z = i ? Math.cos(a) * 1.08 : 0
    const dx = rand(-0.23, 0.23) * r
    b.profile([x, 0, z], [
      [0, r * 0.96, r * 0.78], [h * 0.55, r, r * 0.83, dx],
      [h * 0.91, r * 0.72, r * 0.6, dx], [h, r * 0.48, r * 0.46, dx],
    ], 5 + detail * 3, k => tint([shade, stone, moss][k], rand(0.72, 1.22)), 0.19, a)
    if (detail) b.blob([x + dx, h * 0.98, z], [0.46 * r, 0.125 * r, 0.44 * r], grass, detail - 1)
  }
}

export function crystal(b) {
  const {rand, config: {shape, colors: [gem, dark, tip, stone], detail}} = b
  b.profile([0, 0, 0], [[0, 1.29], [0.22, 1.4], [0.64, 0.76]], 7 + detail * 4,
    () => tint(stone, rand(0.7, 1.19)), 0.16)
  for (let i = 0; i < shape; i++) {
    const a = tau * i / (shape - 1) + rand(-0.15, 0.15)
    const dx = Math.sin(a), dz = Math.cos(a)
    const r = i ? rand(0.25, 0.44) : 0.62
    const h = i ? rand(1.08, 2.16) : 2.93
    const tilt = i ? rand(0.53, 0.92) : 0.15
    const off = i ? 0.64 : 0
    const ring = (t, w) => [t * h, r * w, r * w, dx * t * tilt, dz * t * tilt]
    b.profile([dx * off, 0.19, dz * off],
      [ring(0, 0.84), ring(0.29, 1), ring(0.78, 0.91), ring(1, 0.021)],
      4 + detail * 2, (k, j, f) => tint([dark, gem, tip][k], (j % 2 ? 0.64 : 1) * (f ? 1.16 : 0.88)), 0, a)
  }
}

// The upper surface lies on y=0. All scenery can be omitted as a unit.
export function terrain(b, radius, isHouse) {
  const {rand, config: {detail, scatter}} = b
  b.profile([0, 0, 0], [
    [-0.64, radius * 0.85], [-0.5, radius * 0.98], [-0.14, radius], [-0.12, radius * 1.012], [0, radius * 0.97],
  ], 12 + detail * 5, k => tint(['#59413a','#815742','#547237','#96ba4c'][k], rand(0.82, 1.12)), 0.047, 0.16)
  for (let i = 0; i < Math.round(scatter * (0.32 + detail * 0.33)); i++) {
    const a = rand(0, tau)
    const r = radius * rand(0.69, 0.9)
    const x = Math.sin(a) * r, z = Math.cos(a) * r
    if (z > 0 && Math.abs(x + (isHouse ? 0.29 : 0)) < 0.83) continue
    const size = rand(0.09, 0.24)
    if (i % 4 === 0) {
      b.blob([x, size * 0.25, z], [size * 1.35, size, size], i % 8 ? '#85808a' : '#b3ada2')
    } else if (i % 5 === 0) {
      b.blob([x, size * 0.44, z], [size * 1.86, size * 1.3, size * 1.7], '#639134')
    } else {
      for (let j = -1; j <= 1; j++) {
        const height = size * rand(0.71, 1.52)
        b.profile([x + j * 0.035, 0, z], [[0, 0.041], [height, 0.007, 0.007, j * 0.093]], 3,
          j ? '#588934' : '#b2cd46')
      }
      if (i % 3 === 0) b.blob([x, size, z], [0.066, 0.055, 0.065], i % 2 ? '#fff2bb' : '#ffb611')
    }
  }
}
