import { db, type StoredRow } from './db'
import { todayLondon } from './dates'
import { applyRemote, decryptRow, recordCount } from './store'
import { adoptMeta, getMeta, isUnlocked, type VaultMeta } from './vault'

type Backup = {
  format: 'expenses-tracker-backup'
  version: 1
  createdAt: string
  meta: VaultMeta
  rows: Omit<StoredRow, 'dirty'>[]
}

const LAST_KEY = 'pref:lastBackup'

export function lastBackup(): string | null {
  try {
    return localStorage.getItem(LAST_KEY)
  } catch {
    return null
  }
}

/** Downloads every record still encrypted, plus the wrapped keys. Useless without a passkey or the recovery key. */
export async function downloadBackup() {
  const meta = getMeta()
  if (!meta) throw new Error('Nothing to back up yet')
  const rows = (await (await db()).getAll('records'))
    .filter((r) => r.ct !== undefined)
    .map(({ id, updatedAt, deleted, ct }) => ({ id, updatedAt, deleted, ct }))
  const backup: Backup = { format: 'expenses-tracker-backup', version: 1, createdAt: new Date().toISOString(), meta, rows }
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `expenses-backup-${todayLondon()}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  try {
    localStorage.setItem(LAST_KEY, backup.createdAt)
  } catch {
    /* ignore */
  }
}

/**
 * Restores a backup file. Same vault: merges (newest version of each record wins).
 * Empty device: switches to the backup's vault, which then unlocks with its recovery key or passkey.
 */
export async function restoreBackup(file: File) {
  let b: Backup
  try {
    b = JSON.parse(await file.text()) as Backup
  } catch {
    throw new Error('This is not a backup file')
  }
  if (b?.format !== 'expenses-tracker-backup' || !b.meta?.vaultId || !Array.isArray(b.rows))
    throw new Error('This is not a backup file')

  const store = await db()
  const local = getMeta()
  if (local && local.vaultId !== b.meta.vaultId) {
    if ((await store.count('records')) > 0 || recordCount() > 0)
      throw new Error('This backup belongs to a different vault. Restore it on an empty device.')
  }
  if (!local || local.vaultId !== b.meta.vaultId) await adoptMeta(b.meta)

  const tx = store.transaction('records', 'readwrite')
  const changed: StoredRow[] = []
  for (const r of b.rows) {
    if (typeof r.id !== 'string' || typeof r.ct !== 'string') continue
    const cur = await tx.store.get(r.id)
    if (cur && cur.updatedAt >= r.updatedAt) continue
    const row: StoredRow = { id: r.id, updatedAt: r.updatedAt, deleted: !!r.deleted, ct: r.ct, dirty: 1 }
    await tx.store.put(row)
    changed.push(row)
  }
  await tx.done
  if (isUnlocked()) {
    const dec = []
    for (const r of changed) {
      try {
        dec.push(await decryptRow(r))
      } catch {
        /* not decryptable with this key */
      }
    }
    applyRemote(dec)
  }
  return changed.length
}
