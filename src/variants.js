import { limits } from './recipes.js'
import { generate } from './generate.js'

const batchSize = 6

// Continue after the last displayed seed, wrapping at the recipe limit.
// Compare the actual thumbnails too: shading changes can be invisible from
// some angles. Bound the work if a renderer keeps returning the same image.
export function variantBatch(config, after, render) {
  const [min, max] = limits.seed
  const batch = []
  let seed = after
  for (let attempt = 0; attempt < batchSize * 3 && batch.length < batchSize; attempt++) {
    seed = seed === max ? min : seed + 1
    if (seed === config.seed) continue
    const candidate = generate({...config, seed})
    try {
      const image = render(candidate)
      if (!image || image === 'data:,') throw Error('Preview unavailable')
      if (!batch.some(item => item.image === image)) {
        batch.push({seed, image})
      }
    } finally {
      candidate.geometry.dispose()
    }
  }
  if (batch.length < batchSize) throw Error('Insufficient distinct previews')
  return batch
}
