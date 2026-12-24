import './style.css'
import { languages, detectLanguage, translate, exampleType } from './i18n.js'
import { shell, icon } from './ui.js'
import { presets, recipe, limits, parsePrompt } from './recipes.js'
import { backupKiB, savedLimit, recipeKey, restoreBackup } from './library.js'
import { generate } from './generate.js'
import { encodeGLB, readRecipe } from './glb.js'
import { createViewport } from './viewport.js'

const $ = selector => document.querySelector(selector)
const all = selector => [...document.querySelectorAll(selector)]
const storageKey = 'gameforge:saved:v1'
const languageKey = 'gameforge:language'
let preference = 'auto'
let saved = [], savedSource
try {
  const choice = localStorage.getItem(languageKey)
  if (Object.hasOwn(languages, choice)) preference = choice
  const source = localStorage.getItem(storageKey)
  saved = JSON.parse(source ?? '[]').map(c => recipe(c.type, c))
  savedSource = source
} catch { /* Storage may be disabled, or contain an older recipe. */ }
const currentLanguage = () => detectLanguage(navigator.languages, preference, navigator.language)
let locale = currentLanguage()
const t = key => translate(locale, key)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
function savedIndex() {
  const key = recipeKey(asset.config)
  return saved.findIndex(item => recipeKey(item) === key)
}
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
  const next = JSON.stringify(items)
  try {
    // Do not overwrite unreadable storage or edits made in another tab.
    if (savedSource === undefined || localStorage.getItem(storageKey) !== savedSource) return false
    localStorage.setItem(storageKey, next)
  } catch {
    return false
  }
  savedSource = next
  saved = items
  markSaved()
  return true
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

function downloadFile(data, filename, mime) {
  const link = document.createElement('a')
  link.download = filename
  link.href = URL.createObjectURL(new Blob([data], {type: mime}))
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  link.click()
}

function download(data, ext, mime, config = asset.config) {
  downloadFile(data, `gameforge-${config.type}-${config.seed}.${ext}`, mime)
  toast(t({glb: 'download', json: 'jsonDownload', png: 'pngDownload'}[ext]))
}

function dialog(title, content) {
  $('#dialog-title').textContent = title
  $('#dialog-body').innerHTML = content
  if (!$('dialog').open) $('dialog').showModal()
}

function libraryText(key, counts = {}) {
  const values = {limit: savedLimit, size: backupKiB, count: saved.length, ...counts}
  return t(key).replace(/{(limit|size|count|added|skipped|index)}/g, (_, field) => values[field])
}

function library() {
  dialog(t('saved'), `
    <div class="backup-actions">
      <button id="backup">${icon('Download')}${t('backup')}</button>
      <button id="restore" aria-describedby="backup-hint">${icon('Upload')}${t('restore')}</button>
      <input id="backup-file" type="file" accept=".json,application/json" hidden>
    </div>
    <p id="backup-hint">${libraryText('backupHint')}</p>
    <div id="backup-result" role="status" aria-live="polite"></div>
    <div id="saved-list"></div>`)

  const result = $('#backup-result')
  const fileInput = $('#backup-file')
  const restore = $('#restore')
  const backup = $('#backup')
  const list = $('#saved-list')
  function report(message, error = false) {
    result.textContent = message
    result.classList.toggle('failed', error)
    $('#dialog-body').scrollTop = 0
  }
  function renderSaved() {
    $('#dialog-title').textContent = t('saved') + ' · ' + saved.length
    backup.disabled = !saved.length
    list.innerHTML = saved.length ? saved.map((c, i) => `
      <div class="saved">
        <button data-load="${i}">${icon('Box')}<span>${t(c.type)} · #${c.seed}</span>
          <small>${c.height} m</small>
          <span class="saved-colors">${c.colors.map(x=>`<b style="background:${x}"></b>`).join('')}</span>
        </button>
        <button class="icon" data-remove="${i}" aria-label="${t('remove')} · ${t(c.type)} #${c.seed}">${icon('Trash2')}</button>
      </div>`).join('') : `<p>${t('empty')}</p>`
  }
  renderSaved()
  if (savedSource === undefined) report(t('storageError'), true)

  list.onclick = event => {
    const button = event.target.closest('button')
    if (!button || restore.disabled) return
    if (button.hasAttribute('data-load')) {
      apply(saved[+button.dataset.load], {home: true, prompt: true})
      $('dialog').close()
    } else if (persist(saved.filter((_, i) => i !== +button.dataset.remove))) {
      result.textContent = ''
      renderSaved()
    } else report(t('storageError'), true)
  }
  backup.onclick = () => {
    try {
      downloadFile(JSON.stringify(saved, null, 2), 'gameforge-saved.json', 'application/json')
      report(libraryText('backupStarted'))
    } catch {
      report(t('backupFailed'), true)
    }
  }
  restore.onclick = () => fileInput.click()
  fileInput.onchange = async () => {
    const [file] = fileInput.files
    if (!file || restore.disabled) return
    fileInput.value = ''
    restore.disabled = backup.disabled = true
    report(t('backupReading'))
    const merge = await restoreBackup(file, saved)
    // Closing or replacing the dialog cancels any pending file read.
    if (!fileInput.isConnected || !$('dialog').open) return
    restore.disabled = false
    backup.disabled = !saved.length
    if (merge.error) return report(libraryText(merge.error, merge), true)
    if (merge.added) {
      if (!persist(merge.items)) return report(t('storageError'), true)
      renderSaved()
    }
    report(libraryText('backupResult', merge))
  }
}

function help() {
  dialog(t('guide'), `
    <h3>${t('guideInput')}</h3>
    <p>${t('guideBody')}</p>
    <p>${t('guideExample')}</p>
    <h3>${t('guideView')}</h3>
    <p>${t('guideControls')}</p>
    <p>${t('guideExport')}</p>
    <p>${t('guideSaved')}</p>`)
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
    if (i < 0 && saved.length >= savedLimit) return toast(libraryText('savedLimit'))
    const items = i < 0 ? [asset.config, ...saved] : saved.filter((_, j) => j !== i)
    if (persist(items)) toast(i < 0 ? t('savedHere') : t('removed'))
    else toast(t('storageError'))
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
