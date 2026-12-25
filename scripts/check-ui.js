// Isolated Chromium profiles, no running dev server or network required.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { chromium } from 'playwright'
import validator from 'gltf-validator'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { inspect } from '../src/generate.js'
import { messages, languages } from '../src/i18n.js'
import { presets, recipe } from '../src/recipes.js'
import { readRecipe } from '../src/glb.js'
import { savedLimit } from '../src/library.js'

const output = 'output/playwright/'
await mkdir(output, {recursive: true})
const url = new URL('../dist/GameForge.html', import.meta.url).href
const browser = await chromium.launch({channel: process.env.GAMEFORGE_BROWSER || 'chrome', headless: true})
const errors = []
async function open(locale, preferences, deviceScaleFactor = 1) {
  const context = await browser.newContext({ locale, offline: true, deviceScaleFactor, viewport: {width: 1440, height: 900} })
  if (preferences) {
    await context.addInitScript(tags => Object.defineProperty(navigator, 'languages', {get: () => tags}), preferences)
  }
  const page = await context.newPage()
  page.setDefaultTimeout(6000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push('Unexpected URL ' + r.url()) })
  await page.goto(url)
  await page.waitForSelector('#lang')
  assert.ok(await page.isHidden('#unavailable'), errors.join('\n'))
  return page
}

async function checkLanguage(page, lang, preference = lang) {
  assert.equal(await page.getAttribute('html','lang'), lang)
  assert.equal(await page.inputValue('#lang'), preference)
  assert.equal(await page.textContent('#export'), messages[lang].export)
}

async function checkLayout(page, name) {
  const overlaps = await page.evaluate(() => {
    const overflow = []
    if (document.documentElement.scrollWidth > innerWidth + 1) overflow.push('body')
    for (const el of document.querySelectorAll('header, aside, .presets button, #tools, .segments button, .palette label, footer')) {
      if (el.scrollWidth > el.clientWidth + 2) overflow.push(el.id || el.textContent.trim().slice(0,30))
    }
    const axis = document.querySelector('.axis').getBoundingClientRect()
    if (document.querySelector('.title').getBoundingClientRect().right > axis.left) overflow.push('axis')
    const prompt = document.querySelector('#prompt')
    if (prompt.scrollHeight > prompt.clientHeight + 1) overflow.push('example text')
    return overflow
  })
  await page.screenshot({path: output + name + '.png', fullPage: true, animations: 'disabled'})
  assert.deepEqual(overlaps, [], 'Layout overflow ' + name + ': ' + overlaps.join(', '))
}

async function download(page, selector, file, expectedName) {
  const [result] = await Promise.all([page.waitForEvent('download'), page.click(selector)])
  if (expectedName) assert.equal(result.suggestedFilename(), expectedName)
  if (selector === '#backup') assert.equal(result.suggestedFilename(), 'gameforge-saved.json')
  if (selector === '#png') assert.match(result.suggestedFilename(), /^gameforge-[a-z]+-\d+\.png$/)
  await result.saveAs(output + file)
  return readFile(output + file)
}

async function saveIcon(page, filename) {
  await page.click('#more')
  const png = await download(page, '#png', filename + '.png')
  assert.equal(png.toString('ascii',1,4), 'PNG')
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)], [1024,1024])
  const [bounds] = await measurePng(page, png, 1024)
  assert.ok(bounds.opaque > 10000, filename + ' must contain a solid model')
  assert.ok(Math.abs(Math.min(bounds.left,bounds.top) - 61) <= 4, JSON.stringify(bounds))
  assert.ok(Math.abs(Math.max(bounds.right,bounds.bottom) - 962) <= 4, JSON.stringify(bounds))
  return png
}

// Browser compositing can change a gradient by one color level between
// screenshots. Allow that rounding only in the preview, never in downloaded PNGs.
async function samePreview(page, first, second) {
  if (first.equals(second)) return true
  return page.evaluate(async files => {
    const [a, b] = await Promise.all(files.map(async data => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + data
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0)
      return ctx.getImageData(0, 0, canvas.width, canvas.height)
    }))
    return a.width === b.width && a.height === b.height && a.data.every((v, i) => Math.abs(v - b.data[i]) <= 1)
  }, [first.toString('base64'), second.toString('base64')])
}

async function measurePng(page, png, size) {
  return page.evaluate(async ({data, size}) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const temp = document.createElement('canvas')
    temp.width = image.width
    temp.height = image.height
    const context = temp.getContext('2d')
    context.drawImage(image, 0, 0)
    const frames = []
    for (let y = 0; y < image.height; y += size) {
      for (let x = 0; x < image.width; x += size) {
        frames.push(context.getImageData(x, y, size, size).data)
      }
    }
    return frames.map((pixels, index) => {
      let left = size, right = 0, top = size, bottom = 0, opaque = 0
      for (let i = 3; i < pixels.length; i += 4) {
        if (!pixels[i]) continue
        if (pixels[i] === 255) opaque++
        const x = (i >> 2) % size, y = Math.floor((i >> 2) / size)
        left = Math.min(left, x)
        top = Math.min(top, y)
        right = Math.max(right, x)
        bottom = Math.max(bottom, y)
      }
      // Compare actual RGBA pixels to every previous cell, including the
      // opposite direction. File-level differences alone are insufficient.
      let difference = size * size
      for (let prior = 0; prior < index; prior++) {
        let changed = 0
        const a = new Uint32Array(pixels.buffer), b = new Uint32Array(frames[prior].buffer)
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) changed++
        difference = Math.min(difference, changed)
      }
      return {left, top, right, bottom, opaque, difference}
    })
  }, {data: png.toString('base64'), size})
}

async function saveSheet(page, filename) {
  const type = await page.getAttribute('[data-type][aria-pressed=true]', 'data-type')
  const seed = await page.inputValue('#seed')
  const lang = await page.getAttribute('html', 'lang')
  await page.click('#more')
  const png = await download(page, '#sprites', filename + '-sprites.png', `gameforge-${type}-${seed}-sprites.png`)
  assert.equal(await page.textContent('#toast'), messages[lang].spritesDownload)
  assert.equal(png.toString('ascii', 1, 4), 'PNG')
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1024, 512])
  const frames = await measurePng(page, png, 256)
  assert.equal(frames.length, 8)
  let margin = 256
  for (const [i, f] of frames.entries()) {
    assert.ok(f.opaque > 1000, filename + ' empty frame ' + i)
    assert.ok(f.difference > 500, filename + ' repeated frame ' + i)
    margin = Math.min(margin, f.left, f.top, 255 - f.right, 255 - f.bottom)
  }
  assert.ok(margin >= 14 && margin <= 18, filename + ' margin ' + margin)
  return png
}

async function checkSheetFailure(page) {
  const state = () => page.evaluate(() => ({
    ui: ['#seed', '#prompt', '#undo', '#redo', '#save', '#grid', '#wire', '#bounds', '#spin'].map(selector => {
      const el = document.querySelector(selector)
      return [el.value, el.disabled, el.getAttribute('aria-pressed')]
    }),
    saved: localStorage.getItem('gameforge:saved:v1'),
    camera: document.querySelector('.axis').innerHTML,
    viewport: Array.from(document.querySelector('canvas').getContext('webgl2').getParameter(WebGL2RenderingContext.VIEWPORT)),
  }))
  const before = await state()
  for (const failure of ['render', 'encode', 'download']) {
    await page.evaluate(failure => {
      document.querySelector('#toast').textContent = ''
      const canvas = document.querySelector('canvas')
      if (failure === 'render') {
        const gl = canvas.getContext('webgl2')
        const viewport = gl.viewport
        let frame = 0
        gl.viewport = function (x, y, w, h) {
          if (w === 256 && h === 256 && ++frame === 4) {
            delete gl.viewport
            throw Error('Simulated mid-sheet failure')
          }
          return viewport.call(this, x, y, w, h)
        }
      } else if (failure === 'encode') {
        canvas.toBlob = callback => { delete canvas.toBlob; callback(null) }
      } else {
        const click = HTMLAnchorElement.prototype.click
        HTMLAnchorElement.prototype.click = function () {
          HTMLAnchorElement.prototype.click = click
          window.failedUrl = this.href
          throw Error('Simulated download failure')
        }
        const revoke = URL.revokeObjectURL
        URL.revokeObjectURL = url => {
          revoke(url)
          if (url === window.failedUrl) {
            delete window.failedUrl
            URL.revokeObjectURL = revoke
          }
        }
      }
    }, failure)
    await page.click('#more')
    await page.click('#sprites')
    await page.waitForFunction(msg => document.querySelector('#toast').textContent === msg, messages.en.pngError)
    assert.ok(await page.evaluate(() => !window.failedUrl))
    assert.deepEqual(await state(), before)
  }
}

// Complete the original encode only after switching models and exporting again.
async function checkDelayedSheet(page, expected) {
  const seed = await page.inputValue('#seed')
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas')
    canvas.toBlob = (callback, type) => {
      delete canvas.toBlob
      canvas.toBlob(blob => { window.finishSheet = () => callback(blob) }, type)
    }
  })
  await page.click('#more')
  await page.click('#sprites')
  await page.waitForFunction(() => !!window.finishSheet)
  await page.click('[data-type=tower]')
  assert.ok(!expected.equals(await saveSheet(page, 'next-model')))
  const [first] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => window.finishSheet())])
  assert.equal(first.suggestedFilename(), `gameforge-maple-${seed}-sprites.png`)
  await first.saveAs(output + 'delayed-sprites.png')
  assert.ok(expected.equals(await readFile(output + 'delayed-sprites.png')))
  assert.equal(await page.getAttribute('[data-type=tower]', 'aria-pressed'), 'true')
}

async function checkBatch(file, configs) {
  const dir = await mkdtemp(output + 'batch-')
  try {
    const result = spawnSync(process.execPath, ['scripts/batch.js', file, dir], {encoding: 'utf8'})
    assert.equal(result.status, 0, result.stderr)
    const models = (await readdir(dir)).sort()
    assert.equal(models.length, configs.length)
    for (const [i, model] of models.entries()) {
      const bytes = await readFile(dir + '/' + model)
      assert.deepEqual(await readRecipe(new Blob([bytes])), configs[i])
    }
  } finally {
    await rm(dir, {recursive: true, force: true})
  }
}

async function checkBackups() {
  const page = await open('en-US')
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('gameforge:saved:v1')))
  const choose = async (file, message) => {
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.click('#restore')])
    await picker.setFiles(file)
    await page.waitForFunction(text => document.querySelector('#backup-result').textContent === text, message)
  }
  const input = data => ({name: 'sample.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data))})
  const expected = [recipe('rock'), recipe('pine', {seed: 0})]
  await page.click('[data-type=pine]')
  await page.fill('#seed', '0')
  await page.press('#seed', 'Enter')
  await page.click('#save')
  await page.waitForSelector('#save[aria-pressed=true]')
  await page.click('[data-type=rock]')
  await page.click('#save')
  await page.waitForSelector('#save[aria-pressed=true]')
  await page.click('[data-type=maple]')
  await page.fill('#prompt', 'Unfinished draft')
  await page.click('#library')
  const file = 'gameforge-saved.json'
  const backup = await download(page, '#backup', file)
  assert.deepEqual(JSON.parse(backup), expected)
  await checkBatch(output + file, expected)

  // Restore into an empty library, then choose the very same file again.
  await page.click('[data-remove="0"]')
  await page.waitForSelector('[data-load="1"]', {state: 'detached'})
  await page.click('[data-remove="0"]')
  await page.waitForSelector('#backup:disabled')
  await choose(output + file, 'Added 2 · Duplicates skipped 0 · Total 2')
  await choose(output + file, 'Added 0 · Duplicates skipped 2 · Total 2')
  assert.deepEqual(await saved(), expected)
  assert.ok(backup.equals(await download(page, '#backup', 'round-trip.json')))

  // An invalid row or failed storage write must not commit even the valid prefix.
  const extra = {type:'tower', seed:123}
  await choose(input([extra, {type:'rock', seed:-1}]), messages.en.backupBadRow.replace('{index}', '2'))
  await choose(input(extra), messages.en.backupInvalid)
  await choose(input(Array(savedLimit + 1).fill(extra)), messages.en.backupTooMany.replace('{limit}', savedLimit))
  await page.evaluate(() => {
    window.originalSetItem = Storage.prototype.setItem
    Storage.prototype.setItem = () => { throw new DOMException('Synthetic failure', 'QuotaExceededError') }
  })
  await choose(input([extra]), messages.en.storageError)
  await page.evaluate(() => { Storage.prototype.setItem = window.originalSetItem })
  assert.deepEqual(await saved(), expected)
  assert.ok(backup.equals(await download(page, '#backup', 'after-failure.json')))
  await choose(input([extra, {type:'rock'}, extra]), 'Added 1 · Duplicates skipped 2 · Total 3')
  const restored = [...expected, recipe(extra.type, extra)]
  assert.deepEqual(await saved(), restored)
  await page.click('#close')
  assert.equal(await page.textContent('#name'), messages.en.maple)
  assert.equal(await page.inputValue('#prompt'), 'Unfinished draft')
  await page.click('#undo')
  assert.equal(await page.textContent('#name'), messages.en.rock)
  assert.equal(await page.getAttribute('#save','aria-pressed'), 'true')
  await page.reload()
  await page.click('#library')
  await page.click('[data-load="2"]')
  assert.equal(await page.inputValue('#seed'), '123')
  await page.context().close()
  console.log('Offline backup, batch CLI, duplicate and invalid files, failed writes and persistent merge OK')
}

// Pause a real input change at the first asynchronous file read. Wait for
// its handler to finish on release, including the early return on cancellation.
async function pauseRead(page, selector, data) {
  await page.evaluate(selector => {
    const input = document.querySelector(selector)
    const onChange = input.onchange
    input.onchange = event => {
      input.onchange = onChange
      window.readDone = onChange.call(input, event)
    }
    const read = Blob.prototype.arrayBuffer
    Blob.prototype.arrayBuffer = async function () {
      Blob.prototype.arrayBuffer = read
      await new Promise(resolve => { window.resumeRead = resolve })
      return read.call(this)
    }
  }, selector)
  await page.setInputFiles(selector, {name: 'delayed.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data))})
  await page.waitForFunction(() => !!window.resumeRead)
  return () => page.evaluate(async () => {
    window.resumeRead()
    delete window.resumeRead
    await window.readDone
  })
}

async function checkConcurrentEdits(withoutLocks) {
  const a = await open('en-US')
  if (withoutLocks) {
    await a.context().addInitScript(() => {
      Object.defineProperty(navigator, 'locks', {value: undefined, configurable: true})
    })
    await a.reload()
  }
  const b = await a.context().newPage()
  b.setDefaultTimeout(6000)
  await b.goto(url)
  const key = 'gameforge:saved:v1'
  const saved = () => a.evaluate(k => JSON.parse(localStorage.getItem(k) ?? '[]'), key)
  const rock = recipe('rock'), pine = recipe('pine')

  const finishModel = await pauseRead(a, '#file', pine)
  await a.click('[data-type=rock]')
  await finishModel()
  assert.equal(await a.textContent('#name'), messages.en.rock)
  await a.click('#library')
  const cancelled = await pauseRead(a, '#backup-file', [pine])
  await a.click('#close')
  await a.click('#library')
  await cancelled()
  assert.deepEqual(await saved(), [])

  // The second tab must be able to save while the first is still reading.
  const finishRestore = await pauseRead(a, '#backup-file', [pine, rock, {...rock, base: false}])
  await b.click('[data-type=rock]')
  await b.click('#save')
  await b.waitForSelector('#save[aria-pressed=true]')
  await finishRestore()
  const expected = [rock, pine, {...rock, base: false}]
  assert.deepEqual(await saved(), expected)
  assert.equal(await a.textContent('#backup-result'), 'Added 2 · Duplicates skipped 1 · Total 3')

  // A recipe removed during a read must no longer count as a duplicate.
  const restoreRemoved = await pauseRead(a, '#backup-file', [rock])
  await b.click('#save')
  await b.waitForSelector('#save[aria-pressed=false]')
  await restoreRemoved()
  assert.deepEqual(await saved(), [pine, {...rock, base:false}, rock])
  assert.equal(await a.textContent('#backup-result'), 'Added 1 · Duplicates skipped 0 · Total 3')
  await b.click('[data-type=tower]')
  await b.click('#save')
  await a.waitForSelector('[data-load="3"]')
  assert.deepEqual(JSON.parse(await download(a, '#backup', 'shared.json')), await saved())

  // Keep both writers queued against the same snapshot, without relying on
  // millisecond timing. Adding a new first row must not redirect a delete.
  if (!withoutLocks) await a.evaluate(k => new Promise(ready => {
    navigator.locks.request(k, () => new Promise(release => {
      window.releaseLock = release
      ready()
    }))
  }), key)
  await b.click('[data-type=maple]')
  // Start the delete on the original row even if the other tab finishes first.
  await Promise.all([b.click('#save'), a.click('[data-remove][aria-label*="Watchtower"]')])
  if (!withoutLocks) {
    assert.equal((await saved())[0].type, 'tower')
    await a.evaluate(() => window.releaseLock())
  }
  await b.waitForSelector('#save[aria-pressed=true]')
  await a.waitForFunction(() => {
    const text = document.querySelector('#saved-list').textContent
    return !text.includes('Watchtower') && text.includes('Autumn maple')
  })
  assert.deepEqual(await saved(), [recipe('maple'), pine, {...rock, base:false}, rock])
  await a.click('#close')
  await a.click('[data-type=cottage]')
  await b.click('[data-type=crystal]')
  await Promise.all([a.click('#save'), b.click('#save')])
  await Promise.all([a, b].map(page => page.waitForSelector('#save[aria-pressed=true]')))
  await a.waitForFunction(k => JSON.parse(localStorage.getItem(k)).length === 6, key)
  assert.deepEqual((await saved()).slice(0, 2).map(c => c.type).sort(), ['cottage', 'crystal'])

  if (withoutLocks) {
    const before = await saved()
    // Delayed delivery can outlast the retry window. Never write from a
    // snapshot we already know is stale, even if a timer is throttled.
    await a.click('[data-type=tower]')
    await a.evaluate(async key => {
      const now = Date.now, get = Storage.prototype.getItem
      const start = now()
      try {
        Date.now = () => start
        const save = document.querySelector('#save')
        await save.onclick()
        const seed = document.querySelector('#seed')
        seed.value = 123456789
        seed.dispatchEvent(new Event('change'))
        Storage.prototype.getItem = function (k) {
          if (k !== key) return get.call(this, k)
          Date.now = () => start + 500
          return '[]'
        }
        await save.onclick()
      } finally {
        Storage.prototype.getItem = get
        Date.now = now
      }
    }, key)
    assert.equal(await a.textContent('#toast'), messages.en.storageError)
    assert.deepEqual(await saved(), [recipe('tower'), ...before])
    await a.evaluate(() => { document.querySelector('#toast').textContent = '' })
    await a.evaluate(() => Object.defineProperty(window, 'indexedDB', {value: undefined}))
    await a.click('#save')
    await a.waitForFunction(text => document.querySelector('#toast').textContent === text, messages.en.storageError)
    assert.deepEqual(await saved(), [recipe('tower'), ...before])
  }
  await a.context().close()
  console.log('Delayed reads and concurrent edits OK', withoutLocks ? 'without Web Locks' : 'with Web Locks')
}

async function checkVariants() {
  const page = await open('en-US')
  const click = selector => page.click(selector)
  const key = name => page.keyboard.press(name)
  const seed = () => page.inputValue('#seed')
  const selected = () => page.getAttribute('[data-variant][aria-checked=true]', 'data-variant')
  const focus = () => page.evaluate(() => document.activeElement.id)
  const show = async (button = '#variants') => {
    await click(button)
    await page.waitForSelector('#variant-apply:enabled')
    const seeds = await page.evaluate(async () => {
      const cards = [...document.querySelectorAll('[data-variant]')]
      const images = cards.map(card => card.querySelector('img'))
      await Promise.all(images.map(img => img.decode()))
      if (new Set(images.map(img => img.src)).size !== 6) throw Error('Repeated thumbnail')
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 96
      const ctx = canvas.getContext('2d')
      for (const img of images) {
        ctx.clearRect(0, 0, 96, 96)
        ctx.drawImage(img, 0, 0, 96, 96)
        const pixels = ctx.getImageData(0, 0, 96, 96).data
        let opaque = 0
        for (let i = 3; i < pixels.length; i += 4) if (pixels[i] === 255) opaque++
        if (opaque < 100 || opaque > 8100) throw Error('Empty or cropped thumbnail')
      }
      return cards.map(card => Number(card.dataset.variant))
    })
    assert.equal(await selected(), String(seeds[0]))
    assert.ok(await page.evaluate(() => document.activeElement.matches('[data-variant][aria-checked=true]')))
    return seeds
  }
  const original = recipe('maple', {seed: 42, width: 145, height: 6, shape: 9, detail: 2,
    base: false, scatter: 23, colors: ['#3244aa','#ffe033','#224415','#3aa4e1']})
  await page.setInputFiles('#file', {name: 'tree.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(original))})
  await page.waitForFunction(() => document.querySelector('#seed').value === '42')
  await page.mouse.move(620, 390)
  await page.mouse.down()
  await page.mouse.move(750, 415, {steps: 5})
  await page.mouse.up()
  await page.mouse.wheel(0, -125)
  await click('#wire')
  await click('#bounds')
  const state = () => page.evaluate(() => [
    document.querySelector('.axis').innerHTML, localStorage.getItem('gameforge:saved:v1'),
    ...[...document.querySelectorAll('input, textarea, #tools button, #undo, #redo')].map(el =>
      [el.value, el.disabled, el.getAttribute('aria-pressed')]),
  ])
  const before = await state()
  const icon = await saveIcon(page, 'variant-before')
  const finish = await pauseRead(page, '#file', recipe('pine'))
  assert.deepEqual(await show(), [43,44,45,46,47,48])
  await finish()
  await key('ArrowDown')
  assert.equal(await selected(), '46')
  await key('ArrowRight')
  assert.equal(await selected(), '47')
  await key('Control+z')
  await key('Escape')
  await page.waitForSelector('dialog', {state: 'hidden'})
  assert.equal(await focus(), 'variants')
  assert.deepEqual(await state(), before)
  assert.ok(icon.equals(await saveIcon(page, 'variant-cancelled')))

  // Fail after two successful reads. No partial selection should be applicable.
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas')
    let reads = 0
    canvas.toDataURL = function () {
      if (++reads === 3) {
        delete this.toDataURL
        throw Error('Thumbnail read failed')
      }
      return HTMLCanvasElement.prototype.toDataURL.call(this)
    }
  })
  await click('#variants')
  await page.waitForFunction(text => document.querySelector('#variant-status').textContent === text, messages.en.variantError)
  assert.ok(await page.isDisabled('#variant-apply'))
  assert.equal(await focus(), 'variant-next')
  assert.deepEqual(await show('#variant-next'), [43,44,45,46,47,48])
  assert.deepEqual(await show('#variant-next'), [49,50,51,52,53,54])
  await key('End')
  await key('Enter')
  assert.equal(await seed(), '54')
  assert.equal(await focus(), 'variants')
  await key('Control+z')
  assert.equal(await seed(), '42')
  await key('Control+Shift+z')
  assert.equal(await seed(), '54')
  const chosen = {...original, seed: 54}
  await click('#save')
  await page.waitForSelector('#save[aria-pressed=true]')
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('gameforge:saved:v1'))), [chosen])
  await click('#more')
  assert.deepEqual(JSON.parse(await download(page, '#json', 'variant.json', 'gameforge-maple-54.json')), chosen)
  const glb = await download(page, '#export', 'variant.glb', 'gameforge-maple-54.glb')
  assert.deepEqual(await readRecipe(new Blob([glb])), chosen)
  const sheet = await saveSheet(page, 'variant')
  await click('#undo')
  await page.fill('#seed', '54')
  await page.press('#seed', 'Enter')
  assert.ok(sheet.equals(await saveSheet(page, 'manual-seed')))
  assert.ok(glb.equals(await download(page, '#export', 'manual-seed.glb')))

  // Simulate loss while the dialog is open where the test driver allows it.
  await show()
  const canRestore = await page.evaluate(() => {
    window.loss = document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context')
    window.loss?.loseContext()
    return Boolean(window.loss)
  })
  if (canRestore) {
    await page.waitForSelector('#variants:disabled')
    assert.ok(await page.isHidden('dialog'))
    assert.ok(await page.isVisible('#unavailable'))
    assert.ok(await page.isDisabled('#sprites'))
    assert.ok(await page.isEnabled('#export'))
    await page.evaluate(() => window.loss.restoreContext())
    await page.waitForSelector('#variants:enabled')
    assert.equal(await seed(), '54')
    assert.ok(sheet.equals(await saveSheet(page, 'variant-recovered')))
    await show()
    await click('[data-variant="56"]')
    await click('#variant-apply')
    assert.equal(await seed(), '56')
  }
  await page.context().close()
  console.log('Seed previews, cancellation, retry, keyboard, undo, bookmark and export parity OK')
}

async function run() {
  for (const [locale, expected, list] of [
    ['zh-TW', 'zh-Hant'], ['zh-CN', 'zh-Hans'], ['ja-JP', 'ja'], ['ko-KR', 'ko'],
    ['es-MX', 'es'], ['fr-FR', 'en'], ['en-GB', 'en'], ['de-DE','zh-Hant',['it-IT','zh-HK','es-ES']],
    ['de-DE','zh-Hans',['fr-FR','zh-Hans','zh-Hant']], ['de-DE','es',['de-DE','es-AR','ja-JP']],
  ]) {
    const p = await open(locale, list)
    await checkLanguage(p, expected, 'auto')
    assert.equal(await p.evaluate(() => localStorage.getItem('gameforge:language')), null)
    await p.context().close()
  }
  console.log('Browser language preferences and fallbacks OK')
  await checkVariants()
  await checkBackups()
  await checkConcurrentEdits(false)
  await checkConcurrentEdits(true)
  const page = await open('de-DE')
  const click = selector => page.click(selector)
  const value = selector => page.inputValue(selector)
  // Compare the canvas area clear of status messages, title and floating tools.
  const rect = await page.locator('canvas').boundingBox()
  const shot = () => page.screenshot({ animations: 'disabled', clip: {
    x: rect.x + 80, y: rect.y + 145, width: rect.width - 160, height: rect.height - 265,
  } })
  const name = () => page.textContent('#name')
  await checkLayout(page, 'desktop')
  for (const lang of Object.keys(languages)) {
    await page.selectOption('#lang', lang)
    await checkLanguage(page, lang)
    await page.reload()
    await checkLanguage(page, lang)
    for (const type of Object.keys(presets)) {
      await click('[data-type=' + type + ']')
      assert.equal(await value('#prompt'), messages[lang][type + 'Example'])
      await click('#generate')
      assert.equal(await name(), messages[lang][type])
      assert.ok(await page.isHidden('#error'))
    }
    const custom = {
      en: 'blue cottage 6 m detailed seed 42',
      'zh-Hans': '蓝色木屋 6 米 精细 种子 42',
      'zh-Hant': '藍色木屋 6 公尺 精細 種子 42',
      ja: '青い小屋 ６メートル 精密 シード４２',
      ko: '파란 오두막 6미터 정교하게 시드 42',
      es: 'cabaña azul de 6 metros detallada semilla 42',
    }
    await page.fill('#prompt', custom[lang])
    await click('#generate')
    assert.equal(await name(), messages[lang].cottage)
    assert.equal(await value('#height'), '6')
    assert.equal(await value('#seed'), '42')
    assert.equal(await value('#color0'), '#477bb1')
    await click('[data-type=cottage]')
    await page.reload()
    await page.setViewportSize({width: 375, height: 812})
    await checkLayout(page, 'mobile-' + lang)
    await click('#more')
    assert.equal(await page.textContent('#png'), messages[lang].png)
    assert.equal(await page.textContent('#sprites small'), messages[lang].spritesSize)
    assert.ok((await page.textContent('#sprites')).includes(messages[lang].sprites))
    assert.equal(await page.getAttribute('#sprites','title'), messages[lang].guideSprites)
    assert.equal(await page.textContent('#import'), messages[lang].import)
    assert.ok(await page.locator('#menu').evaluate(el => el.getBoundingClientRect().left >= 0 &&
      el.getBoundingClientRect().right <= innerWidth && el.scrollWidth <= el.clientWidth))
    await page.setViewportSize({width: 320, height: 640})
    assert.ok(await page.locator('#sprites').evaluate(el => el.scrollWidth <= el.clientWidth &&
      el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth))
    await page.keyboard.press('Escape')
    for (const [width,height] of [[320, 640], [820, 820], [1280, 720]]) {
      await page.setViewportSize({width, height})
      await checkLayout(page, width + '-' + lang)
    }
    await page.setViewportSize({width: 320, height: 640})
    assert.equal(await page.textContent('#variants'), messages[lang].variants)
    await click('#variants')
    await page.waitForSelector('#variant-apply:enabled')
    assert.equal(await page.textContent('#variant-apply'), messages[lang].applyVariant)
    assert.equal(await page.textContent('#variant-next'), messages[lang].nextVariants)
    assert.equal(await page.textContent('#variant-hint'), messages[lang].variantHint)
    for (const [width, height] of [[320, 640], [390, 844]]) {
      await page.setViewportSize({width, height})
      assert.ok(await page.locator('#dialog-body').evaluate(el => el.scrollWidth <= el.clientWidth &&
        [...el.querySelectorAll('button')].every(b => b.scrollWidth <= b.clientWidth && b.getBoundingClientRect().right <= innerWidth)))
    }
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Space')
    assert.equal(await page.getAttribute('[data-variant][aria-checked=true]', 'aria-label'),
      messages[lang].seed + ' ' + (presets.cottage.seed + 3))
    await click('#close')
    await page.setViewportSize({width: 320, height: 640})
    await click('#library')
    assert.equal(await page.textContent('#backup'), messages[lang].backup)
    assert.equal(await page.textContent('#restore'), messages[lang].restore)
    await page.setInputFiles('#backup-file', 'examples/woodland.json')
    await page.waitForSelector('[data-load="5"]')
    await page.waitForFunction(() => !document.querySelector('#restore').disabled &&
      document.querySelector('#backup-result').textContent.includes('6'))
    assert.ok(await page.locator('#dialog-body').evaluate(el =>
      el.scrollWidth <= el.clientWidth && !el.textContent.includes('{')))
    await page.screenshot({path: output + 'saved-' + lang + '.png', animations: 'disabled'})
    await click('#close')
    await page.setViewportSize({width: 1440, height: 900})
  }
  console.log('All six UI languages, 36 examples, manual preference reload and mobile layouts OK')
  await page.fill('#prompt', 'An unfinished model description')
  const seed = await value('#seed')
  await page.selectOption('#lang', 'auto')
  await checkLanguage(page, 'en', 'auto')
  assert.equal(await page.evaluate(() => localStorage.getItem('gameforge:language')), null)
  assert.equal(await value('#prompt'), 'An unfinished model description')
  assert.equal(await value('#seed'), seed)
  await page.selectOption('#lang','en')
  await page.reload()
  await checkLanguage(page, 'en')
  const before = await shot()
  const homeIcon = await saveIcon(page, 'home')
  const homeSheet = await saveSheet(page, 'home')
  assert.ok(await samePreview(page, before, await shot()), 'export must restore the preview')
  await page.mouse.move(610, 421)
  await page.mouse.down()
  await page.mouse.move(802, 492, {steps: 6})
  await page.mouse.up()
  const rotated = await shot()
  assert.ok(!await samePreview(page, before, rotated), 'drag must change the rendered canvas')
  const turned = await saveIcon(page, 'rotated')
  const turnedSheet = await saveSheet(page, 'rotated')
  assert.ok(!homeSheet.equals(turnedSheet), 'sprite sheet must use the current camera')
  assert.ok(!homeIcon.equals(turned), 'current angle is used')
  await page.mouse.move(802,492)
  await page.mouse.wheel(0, -120)
  await page.waitForTimeout(150)
  assert.ok(!await samePreview(page, rotated, await shot()), 'zoom must change the rendered canvas')
  await click('#wire')
  await click('#bounds')
  const wireframe = await shot()
  assert.ok(turned.equals(await saveIcon(page,'guides')), 'guides and zoom must not alter the icon')
  assert.ok(turnedSheet.equals(await saveSheet(page, 'guides')), 'guides and zoom must not alter sprites')
  await checkSheetFailure(page)
  assert.ok(await samePreview(page, wireframe, await shot()), 'wireframe, bounds and zoom must be restored')
  await click('#wire')
  await click('#bounds')
  await click('#home')
  assert.ok(await samePreview(page, before, await shot()), 'home restores both zoom and angle')
  for (const key of ['wire','grid','bounds','spin']) {
    const pressed = await page.getAttribute('#' + key, 'aria-pressed')
    await click('#' + key)
    assert.notEqual(await page.getAttribute('#' + key, 'aria-pressed'), pressed)
    await click('#' + key)
  }
  await click('#expand')
  await page.keyboard.press('Escape')
  assert.equal(await page.getAttribute('#expand','aria-pressed'), 'false')
  await page.fill('#prompt','蓝色木屋 6 米 精细 种子 42')
  await page.press('#prompt','Enter')
  assert.equal(await value('#seed'),'42')
  assert.equal(await value('#height'),'6')
  assert.equal(await value('#color0'),'#477bb1')
  await page.fill('#prompt','unrecognized')
  await click('#generate')
  assert.ok(await page.isVisible('#error'))
  await page.fill('#prompt','tall pine without a base')
  await click('#generate')
  assert.equal(await name(), 'Alpine spruce')
  assert.ok(await page.isDisabled('#scatter'))
  await click('#base')
  await page.fill('#seed','0')
  await page.press('#seed','Enter')
  await page.press('#shape','ArrowRight')
  assert.equal(await value('#shape'),'6')
  await click('#undo')
  assert.equal(await value('#shape'),'5')
  await click('#redo')
  assert.equal(await value('#shape'),'6')
  await page.fill('#color0','#123456')
  await click('[data-detail="2"]')
  await click('#save')
  await page.waitForSelector('#save[aria-pressed=true]')
  await page.reload()
  await click('#library')
  await click('[data-load="0"]')
  assert.equal(await name(), 'Alpine spruce')
  assert.equal(await value('#seed'),'0')
  assert.equal(await value('#color0'),'#123456')
  await click('#more')
  const config = JSON.parse(await download(page, '#json', 'recipe.json'))
  assert.equal(config.detail, 2)
  assert.equal(config.shape, 6)
  await click('#reset')
  await page.setInputFiles('#file', output + 'recipe.json')
  await page.waitForFunction(() => document.querySelector('#seed').value === '0')
  const bytes = new Uint8Array(await download(page, '#export', 'pine.glb'))
  const {issues} = await validator.validateBytes(bytes)
  assert.equal(issues.numErrors + issues.numWarnings, 0)
  const {scene} = await new GLTFLoader().parseAsync(bytes.buffer, '')
  const [model] = scene.children
  assert.deepEqual(model.userData.gameforge, config)
  const stats = inspect(model.geometry)
  assert.ok((await page.textContent('#stats')).includes(stats.triangles.toLocaleString('en-US')))
  await click('[data-type=cottage]')
  await page.setInputFiles('#file', output + 'pine.glb')
  await page.waitForFunction(() => document.querySelector('#seed').value === '0')
  assert.equal(await name(), 'Alpine spruce')
  assert.equal(await value('#color0'), '#123456')
  assert.deepEqual(new Uint8Array(await download(page,'#export','recovered.glb')),bytes)
  await click('#undo')
  assert.equal(await name(), 'Forest cabin')
  await page.setInputFiles('#file', {name:'truncated.glb', mimeType:'model/gltf-binary', buffer:Buffer.from(bytes.slice(0,30))})
  await page.waitForFunction(msg => document.querySelector('#toast').textContent === msg, messages.en.badJson)
  assert.equal(await name(), 'Forest cabin')
  for (const type of Object.keys(presets)) {
    await click('[data-type=' + type + ']')
    await saveIcon(page, type)
    await saveSheet(page, type)
  }
  const retina = await open('zh-CN', null, 2)
  await retina.setViewportSize({width:375, height:812})
  await retina.click('#wire')
  await retina.click('[data-type=maple]')
  await retina.click('#base')
  const size = () => retina.locator('canvas').evaluate(c => [c.width, c.height, c.clientWidth, c.clientHeight])
  const dimensions = await size()
  assert.equal(dimensions[0], dimensions[2] * 2)
  const icon = await saveIcon(retina, 'retina')
  const sheet = await saveSheet(retina, 'retina')
  assert.deepEqual(await size(), dimensions)
  await retina.click('#wire')
  assert.ok(icon.equals(await saveIcon(retina,'retina-solid')))
  assert.ok(sheet.equals(await saveSheet(retina,'retina-solid')))
  assert.deepEqual(await size(), dimensions)
  await checkDelayedSheet(retina, sheet)
  await retina.context().close()
  assert.deepEqual(errors, [])
  console.log('Offline rendering, orbit, zoom, controls, undo, bookmark, transparent icons and 8-way sprites, JSON and GLB recovery OK')
}

try { await run() } finally { await browser.close() }
