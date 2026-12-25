import { recipe } from './recipes.js'

export const savedLimit = 500
export const backupKiB = 256

// recipe() supplies the defaults and fixed field order. Hex color case is cosmetic.
export function recipeKey(config) {
  return JSON.stringify({...config, colors: config.colors.map(c => c.toLowerCase())})
}

// File I/O must finish before taking the cross-tab write lock.
export async function readBackup(file) {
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

  const recipes = []
  for (const [index, row] of rows.entries()) {
    try {
      recipes.push(recipe(row?.type, row))
    } catch {
      return {error: 'backupBadRow', index: index + 1}
    }
  }
  return {recipes}
}

// Compare against the collection at commit time, not when the file was chosen.
export function mergeBackup(saved, recipes) {
  const seen = new Set(saved.map(recipeKey))
  const additions = []
  for (const config of recipes) {
    const key = recipeKey(config)
    if (seen.has(key)) continue
    seen.add(key)
    additions.push(config)
  }
  const added = additions.length
  if (added && saved.length + added > savedLimit) return {error: 'savedLimit'}
  return {items: added ? saved.concat(additions) : saved, added, skipped: recipes.length - added}
}

// For callers working with a fixed collection.
export async function restoreBackup(file, saved) {
  const data = await readBackup(file)
  return data.error ? data : mergeBackup(saved, data.recipes)
}

// In Chromium a lock can change hands before the next renderer sees the
// previous localStorage write. An add/remove changes the array's length.
// Use a recent length mismatch as a signal to wait, never as recipe identity.
// The marker expires so clearing localStorage separately cannot block saves.
const retry = Symbol('waiting for storage')
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

function transaction(db, key, commit, since) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('writers', 'readwrite')
    const store = tx.objectStore('writers')
    const request = store.get(key)
    let result
    tx.onabort = () => reject(tx.error)
    tx.oncomplete = () => resolve(result)
    request.onsuccess = () => {
      try {
        const previous = request.result
        const source = localStorage.getItem(key)
        if (previous && previous.time >= since && previous.size !== source?.length) {
          result = retry
          return
        }
        result = commit()
        const next = localStorage.getItem(key)
        if (source !== next) store.put({size: next.length, time: Date.now()}, key)
      } catch (error) {
        tx.abort()
        reject(error)
      }
    }
  })
}

function openWriters(key) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(key, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('writers')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

export function withWriter(key, commit) {
  // A conflicting marker must not age out while this write waits or retries.
  const since = Date.now() - 100
  const locks = navigator.locks
  const run = async () => {
    let db
    try {
      db = await openWriters(key)
    } catch (error) {
      // IndexedDB can be disabled independently. Stay inside the Web Lock
      // through the next storage delivery turn and verify the write.
      if (!locks) throw error
      const result = commit()
      const expected = localStorage.getItem(key)
      await pause(16)
      return expected === localStorage.getItem(key) ? result : {error: 'storageError'}
    }
    try {
      for (const delay of [0, 8, 24, 80]) {
        if (delay) await pause(delay)
        const result = await transaction(db, key, commit, since)
        if (result !== retry) return result
      }
      return {error: 'storageError'}
    } finally {
      db.close()
    }
  }
  return locks ? locks.request(key, run) : run()
}
