const FAV_KEY = 'bellykit:favorites'
const RECENT_KEY = 'bellykit:recent'
const STAGED_DB = 'bellykit'
const STAGED_STORE = 'staged'

export function readFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAV_KEY)
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
}

export function writeFavorites(slugs: string[]) {
  localStorage.setItem(FAV_KEY, JSON.stringify(slugs))
}

export function toggleFavorite(slug: string): string[] {
  const current = readFavorites()
  const next = current.includes(slug) ? current.filter((s) => s !== slug) : [slug, ...current]
  writeFavorites(next)
  return next
}

export function readRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
}

export function pushRecent(slug: string): string[] {
  const next = [slug, ...readRecent().filter((s) => s !== slug)].slice(0, 12)
  localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  return next
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(STAGED_DB, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STAGED_STORE)) db.createObjectStore(STAGED_STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export type StagedFile = {
  name: string
  type: string
  size: number
  blob: Blob
  detected: string
}

const HANDOFF_KEY = 'bellykit:handoff'

export function markHandoff() {
  sessionStorage.setItem(HANDOFF_KEY, '1')
}

export function consumeHandoff() {
  const ready = sessionStorage.getItem(HANDOFF_KEY) === '1'
  sessionStorage.removeItem(HANDOFF_KEY)
  return ready
}

export async function stageFile(file: StagedFile) {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STAGED_STORE, 'readwrite')
    tx.objectStore(STAGED_STORE).put(file, 'current')
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

export async function readStagedFile(): Promise<StagedFile | null> {
  const db = await openDb()
  const value = await new Promise<StagedFile | null>((resolve, reject) => {
    const tx = db.transaction(STAGED_STORE, 'readonly')
    const req = tx.objectStore(STAGED_STORE).get('current')
    req.onsuccess = () => resolve((req.result as StagedFile | undefined) ?? null)
    req.onerror = () => reject(req.error)
  })
  db.close()
  return value
}

export async function clearStagedFile() {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STAGED_STORE, 'readwrite')
    tx.objectStore(STAGED_STORE).delete('current')
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}
