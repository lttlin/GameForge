import './style.css'
import { languages, detectLanguage, translate, exampleType } from './i18n.js'
import { shell, icon } from './ui.js'
import { presets, recipe, limits, parsePrompt } from './recipes.js'
import { generate } from './generate.js'
import { encodeGLB, readRecipe } from './glb.js'
import { createViewport } from './viewport.js'

const $ = selector => document.querySelector(selector)
const all = selector => [...document.querySelectorAll(selector)]
const storageKey = 'gameforge:saved:v1'
const languageKey = 'gameforge:language'
let preference = 'auto'
let saved = []
try {
  const choice = localStorage.getItem(languageKey)
  if (Object.hasOwn(languages, choice)) preference = choice
  const items = JSON.parse(localStorage.getItem(storageKey) || '[]')
  saved = items.map(c => recipe(c.type, c))
} catch { /* Storage may be disabled, or contain an older recipe. */ }
const currentLanguage = () => detectLanguage(navigator.languages, preference, navigator.language)
let locale = currentLanguage()
const t = key => translate(locale, key)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const savedIndex = () => saved.findIndex(item => same(item, asset.config))
let asset = generate({type: 'cottage'})
let view, notice, importId = 0
const undo = [], redo = []
const actions = ['grid', 'wire', 'bounds', 'spin']
const toggles = {grid: true, wire: false, bounds: false, spin: false}

function toast(message) {
  clearTimeout(notice)
  $('#toast').textContent = message
  $('#toast').hidden = false
  notice = setTimeout(() => { $('#toast').hidden = true }, 2700)
}

function markSaved() {
  const active = savedIndex() >= 0
  const label = active ? t('unsave') : t('save')
  $('#save').innerHTML = icon(active ? 'BookmarkCheck' : 'Bookmark')
  $('#save').setAttribute('aria-pressed', active)
  $('#save').setAttribute('aria-label', label)
  $('#save').title = label
}

function persist(items) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(items))
    saved = items
    markSaved()
    return true
  } catch {
    toast(t('storageError'))
    return false
  }
}

function updateUI() {
  const c = asset.config
  const p = presets[c.type]
  $('#name').textContent = t(c.type)
  $('#stats').innerHTML = `${icon('Triangle')}${asset.stats.triangles.toLocaleString(locale)} ${t('tris')}
    <i></i>${asset.stats.vertices.toLocaleString(locale)} ${t('vertices')}`
  $('#dimensions').innerHTML = `${icon('Scaling')}${asset.stats.size.map(v=>v.toFixed(2)).join(' × ')} m`
  all('[data-type]').forEach(el => el.setAttribute('aria-pressed', el.dataset.type === c.type))
  all('[data-detail]').forEach(el => el.setAttribute('aria-pressed', +el.dataset.detail === c.detail))
  $('#seed').value = c.seed
  $('#base').setAttribute('aria-checked', c.base)
  $('#scatter').disabled = !c.base
  $('#scatter').parentElement.classList.toggle('disabled', !c.base)
  $('label[for="shape"] span').textContent = t(p.shape[3])
  for (const [key, unit] of Object.entries({height:' m', width:'%', shape:p.shape[4], scatter:'%'})) {
    const [min, max, step = 1] = key === 'shape' ? p.shape.slice(0, 2) : limits[key]
    const el = $('#' + key)
    Object.assign(el, { min, max, step, value: c[key] })
    el.style.setProperty('--fill', (100 * (c[key] - min) / (max - min)) + '%')
    el.setAttribute('aria-valuetext', c[key] + unit)
    $('#' + key + '-value').textContent = c[key] + unit
  }
  c.colors.forEach((value,i) => {
    const el = $('#color' + i)
    if (el.value !== value) el.value = value
    el.nextElementSibling.textContent = t(p.labels[i])
    el.title = t(p.labels[i]) + ' · ' + value
  })
  $('#undo').disabled = !undo.length
  $('#redo').disabled = !redo.length
  markSaved()
  for (const key of actions) $('#' + key).setAttribute('aria-pressed', toggles[key])
  $('#spin').innerHTML = icon(toggles.spin ? 'Pause' : 'Play')
}

function apply(config, { home = false, record = true, prompt = false } = {}) {
  const next = generate(config)
  if (record && !same(next.config, asset.config)) {
    undo.push(asset.config)
    if (undo.length > 80) undo.shift()
    redo.length = 0
  }
  asset = next
  if (home) toggles.spin = false
  if (prompt) $('#prompt').value = t(config.type + 'Example')
  $('#error').hidden = true
  view?.display(asset, home)
  updateUI()
}

function travel(from, to) {
  if (!from.length) return
  to.push(asset.config)
  const config = from.pop()
  const changed = config.type !== asset.config.type
  apply(config, {home: changed, prompt: changed, record: false})
}

function download(data, ext, mime, config = asset.config) {
  const link = document.createElement('a')
  link.download = `gameforge-${config.type}-${config.seed}.${ext}`
  link.href = URL.createObjectURL(new Blob([data], {type: mime}))
  link.click()
  toast(t({glb: 'download', json: 'jsonDownload', png: 'pngDownload'}[ext]))
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

function dialog(title, content) {
  $('#dialog-title').textContent = title
  $('#dialog-body').innerHTML = content
  if (!$('dialog').open) $('dialog').showModal()
}

function library() {
  const title = t('saved')
  if (!saved.length) {
    dialog(title, `<p>${t('empty')}</p>`)
    return
  }
  dialog(title, saved.map((c, i) => `
    <div class="saved">
      <button data-load="${i}">${icon('Box')}${t(c.type)} · #${c.seed}
        <span>${c.height} m</span>${c.colors.map(x=>`<b style="background:${x}"></b>`).join('')}
      </button>
      <button class="icon" data-remove="${i}" aria-label="${t('remove')}">${icon('Trash2')}</button>
    </div>`).join(''))
  all('[data-load]').forEach(el => el.onclick = () => {
    apply(saved[+el.dataset.load], {home: true, prompt: true})
    $('dialog').close()
  })
  all('[data-remove]').forEach(el => el.onclick = () => {
    if (persist(saved.filter((_, i) => i !== +el.dataset.remove))) library()
  })
}

function help() {
  dialog(t('guide'), `
    <h3>${t('guideInput')}</h3>
    <p>${t('guideBody')}</p>
    <p>${t('guideExample')}</p>
    <h3>${t('guideView')}</h3>
    <p>${t('guideControls')}</p>
    <p>${t('guideExport')}</p>`)
}

function init() {
  const canvas = $('canvas'), axis = $('.axis')
  const current = $('#prompt')?.value
  const example = exampleType(current ?? '')
  document.documentElement.lang = locale
  document.title = 'GameForge · ' + t('studio')
  $('#app').innerHTML = shell(t)
  if (canvas) {
    canvas.setAttribute('aria-label', t('mouse'))
    $('canvas').replaceWith(canvas)
    $('.axis').replaceWith(axis)
  } else {
    try {
      view = createViewport($('canvas'), $('.axis'))
      view.display(asset)
    } catch (e) {
      console.error(e)
    }
  }
  if (!view) {
    $('#unavailable').hidden = false
    $('#tools').hidden = true
    $('#png').disabled = true
    $('.axis').style.display = 'none'
  }
  const prompt = $('#prompt')
  prompt.value = current != null && !example ? current : t((example || asset.config.type) + 'Example')
  prompt.oninput = () => { $('#error').hidden = true }
  prompt.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) {
      e.preventDefault()
      $('#generate').click()
    }
  }
  $('#shuffle').onclick = () => {
    const choices = Object.keys(presets).map(type => t(type + 'Example')).filter(s => s !== prompt.value)
    prompt.value = choices[Math.floor(Math.random() * choices.length)]
    $('#error').hidden = true
    prompt.focus()
  }
  $('#generate').onclick = () => {
    const example = exampleType(prompt.value)
    const config = example ? recipe(example) : parsePrompt(prompt.value)
    if (!config) {
      $('#error').textContent = t('badPrompt')
      $('#error').hidden = false
      return
    }
    apply(config, {home: true})
    toast(t('generated'))
  }
  all('[data-type]').forEach(el => {
    if (view) el.querySelector('img').src = view.thumbnails[el.dataset.type]
    el.onclick = () => apply(recipe(el.dataset.type), {home: true, prompt: true})
  })
  $('#reset').onclick = () => apply(recipe(asset.config.type), {home: true, prompt: true})
  $('#undo').onclick = () => travel(undo, redo)
  $('#redo').onclick = () => travel(redo, undo)
  $('#random').onclick = () => apply({...asset.config, seed: Math.floor(Math.random() * 1e9)})
  $('#seed').onchange = e => {
    if (e.target.checkValidity()) apply({...asset.config, seed: e.target.valueAsNumber})
    else {
      e.target.value = asset.config.seed
      toast(t('badSeed'))
    }
  }
  $('#seed').onkeydown = e => { if (e.key === 'Enter') e.target.blur() }
  $('#base').onclick = () => apply({...asset.config, base: !asset.config.base})
  all('[data-detail]').forEach(el => el.onclick = () => apply({...asset.config, detail: +el.dataset.detail}))
  all('input[type=range], input[type=color]').forEach(el => {
    let editing = false
    el.oninput = () => {
      const config = structuredClone(asset.config)
      if (el.type === 'range') config[el.id] = el.valueAsNumber
      else config.colors[+el.id.slice(-1)] = el.value
      if (same(config, asset.config)) return
      apply(config, {record: !editing})
      editing = true
    }
    el.onchange = el.onblur = () => { editing = false }
  })
  $('#save').onclick = () => {
    const i = savedIndex()
    if (i >= 0) {
      if (persist(saved.filter((_, j) => j !== i))) toast(t('removed'))
    } else if (persist([asset.config, ...saved])) toast(t('savedHere'))
  }
  $('#library').onclick = library
  $('#languageName').textContent = languages[locale]
  $('#lang').value = preference
  $('#lang').onchange = event => {
    preference = event.target.value
    try {
      if (preference === 'auto') localStorage.removeItem(languageKey)
      else localStorage.setItem(languageKey, preference)
    } catch { /* Session only */ }
    refreshLanguage()
    $('#lang').focus()
  }
  $('#help').onclick = help
  $('#checks').onclick = () => {
    const coords = list => list.map(v => v.toFixed(3)).join(', ')
    dialog(t('checks'), `
      <p>${t('valid')}</p>
      <h3>${t('aabb')}</h3>
      <code>min (${coords(asset.stats.min)})<br>max (${coords(asset.stats.max)})</code>
      <p>${t('ground')}</p>`)
  }
  $('#close').onclick = () => $('dialog').close()
  $('dialog').onclick = e => { if (e.target === $('dialog')) $('dialog').close() }
  actions.forEach(key => $('#' + key).onclick = () => {
    toggles[key] = view.toggle(key)
    updateUI()
  })
  $('#home').onclick = () => {
    view.reset()
    toggles.spin = false
    updateUI()
  }
  $('#expand').onclick = () => {
    const full = $('#viewer').classList.toggle('expanded')
    $('#expand').setAttribute('aria-pressed', full)
    $('#expand').innerHTML = icon(full ? 'Minimize' : 'Maximize')
    $('#expand').title = full ? t('exit') : t('expand')
    $('#expand').setAttribute('aria-label', $('#expand').title)
  }
  $('#more').onclick = () => {
    $('#menu').hidden = !$('#menu').hidden
    $('#more').setAttribute('aria-expanded', !$('#menu').hidden)
  }
  $('#export').onclick = () => download(encodeGLB(asset), 'glb', 'model/gltf-binary')
  $('#png').onclick = async () => {
    const { config } = asset
    try {
      const png = await view.exportIcon()
      if (!png) throw Error('PNG encoding failed')
      download(png, 'png', 'image/png', config)
    } catch {
      toast(t('pngError'))
    }
  }
  $('#json').onclick = () => download(JSON.stringify(asset.config, null, 2), 'json', 'application/json')
  $('#import').onclick = () => $('#file').click()
  $('#file').onchange = async e => {
    const file = e.target.files[0]
    if (!file) return
    e.target.value = ''
    const id = ++importId, before = asset
    try {
      const config = await readRecipe(file)
      if (id !== importId || before !== asset) return
      apply(config, {home: true, prompt: true})
      toast(t('loaded'))
    } catch {
      if (id === importId && before === asset) toast(t('badJson'))
    }
  }
  updateUI()
}

function refreshLanguage() {
  const next = currentLanguage()
  if (next === locale) return
  locale = next
  init()
}
window.addEventListener('languagechange', refreshLanguage)
document.addEventListener('click', e => {
  if (!e.target.closest('#more') && !$('#menu').hidden) $('#more').click()
})
document.addEventListener('keydown', e => {
  if ($('dialog').open) return
  if (e.key === 'Escape') {
    if ($('#viewer').classList.contains('expanded')) $('#expand').click()
    if (!$('#menu').hidden) $('#more').click()
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.target.matches('textarea,input')) {
    e.preventDefault()
    $(e.shiftKey ? '#redo' : '#undo').click()
  }
})
init()
