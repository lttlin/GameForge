import { Vector3 } from 'three'
import { angleStep } from './sheets.js'

// Measure the union of all projected silhouettes. Using one square for the
// entire sequence keeps the pivot and the pixels-per-metre ratio fixed.
function frame(geometry, shots) {
  const p = new Vector3()
  const { position } = geometry.attributes
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity
  for (const shot of shots) {
    shot.updateMatrixWorld(true)
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(shot.matrixWorldInverse)
      left = Math.min(left, p.x)
      right = Math.max(right, p.x)
      bottom = Math.min(bottom, p.y)
      top = Math.max(top, p.y)
    }
  }
  const x = (left + right) / 2, y = (bottom + top) / 2
  const half = Math.max(right - left, top - bottom) / (2 * 0.88)
  if (!Number.isFinite(half) || half <= 0) throw Error('Cannot frame model')
  for (const shot of shots) {
    shot.zoom = 1
    shot.left = x - half
    shot.right = x + half
    shot.top = y + half
    shot.bottom = y - half
    shot.updateProjectionMatrix()
  }
  return shots
}

export function iconCamera(geometry, camera) {
  return frame(geometry, [camera.clone()])[0]
}

export function spriteCameras(geometry, camera, directions = 8) {
  const step = angleStep(directions) * Math.PI / 180
  const axis = new Vector3(0, 1, 0)
  const shots = Array.from({length: directions}, (_, i) => {
    const shot = camera.clone()
    const angle = i * step
    // Rotate both position and orientation about the asset's Y axis. This
    // preserves the starting heading even when looking straight down.
    shot.position.applyAxisAngle(axis, angle)
    shot.rotateOnWorldAxis(axis, angle)
    return shot
  })
  return frame(geometry, shots)
}
