// Work only on GameForge's own decoded and size-checked, non-interlaced RGBA8
// sheet. Passing through a second canvas can round colors at translucent edges.
function chunk(type, data) {
  const bytes = new Uint8Array(data.length + 12)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, data.length)
  view.setUint32(4, type)
  bytes.set(data, 8)
  let crc = 0xffffffff
  for (let i = 4; i < bytes.length - 4; i++) {
    crc ^= bytes[i]
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  }
  view.setUint32(bytes.length - 4, ~crc)
  return bytes
}

function paeth(a, b, c) {
  const p = a + b - c
  const da = Math.abs(p - a), db = Math.abs(p - b), dc = Math.abs(p - c)
  return da <= db && da <= dc ? a : db <= dc ? b : c
}

// Undo the PNG row predictors in place. Only pixels above and to the left
// of the frame can affect it. Output rows use filter 0 and the original RGBA.
function crop(rows, stride, {x, y, w, h}) {
  const output = new Uint8Array((1 + w * 4) * h)
  for (let row = 0; row < y + h; row++) {
    const start = row * stride + 1
    const filter = rows[start - 1]
    if (filter > 4) throw Error('Invalid PNG row')
    if (filter) {
      for (let i = start; i < start + (x + w) * 4; i++) {
        const left = i >= start + 4 ? rows[i - 4] : 0
        const up = row ? rows[i - stride] : 0
        const diagonal = row && i >= start + 4 ? rows[i - stride - 4] : 0
        rows[i] += filter === 1 ? left : filter === 2 ? up :
          filter === 3 ? (left + up) >> 1 : paeth(left, up, diagonal)
      }
    }
    if (row >= y) {
      const from = start + x * 4
      output.set(rows.subarray(from, from + w * 4), (row - y) * (w * 4 + 1) + 1)
    }
  }
  return output
}

async function transform(parts, codec, signal) {
  const stream = new Blob(parts).stream().pipeThrough(codec, {signal})
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function framePng({png, layout}, index, signal) {
  const frame = layout.frames[index]
  if (!Number.isInteger(index) || !frame) throw RangeError('Invalid frame')
  const bytes = new Uint8Array(await png.arrayBuffer())
  signal?.throwIfAborted()
  const view = new DataView(bytes.buffer)
  const ihdr = 0x49484452, idat = 0x49444154
  if (view.getUint32(0) !== 0x89504e47 || view.getUint32(12) !== ihdr ||
      view.getUint32(16) !== layout.width || view.getUint32(20) !== layout.height ||
      bytes[24] !== 8 || bytes[25] !== 6 || bytes[28] !== 0) throw Error('Unexpected sheet PNG')

  // Canvas encoders may split the compressed stream across several IDATs.
  const parts = []
  let first
  for (let offset = 33; offset < bytes.length - 12;) {
    const length = view.getUint32(offset)
    if (view.getUint32(offset + 4) === idat) {
      first ??= offset
      parts.push(bytes.subarray(offset + 8, offset + 8 + length))
    }
    offset += length + 12
  }
  if (!parts.length) throw Error('Missing PNG data')
  const rows = await transform(parts, new DecompressionStream('deflate'), signal)
  signal?.throwIfAborted()
  const stride = 1 + 4 * layout.width
  if (rows.length !== stride * layout.height) throw Error('Incomplete PNG')
  const data = await transform([crop(rows, stride, frame)], new CompressionStream('deflate'), signal)
  signal?.throwIfAborted()
  view.setUint32(16, frame.w)
  view.setUint32(20, frame.h)
  // Keep the original signature, color profile and IEND.
  return new Blob([bytes.subarray(0, 8), chunk(ihdr, bytes.subarray(16, 29)),
    bytes.subarray(33, first), chunk(idat, data), bytes.subarray(-12)], {type: 'image/png'})
}
