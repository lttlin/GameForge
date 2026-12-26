export const directionCounts = [4, 8, 16]
export const frameSizes = [64, 128, 256, 512]

export function angleStep(directions) {
  if (!directionCounts.includes(directions)) throw RangeError('Invalid direction count')
  return 360 / directions
}

// All coordinates in the manifest and preview refer to the top-left PNG pixel.
// The renderer flips the Y coordinate only when setting the WebGL viewport.
export function sheetLayout(directions = 8, frameSize = 256) {
  const step = angleStep(directions)
  if (!frameSizes.includes(frameSize)) throw RangeError('Invalid frame size')
  const columns = directions === 4 ? 2 : 4
  const rows = directions / columns
  const frames = Array.from({length: directions}, (_, index) => ({
    index, angle: index * step,
    x: index % columns * frameSize,
    y: Math.floor(index / columns) * frameSize,
    w: frameSize, h: frameSize,
  }))
  return {directions, frameSize, columns, rows, width: columns * frameSize, height: rows * frameSize, frames}
}

export function frameViewport(height, {x, y, w, h}) {
  return [x, height - y - h, w, h]
}

export function sheetManifest({type, seed}, layout) {
  const {directions, frameSize} = layout
  const suffix = directions === 8 && frameSize === 256 ? '' : `-${directions}x${frameSize}`
  const image = `gameforge-${type}-${seed}-sprites${suffix}.png`
  return {version: 1, image, origin: 'top-left', axis: '+Y', ...layout}
}

// A new request invalidates both downloads immediately. Encoding and decoding
// may finish out of order, even after the dialog or the asset has gone away.
export function createSheetPreview(render, decode) {
  let revision = 0, url = null
  function clear() {
    revision++
    if (url) URL.revokeObjectURL(url)
    url = null
  }
  async function update(layout) {
    clear()
    const id = revision
    try {
      const png = await render(layout)
      if (id !== revision) return
      if (!png?.size || png.type !== 'image/png') throw Error('PNG encoding failed')
      url = URL.createObjectURL(png)
      const image = await decode(url)
      if (id !== revision) return
      if (image.naturalWidth !== layout.width || image.naturalHeight !== layout.height) {
        throw Error('Incorrect PNG dimensions')
      }
      return {png, url, layout}
    } catch (error) {
      if (id !== revision) return
      clear()
      throw error
    }
  }
  return {update, clear}
}
