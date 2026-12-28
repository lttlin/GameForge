import { icon } from './ui.js'
import { framePng } from './frame-png.js'
import { angleStep, createSheetPreview, directionCounts, frameSizes, sheetLayout, sheetManifest } from './sheets.js'

// Keep settings for the next export in this tab. No image or recipe is cached.
let directions = 8, frameSize = 256

export function turntableContent(config, t) {
  return `
    <div id="sheet-panel">
      <div class="sheet-info">
        <span>${t(config.type)} · #${config.seed}</span>
        <strong id="sheet-dimensions" aria-live="polite"></strong>
      </div>
      <div class="sheet-controls">
        <fieldset>
          <legend>${t('sheetDirections')}</legend>
          <div class="sheet-options">
            ${directionCounts.map(n => `<label><input type="radio" name="directions" value="${n}"
              ${n === directions ? 'checked' : ''}><span>${n}</span></label>`).join('')}
          </div>
        </fieldset>
        <label for="sheet-size">${t('sheetSize')}
          <select id="sheet-size">${frameSizes.map(n =>
            `<option value="${n}" ${n === frameSize ? 'selected' : ''}>${n} × ${n} px</option>`).join('')}
          </select>
        </label>
        <button class="icon" id="sheet-reset" aria-label="${t('sheetReset')}" title="${t('sheetReset')}">${icon('RotateCcw')}</button>
      </div>
      <div id="sheet-view" aria-busy="true">
        <div id="sheet-atlas" class="sheet-checker">
          <img id="sheet-preview" alt="">
          <div id="sheet-grid" role="group" aria-label="${t('sheetFrames')}"></div>
        </div>
        <div class="sheet-inspector">
          <div class="sheet-checker"><img id="sheet-zoom" alt=""></div>
          <div class="sheet-current">
            <div id="sheet-selection" aria-live="polite">
              <strong id="sheet-frame"></strong><span id="sheet-coordinates"></span>
            </div>
            <button id="sheet-frame-png" aria-describedby="sheet-frame" disabled>
              ${icon('Download')}<span>${t('sheetFramePng')}</span>
            </button>
          </div>
        </div>
      </div>
      <div class="sheet-feedback">
        <span id="sheet-status" role="status"></span>
        <button id="sheet-retry" hidden>${t('sheetRetry')}</button>
      </div>
      <div class="sheet-actions">
        <button id="sheet-json" disabled>${icon('FileJson')}${t('sheetJson')}</button>
        <button id="sheet-png" disabled>${icon('Download')}${t('sheetPng')}</button>
      </div>
    </div>`
}

export function bindTurntable({modal, config, render, locale, t, downloadFile, close}) {
  const find = selector => modal.querySelector(selector)
  const panel = find('#sheet-panel'), view = find('#sheet-view'), grid = find('#sheet-grid')
  const image = find('#sheet-preview'), zoom = find('#sheet-zoom')
  const size = find('#sheet-size'), status = find('#sheet-status'), retry = find('#sheet-retry')
  const png = find('#sheet-png'), json = find('#sheet-json'), frameButton = find('#sheet-frame-png')
  const preview = createSheetPreview(render, async url => {
    image.src = url
    await image.decode()
    return image
  })
  let ready, pending, frameJob, index = 0
  const active = () => modal.open && panel.isConnected
  const label = frame => t('sheetFrame').replace('{number}', frame.index + 1) + ' · ' + frame.angle.toLocaleString(locale) + '°'

  function cancelFrame() {
    frameJob?.abort()
    frameJob = null
    frameButton.removeAttribute('aria-busy')
  }

  function select(i, focus) {
    if (!ready) return
    const {frames, frameSize} = ready.layout
    const next = (i + frames.length) % frames.length
    if (next !== index) cancelFrame()
    if (!frameJob) status.textContent = t('sheetHint').replace('{step}', angleStep(frames.length).toLocaleString(locale))
    index = next
    const frame = frames[index]
    for (const button of grid.children) {
      const selected = Number(button.dataset.frame) === index
      button.tabIndex = selected ? 0 : -1
      button.setAttribute('aria-pressed', selected)
    }
    // Crop the same decoded PNG, preserving the common pivot and frame scale.
    zoom.style.left = -100 * frame.x / frameSize + '%'
    zoom.style.top = -100 * frame.y / frameSize + '%'
    find('#sheet-frame').textContent = label(frame)
    find('#sheet-coordinates').textContent = `X ${frame.x} · Y ${frame.y} px`
    if (focus) grid.children[index].focus()
  }

  grid.onclick = event => {
    const button = event.target.closest('[data-frame]')
    if (button) select(+button.dataset.frame, true)
  }
  grid.onkeydown = event => {
    if (!ready || event.altKey || event.ctrlKey || event.metaKey) return
    const {columns, directions} = ready.layout
    const target = {ArrowLeft: index - 1, ArrowRight: index + 1, ArrowUp: index - columns,
      ArrowDown: index + columns, Home: 0, End: directions - 1}[event.key]
    if (!Number.isInteger(target)) return
    event.preventDefault()
    select(target, true)
  }

  function clear() {
    if (pending !== undefined) cancelAnimationFrame(pending)
    cancelFrame()
    ready = null
    png.disabled = json.disabled = frameButton.disabled = true
    grid.replaceChildren()
    find('#sheet-frame').textContent = ''
    find('#sheet-coordinates').textContent = ''
    image.removeAttribute('src')
    zoom.removeAttribute('src')
    preview.clear()
  }

  function refresh() {
    clear()
    const layout = sheetLayout(directions, frameSize)
    view.hidden = false
    view.style.setProperty('--cols', layout.columns)
    view.style.setProperty('--rows', layout.rows)
    view.setAttribute('aria-busy', 'true')
    find('#sheet-dimensions').textContent = `${layout.width} × ${layout.height} px`
    status.textContent = t('sheetRendering')
    retry.hidden = true
    pending = requestAnimationFrame(async () => {
      pending = undefined
      if (!active()) return
      try {
        const result = await preview.update(layout)
        if (!result || !active()) return
        ready = result
        zoom.src = result.url
        grid.innerHTML = layout.frames.map(frame =>
          `<button data-frame="${frame.index}" aria-label="${label(frame)}"><span>${frame.index + 1}</span></button>`).join('')
        select(index, false)
        png.disabled = json.disabled = frameButton.disabled = false
      } catch {
        if (!active()) return
        clear()
        view.hidden = true
        status.textContent = t('sheetError')
        retry.hidden = false
      }
      view.setAttribute('aria-busy', 'false')
    })
  }

  panel.onchange = event => {
    if (event.target.name === 'directions') {
      if (!directionCounts.includes(+event.target.value)) return
      directions = +event.target.value
      index = 0
    } else if (event.target === size) {
      if (!frameSizes.includes(+size.value)) {
        size.value = frameSize
        return
      }
      frameSize = +size.value
    } else return
    refresh()
  }
  find('#sheet-reset').onclick = () => {
    directions = 8
    frameSize = 256
    index = 0
    find('[name="directions"][value="8"]').checked = true
    size.value = frameSize
    refresh()
  }
  retry.onclick = () => {
    size.focus()
    refresh()
  }
  frameButton.onclick = async () => {
    if (!active() || !ready || frameJob) return
    const sheet = ready, selected = index
    const job = new AbortController()
    frameJob = job
    frameButton.setAttribute('aria-busy', 'true')
    status.textContent = t('sheetFramePreparing')
    try {
      const data = await framePng(sheet, selected, job.signal)
      if (!active() || frameJob !== job || ready !== sheet) return
      const name = sheetManifest(config, sheet.layout).image
      const number = String(selected + 1).padStart(2, '0')
      downloadFile(data, name.replace(/\.png$/, `-frame-${number}.png`), 'image/png')
      status.textContent = t('sheetFrameDownload').replace('{number}', selected + 1)
    } catch {
      if (active() && frameJob === job) status.textContent = t('sheetFrameError')
    } finally {
      if (frameJob === job) {
        frameJob = null
        frameButton.removeAttribute('aria-busy')
      }
    }
  }
  png.onclick = json.onclick = event => {
    if (!active() || !ready) return
    const manifest = sheetManifest(config, ready.layout)
    try {
      if (event.currentTarget === png) {
        downloadFile(ready.png, manifest.image, 'image/png')
        status.textContent = t('spritesDownload')
      } else {
        downloadFile(JSON.stringify(manifest, null, 2), manifest.image.replace(/\.png$/, '.json'), 'application/json')
        status.textContent = t('sheetJsonDownload')
      }
    } catch {
      status.textContent = t('sheetDownloadError')
    }
  }

  function onClose() {
    if (!modal.open) close()
  }
  modal.addEventListener('close', onClose)
  refresh()
  find('[name="directions"]:checked').focus()
  return () => {
    modal.removeEventListener('close', onClose)
    clear()
    if (panel.isConnected) {
      if (modal.open) modal.close()
      panel.remove()
    }
  }
}
