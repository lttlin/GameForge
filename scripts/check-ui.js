// Isolated Chromium profiles, no running dev server or network required.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import validator from 'gltf-validator'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { inspect } from '../src/generate.js'
import { messages, languages } from '../src/i18n.js'
import { presets } from '../src/recipes.js'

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

async function download(page, selector, file) {
  const [result] = await Promise.all([page.waitForEvent('download'), page.click(selector)])
  if (selector === '#png') assert.match(result.suggestedFilename(), /^gameforge-[a-z]+-\d+\.png$/)
  await result.saveAs(output + file)
  return readFile(output + file)
}

async function saveIcon(page, filename) {
  await page.click('#more')
  const png = await download(page, '#png', filename + '.png')
  assert.equal(png.toString('ascii',1,4), 'PNG')
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)], [1024,1024])
  const bounds = await page.evaluate(async data => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const temp = document.createElement('canvas')
    temp.width = temp.height = 1024
    const context = temp.getContext('2d')
    context.drawImage(image,0,0)
    const pixels = context.getImageData(0,0,1024,1024).data
    let left = 1024, right = 0, top = 1024, bottom = 0, opaque = 0
    for (let i=3; i<pixels.length; i+=4) {
      if (!pixels[i]) continue
      if (pixels[i] === 255) opaque++
      const x = (i >> 2) % 1024, y = i >> 12
      left = Math.min(left,x)
      top = Math.min(top,y)
      right = Math.max(right,x)
      bottom = Math.max(bottom,y)
    }
    return { left, top, right, bottom, opaque }
  }, png.toString('base64'))
  assert.ok(bounds.opaque > 10000, filename + ' must contain a solid model')
  assert.ok(Math.abs(Math.min(bounds.left,bounds.top) - 61) <= 4, JSON.stringify(bounds))
  assert.ok(Math.abs(Math.max(bounds.right,bounds.bottom) - 962) <= 4, JSON.stringify(bounds))
  return png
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
    assert.equal(await page.textContent('#import'), messages[lang].import)
    assert.ok(await page.locator('#menu').evaluate(el => el.getBoundingClientRect().left >= 0 &&
      el.getBoundingClientRect().right <= innerWidth && el.scrollWidth <= el.clientWidth))
    await page.keyboard.press('Escape')
    for (const [width,height] of [[320, 640], [820, 820], [1280, 720]]) {
      await page.setViewportSize({width, height})
      await checkLayout(page, width + '-' + lang)
    }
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
  assert.ok(before.equals(await shot()), 'export must restore the preview')
  await page.mouse.move(610, 421)
  await page.mouse.down()
  await page.mouse.move(802, 492, {steps: 6})
  await page.mouse.up()
  const rotated = await shot()
  assert.ok(!before.equals(rotated), 'drag must change the rendered canvas')
  const turned = await saveIcon(page, 'rotated')
  assert.ok(!homeIcon.equals(turned), 'current angle is used')
  await page.mouse.move(802,492)
  await page.mouse.wheel(0, -120)
  await page.waitForTimeout(150)
  assert.ok(!rotated.equals(await shot()), 'zoom must change the rendered canvas')
  await click('#wire')
  await click('#bounds')
  const wireframe = await shot()
  assert.ok(turned.equals(await saveIcon(page,'guides')), 'guides and zoom must not alter the icon')
  assert.ok(wireframe.equals(await shot()), 'wireframe, bounds and zoom must be restored')
  await click('#wire')
  await click('#bounds')
  await click('#home')
  assert.ok(before.equals(await shot()), 'home restores both zoom and angle')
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
  assert.deepEqual(await size(), dimensions)
  await retina.click('#wire')
  assert.ok(icon.equals(await saveIcon(retina,'retina-solid')))
  assert.deepEqual(await size(), dimensions)
  await retina.context().close()
  assert.deepEqual(errors, [])
  console.log('Offline rendering, orbit, zoom, controls, undo, bookmark, transparent PNGs, JSON and GLB recovery OK')
}

try { await run() } finally { await browser.close() }
