import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { generate } from '../src/generate.js'
import { encodeGLB } from '../src/glb.js'
import { recipe } from '../src/recipes.js'

const [, , input = 'examples/woodland.json', dir = 'output/models'] = process.argv
try {
  const source = JSON.parse(await readFile(input, 'utf8'))
  const items = Array.isArray(source) ? source : [source]
  if (!items.length) throw Error('No recipes to generate')
  const configs = items.map(item => recipe(item.type, item))
  await mkdir(dir, {recursive: true})
  for (const [i, config] of configs.entries()) {
    const asset = generate(config)
    const name = [String(i + 1).padStart(3, '0'), config.type, config.seed].join('-') + '.glb'
    await writeFile(join(dir, name), encodeGLB(asset), {flag: 'wx'})
    console.log(name, asset.stats.triangles, 'tris')
    asset.geometry.dispose()
  }
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'File exists. Choose another output directory.' : error.message)
  process.exitCode = 1
}
