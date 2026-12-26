import {
  createElement, Box, RotateCcw, SlidersHorizontal, Shapes, Dices, Shuffle, Download,
  CircleHelp, Globe, Bookmark, BookmarkCheck, ChevronDown, WandSparkles, TextCursorInput,
  Grid3X3, BoxSelect, Focus, Maximize, Minimize, Play, Pause, Triangle, X, FileJson,
  Upload, Trash2, Undo2, Redo2, Mouse, Hand, Layers, CircleCheck, Scaling,
  Palette, Library, Image, Grid2X2,
} from 'lucide'
import { languages } from './i18n.js'
import { presets } from './recipes.js'

const icons = {
  Box, RotateCcw, SlidersHorizontal, Shapes, Dices, Shuffle, Download, CircleHelp,
  Globe, Bookmark, BookmarkCheck, ChevronDown, WandSparkles, TextCursorInput,
  Grid3X3, BoxSelect, Focus, Maximize, Minimize, Play, Pause, Triangle, X, FileJson,
  Upload, Trash2, Undo2, Redo2, Mouse, Hand, Layers, CircleCheck, Scaling,
  Palette, Library, Image, Grid2X2,
}
export const icon = name => createElement(icons[name], {
  width: 18, height: 18, 'aria-hidden': true, 'stroke-width': 1.8,
}).outerHTML

const logo = `<svg width="33" height="35" viewBox="0 0 36 38" aria-hidden="true">
  <path fill="#ffab63" d="m18 0 17 9-8.6 4.6-8.3-4.4-8.4 4.5L1 9z"/>
  <path fill="#ff8846" d="m1 11.6 7.7 4.2v9l8.1 4.3v8.1L1 28.6z"/>
  <path fill="#ff702c" d="m35 11.6-15.8 8.5v7.4l8.1-4.4v3l-8.1 4.3v6.8L35 28.6z"/>
  <path fill="#ff9348" d="m18 11.6 6.1 3.2-6.1 3.3-6.1-3.3z"/>
</svg>`

export function shell(t) {
  const button = (id, name, label, attrs = '') => `<button class="icon" id="${id}" title="${label}" aria-label="${label}" ${attrs}>${icon(name)}</button>`
  const slider = (key, label) => `<div class="slider">
    <label for="${key}"><span>${label}</span><output id="${key}-value"></output></label>
    <input type="range" id="${key}">
  </div>`
  const heading = (name, title) => `<h2>${icon(name)}${title}</h2>`
  const tool = (key, name, label, active = false) => button(key, name, label, `aria-pressed="${active}"`)
  return `
  <header>
    <div class="brand">${logo}GameForge</div>
    <span class="product">${t('studio')}</span>
    <div class="spacer"></div>
    <div class="history">
      ${button('undo','Undo2',t('undo'))}
      ${button('redo','Redo2',t('redo'))}
    </div>
    <button id="library" title="${t('saved')}" aria-label="${t('saved')}">${icon('Library')}<span>${t('library')}</span></button>
    <label class="lang">${icon('Globe')}<span id="languageName"></span>
      <select id="lang" aria-label="${t('language')}">
        <option value="auto">${t('autoLanguage')}</option>
        ${Object.entries(languages).map(([code, name]) => `<option value="${code}" lang="${code}">${name}</option>`).join('')}
      </select>${icon('ChevronDown')}
    </label>
    ${button('help','CircleHelp',t('help'))}
    <div class="export">
      <button id="export" title="${t('export')}">${icon('Download')}${t('export')}</button>
      ${button('more','ChevronDown',t('more'),'aria-expanded="false"')}
      <div id="menu" hidden>
        <button id="png">${icon('Image')}${t('png')}</button>
        <button id="turntable" aria-haspopup="dialog">${icon('Grid2X2')}
          <span>${t('turntable')}<small>${t('turntableOptions')}</small></span>
        </button>
        <button id="sprites" title="${t('guideSprites')}">${icon('Download')}
          <span>${t('sprites')}<small>${t('spritesSize')}</small></span>
        </button>
        <button id="json">${icon('FileJson')}${t('json')}</button>
        <button id="import">${icon('Upload')}${t('import')}</button>
      </div>
      <input id="file" type="file" accept="application/json,.json,model/gltf-binary,.glb" hidden>
    </div>
  </header>
  <main>
    <aside class="left">
      <section>
        <div class="row">
          ${heading('TextCursorInput',t('description'))}
          ${button('shuffle','Shuffle',t('shuffle'))}
        </div>
        <textarea id="prompt" aria-describedby="input-hint" maxlength="220" aria-label="${t('description')}" placeholder="${t('placeholder')}"></textarea>
        <small id="input-hint">${t('inputHint')}</small>
        <button id="generate">${icon('WandSparkles')}${t('generate')}</button>
        <div id="error" role="alert" hidden></div>
      </section>
      <section>
        <div class="row">${heading('Shapes',t('presets'))}<span class="count">06</span></div>
        <div class="presets">
          ${Object.keys(presets).map(key => `<button data-type="${key}"><img alt=""><span>${t(key)}</span></button>`).join('')}
        </div>
      </section>
    </aside>
    <article id="viewer" aria-label="${t('preview')}">
      <canvas aria-label="${t('mouse')}"></canvas>
      <div class="title">
        <div class="row"><h1 id="name"></h1>${button('save','Bookmark',t('save'))}</div>
        <div id="stats"></div>
      </div>
      <svg class="axis" viewBox="0 0 72 72" aria-hidden="true">
        ${['X','Y','Z'].map((l,i) => `<g color="${['#fa776e','#95d67a','#6aabff'][i]}"><line x1="36" y1="36" stroke="currentColor" stroke-width="1.6"/><circle r="8.3" fill="currentColor"/><text text-anchor="middle">${l}</text></g>`).join('')}
      </svg>
      <div id="tools">
        ${tool('grid','Grid3X3',t('grid'),true)}
        ${tool('wire','Box',t('wire'))}
        ${tool('bounds','BoxSelect',t('bounds'))}
        <i></i>
        ${tool('spin','Play',t('spin'))}
        ${button('home','Focus',t('home'))}
        ${tool('expand','Maximize',t('expand'))}
      </div>
      <div class="hints">${icon('Hand')}${t('drag')}<i></i>${icon('Mouse')}${t('scroll')}</div>
      <div id="unavailable" hidden>${t('unavailable')}</div>
    </article>
    <aside class="right">
      <section>
        <div class="row">
          ${heading('SlidersHorizontal',t('parameters'))}
          ${button('reset','RotateCcw',t('reset'))}
        </div>
        <div class="seed-label">
          <label for="seed">${t('seed')}</label>
          <button id="variants" aria-haspopup="dialog">${icon('Grid2X2')}${t('variants')}</button>
        </div>
        <div class="seed">
          <input id="seed" type="number" min="0" max="999999999" step="1" required>
          ${button('random','Dices',t('random'))}
        </div>
        ${slider('height',t('height'))}
        ${slider('width',t('width'))}
        ${slider('shape','')}
        <label id="detail-label">${t('detail')}</label>
        <div class="segments" role="group" aria-labelledby="detail-label">
          ${[t('low'),t('medium'),t('high')].map((str,i)=>`<button data-detail="${i}">${str}</button>`).join('')}
        </div>
      </section>
      <section>
        ${heading('Palette',t('palette'))}
        <div class="palette">${[0,1,2,3].map(i=>`<label><input type="color" id="color${i}"><span></span></label>`).join('')}</div>
      </section>
      <section class="base">
        <div class="row">
          ${heading('Layers',t('base'))}
          <button role="switch" id="base" aria-label="${t('base')}"></button>
        </div>
        ${slider('scatter',t('scatter'))}
      </section>
    </aside>
  </main>
  <footer>
    <span class="local">${t('local')}</span>
    <span id="dimensions"></span>
    <div class="spacer"></div>
    <button id="checks">${icon('CircleCheck')}${t('verified')}</button>
  </footer>
  <dialog aria-labelledby="dialog-title">
    <div class="row"><h2 id="dialog-title"></h2>${button('close','X',t('close'))}</div>
    <div id="dialog-body"></div>
  </dialog>
  <div id="toast" role="status" hidden></div>`
}
