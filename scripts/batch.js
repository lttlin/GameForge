import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { generate } from '../src/generate.js'
import { encodeGLB } from '../src/glb.js'
import { recipe } from '../src/recipes.js'

const [, , input = 'examples/woodland.json', dir = 'output/models'] = process.argv
let failure = 'Cannot read the input file.'
try {
  const bytes = await readFile(input)
  failure = 'Expected a UTF-8 JSON recipe or an array of recipes.'
  const source = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes))
  const items = Array.isArray(source) ? source : [source]
  if (!items.length) throw Error()
  const configs = items.map((item, index) => {
    failure = 'Invalid recipe #' + (index + 1) + '. Check the preset, field names and ranges.'
    return recipe(item.type, item)
  })
  failure = 'Cannot create the output directory.'
  await mkdir(dir, {recursive: true})
  for (const [i, config] of configs.entries()) {
    failure = 'Could not generate or write model #' + (i + 1) + '.'
    const asset = generate(config)
    const name = [String(i + 1).padStart(3, '0'), config.type, config.seed].join('-') + '.glb'
    await writeFile(join(dir, name), encodeGLB(asset), {flag: 'wx'})
    console.log(name, asset.stats.triangles, 'tris')
    asset.geometry.dispose()
  }
} catch (error) {
  // Parser and filesystem errors may contain the user's JSON or local paths.
  console.error(error.code === 'EEXIST' ? 'File exists. Choose another output directory.' : failure)
  process.exitCode = 1
}
