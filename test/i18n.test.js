import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { presets, parsePrompt } from '../src/recipes.js'
import { languages, messages, detectLanguage, exampleType, translate } from '../src/i18n.js'

test('all six locales contain the same non-empty keys, including every control and preset', async () => {
  const keys = Object.keys(messages.en).sort()
  assert.equal(Object.keys(languages).length, 6)
  for (const locale of Object.keys(languages)) {
    const strings = messages[locale]
    assert.deepEqual(Object.keys(strings).sort(), keys)
    for (const [key, text] of Object.entries(strings)) {
      assert.ok(text.trim().length)
      const placeholders = value => (value.match(/{[a-z]+}/g) ?? []).sort()
      assert.deepEqual(placeholders(text), placeholders(messages.en[key]), locale + '.' + key)
    }
    for (const [type,p] of Object.entries(presets)) {
      for (const key of [type, p.shape[3], ...p.labels]) assert.ok(strings[key])
      assert.equal(exampleType(strings[type + 'Example']), type)
      // Editing a translated example should not require an exact phrase match.
      assert.equal(parsePrompt(strings[type])?.type, type)
      assert.equal(parsePrompt(strings[type + 'Example'] + ' seed 9')?.type, type)
    }
  }
  for (const file of ['main','ui','library','turntable']) {
    const source = await readFile(new URL('../src/' + file + '.js', import.meta.url), 'utf8')
    for (const [,key] of source.matchAll(/(?:\b(?:t|libraryText)\(|error: )'([^']+)'/g)) assert.ok(messages.en[key], key)
  }
})

test('preference order, script priority, Chinese variants and English fallback', () => {
  for (const [tags, match] of [
    [[], 'en'], [['de-DE','fi'], 'en'], [['fr','es-MX','en'], 'es'],
    [['en-GB','zh-CN'], 'en'], [['ja-JP'], 'ja'], [['ko-KR'], 'ko'],
    [['zh'], 'zh-Hans'], [['zh-Hans-TW'], 'zh-Hans'], [['zh-CN'], 'zh-Hans'],
    [['zh-Hant-CN'], 'zh-Hant'], [['zh-TW'], 'zh-Hant'], [['zh-HK'], 'zh-Hant'],
    [['zh-MO'], 'zh-Hant'], [['zh-SG'], 'zh-Hans'], [['fr','zh_hAnt'], 'zh-Hant'],
  ]) assert.equal(detectLanguage(tags), match)
  assert.equal(detectLanguage(['ja-JP'], 'zh-Hant'), 'zh-Hant')
  assert.equal(detectLanguage(['ja-JP'], 'bad-value'), 'ja')
})

test('missing translation falls back to English', () => {
  const value = messages.ja.export
  try {
    delete messages.ja.export
    assert.equal(translate('ja','export'), messages.en.export)
    assert.equal(translate('unknown','export'), messages.en.export)
  } finally {
    messages.ja.export = value
  }
})
