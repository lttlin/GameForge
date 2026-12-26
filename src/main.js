import './style.css'
import { languages, detectLanguage, translate, exampleType } from './i18n.js'
import { shell, icon } from './ui.js'
import { presets, recipe, limits, parsePrompt } from './recipes.js'
import { backupKiB, savedLimit, recipeKey, readBackup, mergeBackup, withWriter } from './library.js'
import { generate } from './generate.js'
import { encodeGLB, readRecipe } from './glb.js'
import { createViewport } from './viewport.js'
import { sheetLayout } from './sheets.js'
import { turntableContent, bindTurntable } from './turntable.js'

const $ = selector => document.querySelector(selector)
const all = selector => [...document.querySelectorAll(selector)]
const storageKey = 'gameforge:saved:v1'
const languageKey = 'gameforge:language'
let preference = 'auto'
let saved = [], savedSource
try {
  const choice = localStorage.getItem(languageKey)
  if (Object.hasOwn(languages, choice)) preference = choice
} catch { /* Storage may be disabled. */ }
const currentLanguage = () => detectLanguage(navigator.languages, preference, navigator.language)
let locale = currentLanguage()
const t = key => translate(locale, key)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
function savedIndex(config, items) {
  const key = recipeKey(config)
  return items.findIndex(item => recipeKey(item) === key)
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
  const active = savedIndex(asset.config, saved) >= 0
  const label = active ? t('unsave') : t('save')
  $('#save').innerHTML = icon(active ? 'BookmarkCheck' : 'Bookmark')
  $('#save').setAttribute('aria-pressed', active)
  $('#save').setAttribute('aria-label', label)
  $('#save').title = label
}

function readSaved() {
  const source = localStorage.getItem(storageKey)
  if (source === savedSource) return false
  saved = JSON.parse(source ?? '[]').map(c => recipe(c.type, c))
  savedSource = source
  return true
}

function refreshSaved() {
  try {
    if (readSaved()) renderSaved()
    return true
  } catch {
    return false
  }
}

// A localStorage read followed by setItem is not atomic across tabs. Serialize
// the short read/modify/write step and recheck cancellation after waiting.
async function updateSaved(edit, active = () => true) {
  let changed = false
  try {
    return await withWriter(storageKey, () => {
      if (!active()) return null
      changed = readSaved()
      const result = edit(saved)
      if (result.error || result.items === saved) return result
      const next = JSON.stringify(result.items)
      if (localStorage.getItem(storageKey) !== savedSource) return {error: 'storageError'}
      localStorage.setItem(storageKey, next)
      savedSource = next
      saved = result.items
      changed = true
      return result
    })
  } catch {
    // An unavailable lock, invalid stored recipe or failed write must not
    // trigger an unlocked retry with a potentially outdated collection.
    return {error: 'storageError'}
  } finally {
    if (changed) renderSaved()
  }
}

// Capture the user's intent and full recipe, never a row index that can move.
function setBookmark(config, add) {
  return updateSaved(items => {
    const index = savedIndex(config, items)
    if (add === (index >= 0)) return {items}
    if (add && items.length >= savedLimit) return {error: 'savedLimit'}
    return {items: add ? [config, ...items] : items.filter((_, i) => i !== index)}
  })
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
  closeTurntable()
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
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], {type: mime}))
  try {
    link.href = url
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

function download(data, format, config = asset.config) {
  const [suffix, mime, message] = {
    glb: ['.glb', 'model/gltf-binary', 'download'],
    json: ['.json', 'application/json', 'jsonDownload'],
    png: ['.png', 'image/png', 'pngDownload'],
    sprites: ['-sprites.png', 'image/png', 'spritesDownload'],
  }[format]
  downloadFile(data, `gameforge-${config.type}-${config.seed}${suffix}`, mime)
  toast(t(message))
}

let disposeTurntable
function closeTurntable() {
  disposeTurntable?.()
  disposeTurntable = null
}

function turntable() {
  const { config } = asset
  $('#more').focus()
  dialog(t('turntable'), turntableContent(config, t))
  disposeTurntable = bindTurntable({
    modal: $('dialog'), config, render: view.sheetRenderer(), locale, t, downloadFile, close: closeTurntable,
  })
}

function dialog(title, content) {
  closeTurntable()
  $('#dialog-title').textContent = title
  $('#dialog-body').innerHTML = content
  if (!$('dialog').open) $('dialog').showModal()
}

function libraryText(key, counts = {}) {
  const values = {limit: savedLimit, size: backupKiB, count: saved.length, ...counts}
  return t(key).replace(/{(limit|size|count|added|skipped|index)}/g, (_, field) => values[field])
}

function renderSaved() {
  markSaved()
  const list = $('#saved-list')
  if (!list || !$('dialog').open) return
  const reading = $('#restore').disabled
  // Keep the last restore summary visible if another tab changes the total.
  const result = $('#backup-result')
  if (result.dataset.added) result.textContent = libraryText('backupResult', result.dataset)
  $('#dialog-title').textContent = t('saved') + ' · ' + saved.length
  $('#backup').disabled = reading || !saved.length
  list.innerHTML = saved.length ? saved.map((c, i) => `
    <div class="saved">
      <button data-load="${i}">${icon('Box')}<span>${t(c.type)} · #${c.seed}</span>
        <small>${c.height} m</small>
        <span class="saved-colors">${c.colors.map(x=>`<b style="background:${x}"></b>`).join('')}</span>
      </button>
      <button class="icon" data-remove="${i}" aria-label="${t('remove')} · ${t(c.type)} #${c.seed}">${icon('Trash2')}</button>
    </div>`).join('') : `<p>${t('empty')}</p>`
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
    delete result.dataset.added
    delete result.dataset.skipped
    result.textContent = message
    result.classList.toggle('failed', error)
    if (message) $('#dialog-body').scrollTop = 0
  }
  renderSaved()
  if (!refreshSaved()) report(t('storageError'), true)

  list.onclick = async event => {
    const button = event.target.closest('button')
    if (!button || restore.disabled) return
    if (button.hasAttribute('data-load')) {
      apply(saved[+button.dataset.load], {home: true, prompt: true})
      $('dialog').close()
    } else {
      const edit = await setBookmark(saved[+button.dataset.remove], false)
      if (!list.isConnected || restore.disabled) return
      if (edit.error) report(t('storageError'), true)
      else report('')
    }
  }
  backup.onclick = () => {
    if (!refreshSaved()) return report(t('storageError'), true)
    if (!saved.length) return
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
    const active = () => fileInput.isConnected && $('dialog').open
    const data = await readBackup(file)
    if (!active()) return
    const merge = data.error ? data : await updateSaved(items => mergeBackup(items, data.recipes), active)
    if (!active() || !merge) return
    restore.disabled = false
    backup.disabled = !saved.length
    if (merge.error) return report(libraryText(merge.error, merge), true)
    report(libraryText('backupResult', merge))
    result.dataset.added = merge.added
    result.dataset.skipped = merge.skipped
  }
}

function variants() {
  // Stop an earlier asynchronous import from replacing the model under a picker.
  importId++
  const { config } = asset
  let after = config.seed
  $('#variants').focus()
  dialog(t('variants'), `
    <div class="variant-context">
      <strong>${t(config.type)}</strong> #${config.seed}
      <span class="saved-colors">${config.colors.map(color => `<b style="background:${color}"></b>`).join('')}</span>
    </div>
    <p id="variant-hint">${t('variantHint')}</p>
    <div id="variant-status" role="status"></div>
    <div id="variant-grid" role="radiogroup" aria-labelledby="dialog-title" aria-describedby="variant-hint"></div>
    <div class="variant-actions">
      <button id="variant-next">${icon('Shuffle')}${t('nextVariants')}</button>
      <button id="variant-apply">${t('applyVariant')}</button>
    </div>`)
  const modal = $('dialog')
  const grid = $('#variant-grid'), status = $('#variant-status')
  const next = $('#variant-next'), confirm = $('#variant-apply')
  let selected
  function select(button) {
    if (selected) {
      selected.tabIndex = -1
      selected.setAttribute('aria-checked', 'false')
    }
    selected = button
    selected.tabIndex = 0
    selected.setAttribute('aria-checked', 'true')
    selected.focus()
  }

  function load() {
    next.disabled = confirm.disabled = true
    grid.setAttribute('aria-busy', 'true')
    status.textContent = t('renderVariants')
    requestAnimationFrame(() => {
      if (!modal.open || !grid.isConnected) return
      try {
        const batch = view.previewVariants(after)
        grid.innerHTML = batch.map(({seed}) => `
          <button role="radio" data-variant="${seed}" tabindex="-1" aria-checked="false"
            aria-keyshortcuts="Enter" aria-label="${t('seed')} ${seed}">
            <img alt="">${icon('CircleCheck')}<span>#${seed}</span>
          </button>`).join('')
        batch.forEach(({image}, i) => { grid.children[i].querySelector('img').src = image })
        after = batch.at(-1).seed
        status.textContent = ''
        next.innerHTML = icon('Shuffle') + t('nextVariants')
        confirm.disabled = false
        select(grid.firstElementChild)
      } catch {
        selected = null
        grid.replaceChildren()
        status.textContent = t('variantError')
        next.innerHTML = icon('RotateCcw') + t('retryVariants')
      } finally {
        grid.setAttribute('aria-busy', 'false')
        next.disabled = false
        if (!selected) next.focus()
      }
    })
  }

  next.onclick = load
  confirm.onclick = () => {
    if (!selected || confirm.disabled) return
    apply({...config, seed: Number(selected.dataset.variant)})
    modal.close()
  }
  grid.onclick = event => {
    const button = event.target.closest('[data-variant]')
    if (button) select(button)
  }
  grid.onkeydown = event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === 'Enter') {
      event.preventDefault()
      if (!event.repeat) confirm.click()
      return
    }
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length
    const buttons = [...grid.children], i = buttons.indexOf(selected)
    const index = {ArrowLeft: i - 1, ArrowRight: i + 1, ArrowUp: i - columns,
      ArrowDown: i + columns, Home: 0, End: buttons.length - 1}[event.key]
    if (!Number.isInteger(index)) return
    event.preventDefault()
    select(buttons[(index + buttons.length) % buttons.length])
  }
  modal.onclose = () => {
    if (modal.open) return
    modal.onclose = null
    if (grid.isConnected) grid.parentElement.replaceChildren()
  }
  load()
}

function updateAvailability() {
  const available = view?.available() ?? false
  $('#unavailable').hidden = available
  $('#tools').hidden = !available
  $('#png').disabled = $('#sprites').disabled = $('#turntable').disabled = $('#variants').disabled = !available
  if (!available) closeTurntable()
  $('.axis').style.display = available ? '' : 'none'
  if (!available && $('#variant-grid') && $('dialog').open) $('dialog').close()
}

function help() {
  dialog(t('guide'), `
    <h3>${t('guideInput')}</h3>
    <p>${t('guideBody')}</p>
    <p>${t('guideExample')}</p>
    <h3>${t('guideView')}</h3>
    <p>${t('guideControls')}</p>
    <p>${t('guideExport')}</p>
    <p>${t('guideSprites')}</p>
    <p>${t('guideSaved')}</p>`)
}

function init() {
  closeTurntable()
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
  if (!canvas && view) {
    $('canvas').addEventListener('webglcontextlost', updateAvailability)
    $('canvas').addEventListener('webglcontextrestored', updateAvailability)
  }
  updateAvailability()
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
  $('#variants').onclick = variants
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
  $('#save').onclick = async () => {
    const add = savedIndex(asset.config, saved) < 0
    const edit = await setBookmark(asset.config, add)
    if (edit.error) toast(libraryText(edit.error))
    else toast(add ? t('savedHere') : t('removed'))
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
  $('#export').onclick = () => download(encodeGLB(asset), 'glb')
  $('#turntable').onclick = turntable
  $('#png').onclick = $('#sprites').onclick = async event => {
    const format = event.currentTarget.id
    const { config } = asset
    try {
      const png = await view.exportPng(format === 'sprites' ? sheetLayout() : null)
      if (!png) throw Error('PNG encoding failed')
      download(png, format, config)
    } catch {
      toast(t('pngError'))
    }
  }
  $('#json').onclick = () => download(JSON.stringify(asset.config, null, 2), 'json')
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
  refreshSaved()
  updateUI()
}

window.addEventListener('storage', event => {
  if (event.key === storageKey || event.key === null) refreshSaved()
})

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
