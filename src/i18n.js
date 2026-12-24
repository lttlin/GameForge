import en from './locales/en.json' with { type: 'json' }
import zhHans from './locales/zh-Hans.json' with { type: 'json' }
import zhHant from './locales/zh-Hant.json' with { type: 'json' }
import ja from './locales/ja.json' with { type: 'json' }
import ko from './locales/ko.json' with { type: 'json' }
import es from './locales/es.json' with { type: 'json' }
import { presets } from './recipes.js'

export const languages = {
  en: 'English', 'zh-Hans': '简体中文', 'zh-Hant': '繁體中文',
  ja: '日本語', ko: '한국어', es: 'Español',
}
export const messages = { en, 'zh-Hans': zhHans, 'zh-Hant': zhHant, ja, ko, es }

export function detectLanguage(preferences = [], manual = null, fallback = '') {
  if (Object.hasOwn(languages, manual)) return manual
  for (const tag of [...preferences, fallback]) {
    if (typeof tag !== 'string') continue
    const [lang, ...parts] = tag.trim().toLowerCase().replaceAll('_', '-').split('-')
    if (lang === 'zh') {
      if (parts.includes('hant')) return 'zh-Hant'
      if (parts.includes('hans')) return 'zh-Hans'
      return parts.some(p => ['tw', 'hk', 'mo'].includes(p)) ? 'zh-Hant' : 'zh-Hans'
    }
    if (Object.hasOwn(languages, lang)) return lang
  }
  return 'en'
}

export const translate = (locale, key) => messages[locale]?.[key] || en[key] || key

// Translated built-in examples are complete commands. Free text is handled separately.
const examples = new Map()
for (const strings of Object.values(messages)) {
  for (const type of Object.keys(presets)) {
    const phrase = strings[type + 'Example']
    if (phrase) examples.set(phrase.toLowerCase(), type)
  }
}
export const exampleType = phrase => examples.get(phrase.trim().toLowerCase())
