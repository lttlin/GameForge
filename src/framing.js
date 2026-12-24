import { Vector3 } from 'three'

// Project the actual vertices onto the user's viewing plane. Framing the
// silhouette instead of the bounding box leaves the same margin at any angle.
export function iconCamera(geometry, camera) {
  const shot = camera.clone()
  shot.updateMatrixWorld(true)
  const p = new Vector3()
  const { position } = geometry.attributes
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).applyMatrix4(shot.matrixWorldInverse)
    left = Math.min(left, p.x)
    right = Math.max(right, p.x)
    bottom = Math.min(bottom, p.y)
    top = Math.max(top, p.y)
  }
  const x = (left + right) / 2, y = (bottom + top) / 2
  const half = Math.max(right - left, top - bottom) / (2 * 0.88)
  if (!Number.isFinite(half) || half <= 0) throw Error('Cannot frame model')
  shot.zoom = 1
  shot.left = x - half
  shot.right = x + half
  shot.top = y + half
  shot.bottom = y - half
  shot.updateProjectionMatrix()
  return shot
}
