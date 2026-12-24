import { recipe } from './recipes.js'

export const savedLimit = 500
export const backupKiB = 256

// recipe() supplies the defaults and fixed field order. Hex color case is cosmetic.
export function recipeKey(config) {
  return JSON.stringify({...config, colors: config.colors.map(c => c.toLowerCase())})
}

// Stage the entire merge before the caller makes a single storage write. Only
// return diagnostics we can show without echoing local filenames or JSON.
export async function restoreBackup(file, saved) {
  if (file.size > backupKiB * 1024) return {error: 'backupTooLarge'}
  let rows
  try {
    const text = new TextDecoder('utf-8', {fatal: true}).decode(await file.arrayBuffer())
    rows = JSON.parse(text)
  } catch {
    return {error: 'backupInvalid'}
  }
  if (!Array.isArray(rows) || !rows.length) return {error: 'backupInvalid'}
  if (rows.length > savedLimit) return {error: 'backupTooMany'}

  const seen = new Set(saved.map(recipeKey))
  const additions = []
  for (const [index, row] of rows.entries()) {
    let config
    try {
      config = recipe(row?.type, row)
    } catch {
      return {error: 'backupBadRow', index: index + 1}
    }
    const key = recipeKey(config)
    if (seen.has(key)) continue
    seen.add(key)
    additions.push(config)
  }
  const added = additions.length
  if (added && saved.length + added > savedLimit) return {error: 'savedLimit'}
  return {items: saved.concat(additions), added, skipped: rows.length - added}
}
