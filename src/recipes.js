// All distances are metres. The first color is the primary prompt-editable color.
export const presets = {
  cottage: {
    match: /木屋|房|小屋|建筑|屋顶|屋子|コテージ|ログハウス|家屋|오두막|통나무집|전원주택|지붕|\b(house|hut|cabin|cottage|building|roof|caba[nñ]as?|casas?|casitas?|chozas?|tejados?)\b/,
    height: 5.2, shape: [25, 58, 42, 'pitch', '°'],
    colors: ['#d45b32','#ffdaa0','#78442e','#428357'],
    labels: ['roof', 'plaster', 'timber', 'needles'],
    seed: 24816,
  },
  pine: {
    match: /松|杉|针叶|マツ|トウヒ|モミの木|소나무|가문비|전나무|\b(pines?|spruce|fir|evergreen|conifer|pinos?|abetos?)\b/,
    height: 6.5, shape: [3, 8, 5, 'tiers', ''],
    colors: ['#409263','#20483b','#97563b','#96b95b'],
    labels: ['needles', 'shade', 'trunk', 'shrubs'],
    seed: 8152,
  },
  rock: {
    match: /岩|石块|石头|巨石|石ころ|바위|암석|돌멩이|\b(rocks?|stones?|boulders?|rocas?|piedras?|peñascos?)\b/,
    height: 1.8, shape: [1, 9, 5, 'rocks', ''],
    colors: ['#9097a3','#555667','#87aa42','#627f33'],
    labels: ['stone', 'bedrock', 'moss', 'grass'],
    seed: 6190,
  },
  tower: {
    match: /塔|城堡|タワー|お城|망루|탑|타워|\b(tower|watchtower|castle|turret|torres?|atalayas?|castillos?|torretas?)\b/,
    height: 10, shape: [1, 5, 3, 'storeys', ''],
    colors: ['#477bb1','#bdb8ab','#706572','#ca5034'],
    labels: ['roof', 'stone', 'trim', 'flag'],
    seed: 91842,
  },
  maple: {
    match: /枫|阔叶|橡树|カエデ|もみじ|モミジ|단풍|참나무|\b(maple|oak|deciduous|arces?|robles?)\b/,
    height: 5.8, shape: [3, 10, 7, 'branches', ''],
    colors: ['#ee7a22','#b63721','#794433','#ffbf36'],
    labels: ['leaves', 'shade', 'trunk', 'light'],
    seed: 7205,
  },
  crystal: {
    match: /水晶|晶|宝石|クリスタル|アメジスト|수정|보석|크리스털|크리스탈|\b(crystals?|gems?|amethyst|cristal(?:es)?|gemas?|amatistas?)\b/,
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
  [/橘红|赤陶|赤茶|テラコッタ|테라코타|terracotta|terracota/, '#d45b32'],
  [/粉|ピンク|桃色|분홍|핑크|\b(pink|rosas?|rosad[oa]s?)\b/, '#ed88aa'],
  [/红|赤い|赤の|赤色|레드|빨간|빨강|붉은|\b(red|roj[oa]s?)\b/, '#c63832'],
  [/橙|橘|オレンジ|주황|\b(orange|naranjas?|anaranjad[oa]s?)\b/, '#f28a34'],
  [/黄|金色|ゴールド|노란|노랑|금색|황금|\b(yellow|gold(?:en)?|amarill[oa]s?|dorad[oa]s?)\b/, '#f1b633'],
  [/紫|パープル|보라|자주색|\b(purple|violet|morad[oa]s?|violetas?|púrpuras?)\b/, '#9350e7'],
  [/蓝|青い|青の|ブルー|파란|파랑|푸른|청색|\b(blue|azul(?:es)?)\b/, '#477bb1'],
  [/绿|緑|グリーン|녹색|초록|\b(green|verdes?)\b/, '#409263'],
  [/白|雪|ホワイト|하얀|흰색|하양|\b(white|snow|blanc[oa]s?|nieve)\b/, '#e2eef6'],
  [/黑|黒|ブラック|검은|검정|\b(black|negr[oa]s?)\b/, '#393447'],
  [/青色|シアン|청록|\b(teal|cyan|cian|turquesa)\b/, '#32b3b0'],
]

// Local and intentionally limited. Prefer the main subject over a tree in its scenery.
export function parsePrompt(text) {
  const simplified = {
    樹:'树', 楓:'枫', 種:'种', 藍:'蓝', 紅:'红', 黃:'黄', 綠:'绿', 體:'体',
    細:'细', 簡:'简', 無:'无', 寬:'宽', 雲:'云', 寶:'宝', 塊:'块', 頭:'头', 頂:'顶', 針:'针',
    葉:'叶', 獨:'独', 壯:'壮', 長:'长', 築:'筑', 間:'间', 單:'单',
  }
  const normalized = text.normalize('NFKC').toLowerCase().trim()
  const s = Array.from(normalized, ch => simplified[ch] ?? ch).join('').replaceAll('公尺', '米')
  let type = ['tower','cottage','crystal','maple','pine','rock'].find(k => presets[k].match.test(s))
  if (!type && /树|나무|\b(trees?|árbol(?:es)?)\b/.test(s)) type = 'pine'
  if (!type) return null
  const c = recipe(type)
  const color = paints.find(([rx]) => rx.test(s))
  if (color) c.colors[0] = color[1]
  const height = s.match(/(\d+(?:[.,]\d+)?)\s*(?:米|メートル|미터|m\b|met(?:er|re|ro)s?\b)/)
  if (height) c.height = Math.max(0.5, Math.min(20, Math.round(Number(height[1].replace(',', '.')) * 10) / 10))
  else if (/高大|巨大|很高|高い|大きな|大きい|높은|거대한|키가 큰|\b(tall|giant|large|alt[oa]s?|gigantes?|grandes?)\b/.test(s)) c.height *= 1.5
  else if (/迷你|矮|微型|小さい|小さな|低い|ミニ|작은|낮은|미니|\b(tiny|small|short|pequeñ[oa]s?|baj[oa]s?)\b/.test(s)) c.height *= 0.6
  c.height = Math.round(c.height * 10) / 10
  if (/宽|粗壮|幅広|広い|넓은|넓게|\b(wide|broad|anch[oa]s?)\b/.test(s)) c.width = 135
  if (/窄|细长|狭い|좁은|가느다란|\b(narrow|slim|estrech[oa]s?|delgad[oa]s?)\b/.test(s) || normalized.includes('細い')) c.width = 72
  if (/无底座|不要底座|独立|(?:台座|土台|ベース)(?:なし|无し)|(?:받침대?|바닥|기단)\s*없(?:이|음|는)|(?:no|without) (?:a )?base|standalone|\bsin (?:una )?base\b/.test(s)) c.base = false
  if (/精细|高精|精密|緻密|高ディテール|정교|세밀|상세|고해상도|\b(detailed|high detail|detallad[oa]s?|alto detalle)\b/.test(s) || normalized.includes('細かい')) c.detail = 2
  if (/简约|简单|低精|シンプル|简素|간단|단순|\b(simples?|low detail|sencill[oa]s?|poco detalle)\b/.test(s) || normalized.includes('簡単')) c.detail = 0
  const seed = s.match(/(?:\bseed|\bsemilla|种子|シード(?:値)?|시드)\s*[:=：#]?\s*(\d{1,9})(?!\d)/)
  if (seed) c.seed = Number(seed[1])
  return c
}
