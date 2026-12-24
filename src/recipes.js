// All distances are metres. The first color is the primary prompt-editable color.
export const presets = {
  cottage: {
    match: /木屋|房|小屋|建筑|屋顶|屋子|\b(house|hut|cabin|cottage|building|roof)\b/,
    height: 5.2, shape: [25, 58, 42, 'pitch', '°'],
    colors: ['#d45b32','#ffdaa0','#78442e','#428357'],
    labels: ['roof', 'plaster', 'timber', 'needles'],
    seed: 24816,
  },
  pine: {
    match: /松|杉|针叶|\b(pines?|spruce|fir|evergreen|conifer)\b/,
    height: 6.5, shape: [3, 8, 5, 'tiers', ''],
    colors: ['#409263','#20483b','#97563b','#96b95b'],
    labels: ['needles', 'shade', 'trunk', 'shrubs'],
    seed: 8152,
  },
  rock: {
    match: /岩|石块|石头|巨石|\b(rocks?|stones?|boulders?)\b/,
    height: 1.8, shape: [1, 9, 5, 'rocks', ''],
    colors: ['#9097a3','#555667','#87aa42','#627f33'],
    labels: ['stone', 'bedrock', 'moss', 'grass'],
    seed: 6190,
  },
  tower: {
    match: /塔|城堡|\b(tower|watchtower|castle|turret)\b/,
    height: 10, shape: [1, 5, 3, 'storeys', ''],
    colors: ['#477bb1','#bdb8ab','#706572','#ca5034'],
    labels: ['roof', 'stone', 'trim', 'flag'],
    seed: 91842,
  },
  maple: {
    match: /枫|阔叶|橡树|\b(maple|oak|deciduous)\b/,
    height: 5.8, shape: [3, 10, 7, 'branches', ''],
    colors: ['#ee7a22','#b63721','#794433','#ffbf36'],
    labels: ['leaves', 'shade', 'trunk', 'light'],
    seed: 7205,
  },
  crystal: {
    match: /水晶|晶|宝石|\b(crystals?|gems?|amethyst)\b/,
    height: 2.4, shape: [2, 12, 7, 'shards', ''],
    colors: ['#9350e7','#523385','#edb3ff','#62617d'],
    labels: ['gem', 'root', 'tip', 'stone'],
    seed: 49351,
  },
}

export const limits = {
  seed: [0, 999999999, 1],
  height: [0.5, 20, 0.1],
  width: [55, 160, 1],
  detail: [0, 2, 1],
  scatter: [0, 100, 1],
}

export function recipe(type, overrides = {}) {
  if (typeof type !== 'string' || !Object.hasOwn(presets, type)) throw Error('Unknown preset')
  const p = presets[type]
  const config = {
    type, seed: p.seed, height: p.height, width: 100, shape: p.shape[2],
    detail: 1, base: true, scatter: 65, colors: [...p.colors],
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (!Object.hasOwn(config, key)) throw Error('Unknown parameter: ' + key)
    if (key === 'type') {
      if (value !== type) throw Error('Mismatched preset')
    } else if (key === 'base') {
      if (typeof value !== 'boolean') throw Error('Invalid base')
    } else if (key === 'colors') {
      if (!Array.isArray(value) || value.length !== 4 ||
          !value.every(c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))) throw Error('Invalid palette')
    } else {
      const [min, max, step = 1] = key === 'shape' ? p.shape.slice(0, 2) : limits[key]
      if (!Number.isFinite(value) || value < min || value > max ||
        Math.abs(value / step - Math.round(value / step)) > 1e-6) throw Error('Invalid ' + key)
    }
    config[key] = value
  }
  return config
}

const paints = [
  [/橘红|赤陶|terracotta/, '#d45b32'], [/粉|pink/, '#ed88aa'], [/红|\bred\b/, '#c63832'],
  [/橙|橘|orange/, '#f28a34'], [/黄|金色|yellow|gold/, '#f1b633'], [/紫|purple|violet/, '#9350e7'],
  [/蓝|\bblue\b/, '#477bb1'], [/绿|green/, '#409263'], [/白|雪|white|snow/, '#e2eef6'],
  [/黑|black/, '#393447'], [/青色|teal|cyan/, '#32b3b0'],
]

// Local and intentionally limited. Prefer the main subject over a tree in its scenery.
export function parsePrompt(text) {
  const simplified = {
    樹:'树', 楓:'枫', 種:'种', 藍:'蓝', 紅:'红', 黃:'黄', 綠:'绿', 體:'体',
    細:'细', 簡:'简', 無:'无', 寬:'宽', 雲:'云', 寶:'宝', 塊:'块', 頭:'头', 頂:'顶', 針:'针',
    葉:'叶', 獨:'独', 壯:'壮', 長:'长', 築:'筑', 間:'间', 單:'单',
  }
  const s = Array.from(text.toLowerCase().trim(), ch => simplified[ch] ?? ch).join('').replaceAll('公尺', '米')
  let type = ['tower','cottage','crystal','maple','pine','rock'].find(k => presets[k].match.test(s))
  if (!type && /树|\btrees?\b/.test(s)) type = 'pine'
  if (!type) return null
  const c = recipe(type)
  const color = paints.find(([rx]) => rx.test(s))
  if (color) c.colors[0] = color[1]
  const height = s.match(/(\d+(?:\.\d+)?)\s*(?:米|m\b|met(er|re)s?\b)/)
  if (height) c.height = Math.max(0.5, Math.min(20, Math.round(Number(height[1]) * 10) / 10))
  else if (/高大|巨大|很高|tall|giant|large/.test(s)) c.height *= 1.5
  else if (/迷你|矮|微型|tiny|small|short/.test(s)) c.height *= 0.6
  c.height = Math.round(c.height * 10) / 10
  if (/宽|粗壮|wide|broad/.test(s)) c.width = 135
  if (/窄|细长|narrow|slim/.test(s)) c.width = 72
  if (/无底座|不要底座|独立|(?:no|without) (?:a )?base|standalone/.test(s)) c.base = false
  if (/精细|高精|detailed|high detail/.test(s)) c.detail = 2
  if (/简约|简单|低精|simple|low detail/.test(s)) c.detail = 0
  const seed = s.match(/(?:seed|种子)\s*[:=：#]?\s*(\d{1,9})(?!\d)/)
  if (seed) c.seed = Number(seed[1])
  return c
}
