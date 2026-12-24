import { mix, tau, tint } from '../mesh.js'
import { spruce } from './nature.js'

const glass = '#ffbd45'
const stone = '#90847b'

function cabinRoof(b, pitch, roof, wall, wood) {
  const {detail} = b.config
  const angle = pitch * Math.PI / 180
  const slope = Math.tan(angle)
  const peak = 2.18 + 1.43 * slope
  const length = 1.87 / Math.cos(angle)
  const rows = [1, 6, 10][detail]
  const cols = [1, 8, 13][detail]
  const trim = tint(wood, 0.68)
  for (const s of [-1, 1]) {
    const z = s * 1.29
    b.triangle([-1.43 * s, 2.18, z], [1.43 * s, 2.18, z], [0, peak, z], wall)
    b.box([0, 2.17, z], [2.94, 0.15, 0.17], wood)
    for (const x of [-1, 0, 1]) {
      const h = (1.43 - Math.abs(x * 0.82)) * slope
      b.box([x * 0.82, 2.17 + h / 2, z], [0.11, h, 0.13], wood)
    }
    // Local coordinates measured down the pitched roof and along its normal.
    const tile = (u, v, depth, dimensions, color) => {
      const x = s * (u * Math.cos(angle) + v * Math.sin(angle))
      const y = peak - u * Math.sin(angle) + v * Math.cos(angle)
      b.box([x, y, depth], dimensions, color, [0, 0, -s * angle])
    }
    tile(length / 2, 0, 0, [length + 0.05, 0.18, 3.27], trim)
    for (let j = 0; j < rows; j++) {
      const step = 3.22 / cols
      const stagger = j % 2 ? 0.5 : 0
      for (let i = 0; i < cols + stagger; i++) {
        const lo = Math.max(0, i - stagger), hi = Math.min(cols, i + 1 - stagger)
        const depth = -1.61 + (hi + lo) * step / 2
        const u = (j + 0.5) * length / rows
        tile(u, 0.112 + b.rand(0, 0.026), depth,
          [length / rows - 0.009, 0.101, (hi - lo) * step - 0.009], tint(roof, b.rand(0.74, 1.22)))
      }
    }
    for (const end of [-1, 1]) {
      tile(length / 2, 0.05, end * 1.63, [length + 0.21, 0.23, 0.14], wood)
    }
    tile(length - 0.03, -0.041, 0, [0.17, 0.18, 3.44], trim)
  }
  b.box([0, peak + 0.117, 0], [0.27, 0.19, 3.53], tint(roof, 0.76))

  const top = peak + 0.48
  b.box([0.89, top - 1.03, -0.79], [0.46, 2.06, 0.51], '#aa8e78')
  b.box([0.89, top, -0.79], [0.63, 0.18, 0.66], '#6d5249')
  b.box([0.89, top + 0.11, -0.79], [0.4, 0.06, 0.45], '#483638')
  if (detail) {
    for (let i = 0; i < 6; i++) {
      b.box([0.89 + (i % 2 ? -0.12 : 0.12), top - 0.24 - i * 0.17, -0.529],
        [0.19, 0.105, 0.027], '#805c4b')
    }
  }
  const attic = Math.min(0.65, slope * 0.73)
  const y = 2.17 + (peak - 2.17) * 0.42
  b.box([0, y, 1.38], [attic, attic, 0.13], trim)
  b.box([0, y, 1.45], [attic * 0.72, attic * 0.72, 0.04], glass)
  b.box([0, y, 1.48], [attic * 0.09, attic, 0.04], wood)
  b.box([0, y, 1.48], [attic, attic * 0.09, 0.04], wood)
}

function windowFrame(b, x, z, width, wood, side = false) {
  const box = (u, y, d, w, h, t, color) => side
    ? b.box([x + d, y, z + u], [t, h, w], color)
    : b.box([x + u, y, z + d], [w, h, t], color)
  box(0, 1.22, 0, width, 0.94, 0.14, tint(wood, 0.54))
  box(0, 1.22, 0.08, width - 0.16, 0.75, 0.05, glass)
  box(0, 1.22, 0.121, 0.053, 0.82, 0.055, wood)
  box(0, 1.22, 0.121, width, 0.058, 0.055, wood)
  box(0, 0.75, 0.08, width + 0.19, 0.1, 0.26, wood)
  if (side && b.config.detail) {
    for (const s of [-1, 1]) {
      box(s * (width / 2 + 0.14), 1.23, 0.052, 0.24, 0.91, 0.09, '#537b67')
      for (const y of [0.91, 1.53]) box(s * (width / 2 + 0.14), y, 0.105, 0.24, 0.058, 0.035, wood)
    }
  }
}

export function cottage(b) {
  const {colors: [roof, wall, wood, needles], shape, detail, base} = b.config
  const dark = tint(wood, 0.49)
  b.box([0, 0.2, 0], [3.03, 0.4, 2.78], '#635458')
  if (detail) {
    for (const s of [-1, 1]) {
      for (let i = -2; i <= 2; i++) {
        b.box([i * 0.612, 0.21, s * 1.39], [0.59, 0.37, 0.14], tint(stone, b.rand(0.74, 1.26)))
        b.box([s * 1.5, 0.21, i * 0.54], [0.13, 0.37, 0.52], tint(stone, b.rand(0.8, 1.3)))
      }
    }
  }
  b.box([0, 1.28, 0], [2.86, 1.8, 2.58], wall)
  b.box([0, 0.44, 0], [3.02, 0.14, 2.77], wood)
  for (const x of [-1.42, 1.42]) {
    for (const z of [-1.28, 1.28]) b.box([x, 1.29, z], [0.19, 1.81, 0.19], wood)
    b.box([x, 2.105, 0], [0.2, 0.17, 2.95], wood)
  }
  cabinRoof(b, shape, roof, wall, wood)
  windowFrame(b, 0.78, 1.31, 0.71, wood)
  windowFrame(b, 1.44, 0, 1.02, wood, true)
  b.box([-0.39, 1.035, 1.38], [1.055, 1.73, 0.18], dark)
  for (let i = 0; i < 5; i++) {
    b.box([-0.71 + i * 0.16, 0.99, 1.49], [0.151, 1.52, 0.085], tint('#ab6135', b.rand(0.8, 1.2)))
  }
  for (const y of [0.52, 1.49]) b.box([-0.39, y, 1.55], [0.82, 0.092, 0.061], wood)
  b.blob([-0.13, 0.98, 1.61], [0.069, 0.069, 0.069], '#f3b34b')
  b.box([-0.39, 1.91, 1.49], [1.31, 0.15, 0.47], wood)
  b.box([-0.39, 0.065, 1.79], [1.39, 0.13, 0.55], stone)
  b.box([-0.39, 0.19, 1.66], [1.19, 0.143, 0.35], '#c0ab93')
  if (detail) {
    b.box([-1.1, 1.44, 1.52], [0.15, 0.24, 0.17], '#ffcb58')
    for (const y of [1.29, 1.59]) b.box([-1.1, y, 1.52], [0.21, 0.064, 0.23], dark)
    b.beam([-1.1, 1.62, 1.52], [-1.1, 1.73, 1.28], 0.055, dark)
  }
  if (!base) return
  const trees = [needles, mix(needles, '#122f2b', 0.83), wood]
  spruce(b, -2.19, -0.51, b.rand(3.51, 4.3), 0.94, 4, trees)
  spruce(b, -2.24, 0.87, 2.21, 0.63, 3, trees)
  spruce(b, 1.59, -1.99, 2.88, 0.78, 4, trees)
  for (let i = 0; i < 3; i++) {
    b.profile([-0.38 + 0.085 * i, 0, 2.23 + 0.35 * i], [[0, 0.44, 0.16], [0.055, 0.41, 0.14]], 7,
      tint('#d3bfa4', b.rand(0.83, 1.11)), 0.16)
  }
  for (let i = 0; i < 4; i++) {
    b.box([2.49, 0.34, -1.18 + i * 0.78], [0.16, 0.68, 0.155], '#a06743')
  }
  for (const y of [0.23, 0.51]) b.box([2.415, y, 0], [0.115, 0.115, 2.53], wood)
  for (const [x, z, size] of [[-1.77, 1.55, 0.59], [1.24, 1.7, 0.46], [1.78, 1.46, 0.39], [2.21, -1.47, 0.53]]) {
    b.blob([x, size * 0.42, z], [size, size * 0.81, size], '#78a43a', detail === 2 ? 1 : 0)
  }
}

export function tower(b) {
  const {colors: [roof, wall, trim, flag], shape, detail} = b.config
  const h = shape * 1.38 + 0.7
  const sides = 8 + detail * 2
  const level = (y, radius, height, color) => b.profile([0, y, 0], [[0, radius], [height, radius]], sides, color)
  level(0, 1.32, h, wall)
  level(0, 1.49, 0.36, trim)
  for (let i = 0; i < shape; i++) {
    const y = 0.48 + i * 1.38
    level(y, 1.38, 0.13, trim)
    for (let j = 0; j < 4; j++) {
      const a = j * tau / 4
      const door = i === 0 && j === 0
      const panel = (r, w, height, color) => b.box([Math.sin(a) * r, door ? 0.72 : y + 0.8, Math.cos(a) * r],
        [w, height, 0.17], color, [0, a, 0])
      panel(door ? 1.44 : 1.31, door ? 0.9 : 0.39, door ? 1.44 : 0.82, '#534248')
      panel(door ? 1.47 : 1.34, door ? 0.66 : 0.19, door ? 1.27 : 0.61, door ? '#985336' : glass)
    }
    if (detail) {
      for (let k = 0; k < 6 * detail; k++) {
        const a = (Math.floor(b.rand(0, sides)) + 0.5) * tau / sides
        const r = 1.32 * Math.cos(Math.PI / sides)
        b.box([r * Math.sin(a), y + b.rand(0.26, 1.23), r * Math.cos(a)], [0.3, 0.14, 0.026],
          tint(wall, b.rand(0.62, 0.92)), [0, a, 0])
      }
    }
  }
  level(h - 0.2, 1.55, 0.32, trim)
  level(h + 0.08, 1.47, 0.51, wall)
  for (let i = 0; i < sides; i++) {
    const a = i * tau / sides
    b.box([Math.sin(a) * 1.37, h + 0.67, Math.cos(a) * 1.37], [0.48, 0.52, 0.36], trim, [0, a, 0])
  }
  for (let i = 0; i < 3; i++) {
    b.profile([0, h + 0.61 + i * 0.71, 0], [[0, 1.46 - i * 0.42], [0.79, 0.93 - i * 0.445]], sides,
      () => tint(roof, b.rand(0.72, 1.23)))
  }
  level(h + 2.63, 0.046, 1.24, '#64402d')
  b.box([0.48, h + 3.53, 0], [0.98, 0.5, 0.075], flag)
  b.blob([0, h + 3.9, 0], [0.115, 0.115, 0.115], '#ffc150')
}
