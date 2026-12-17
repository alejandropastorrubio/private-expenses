import { useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { db, kvGet, kvSet, type StoredRow } from './db'
import { applyRemote, decryptRow, onLocalWrite, recordCount } from './store'
import { adoptMeta, getMeta, isUnlocked, onMetaChange, onUnlock, replaceMeta, useVault, type VaultMeta } from './vault'

// Supabase stores only ciphertext. Row Level Security limits every row to its owner with 2FA (aal2).
const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined
const KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined
export const syncConfigured = !!(URL && KEY)

export type SyncState = {
  phase: 'off' | 'signed-out' | 'needs-2fa' | 'idle' | 'syncing' | 'error' | 'vault-mismatch'
  email?: string
  lastSync?: string
  error?: string
}

let state: SyncState = { phase: syncConfigured ? 'signed-out' : 'off' }
const listeners = new Set<() => void>()
function set(p: Partial<SyncState>) {
  state = { ...state, ...p }
  for (const l of listeners) l()
}
export function useSync() {
  useVault() // re-render on lock/unlock too
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => {
        listeners.delete(l)
      }
    },
    () => state,
  )
}

let client: SupabaseClient | null = null
export async function supabase() {
  if (!syncConfigured) throw new Error('Sync is not configured')
  if (!client) {
    const { createClient } = await import('@supabase/supabase-js')
    client = createClient(URL!, KEY!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  }
  return client
}

/* ---------- auth ---------- */

export async function refreshAuthState() {
  if (!syncConfigured) return
  const sb = await supabase()
  const { data } = await sb.auth.getSession()
  if (!data.session) return set({ phase: 'signed-out', email: undefined })
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
  if (aal?.currentLevel !== 'aal2') return set({ phase: 'needs-2fa', email: data.session.user.email })
  if (state.phase === 'signed-out' || state.phase === 'needs-2fa' || state.phase === 'off')
    set({ phase: 'idle', email: data.session.user.email })
  void syncNow()
}

/** Step 1: email + password (from the password manager). Sign-ups are disabled: only the owner exists. */
export async function signIn(email: string, password: string) {
  const sb = await supabase()
  const { error } = await sb.auth.signInWithPassword({ email, password })
  if (error) throw error
  await refreshAuthState()
}

/** Step 2: authenticator app. Returns QR data when the user has no verified factor yet. */
export async function startTotp() {
  const sb = await supabase()
  const { data, error } = await sb.auth.mfa.listFactors()
  if (error) throw error
  const verified = data.totp[0]
  if (verified) return { factorId: verified.id, qr: null, secret: null }
  // Clean up abandoned enrolments so a new QR code can be created.
  for (const f of data.all.filter((f) => f.factor_type === 'totp' && f.status !== 'verified'))
    await sb.auth.mfa.unenroll({ factorId: f.id })
  const { data: en, error: e2 } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Expenses' })
  if (e2) throw e2
  return { factorId: en.id, qr: en.totp.qr_code, secret: en.totp.secret }
}

export async function verifyTotp(factorId: string, code: string) {
  const sb = await supabase()
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: code.trim() })
  if (error) throw error
  await refreshAuthState()
}

export async function signOut() {
  const sb = await supabase()
  await sb.auth.signOut()
  await kvSet('syncCursor', null)
  set({ phase: 'signed-out', email: undefined, lastSync: undefined })
}

/* ---------- vault description ---------- */

type VaultRow = { meta: VaultMeta }

/** Makes sure this device and the server use the same vault. Returns false on a mismatch. */
async function syncVault(sb: SupabaseClient) {
  const local = getMeta()
  const { data, error } = await sb.from('vault').select('meta').maybeSingle<VaultRow>()
  if (error) throw error
  const upload = async (m: VaultMeta) => {
    const { error: e } = await sb.from('vault').upsert({ meta: m }, { onConflict: 'user_id' })
    if (e) throw e
  }
  if (!data) {
    if (local) await upload(local)
    return true
  }
  const remote = data.meta
  if (!local) {
    await adoptMeta(remote)
    return true
  }
  if (remote.vaultId !== local.vaultId) {
    // A fresh device with nothing in it simply switches to the existing vault.
    const rows = await (await db()).count('records')
    if (rows === 0 && recordCount() === 0) {
      await adoptMeta(remote)
      return true
    }
    set({ phase: 'vault-mismatch' })
    return false
  }
  if (remote.updatedAt > local.updatedAt) await replaceMeta(remote)
  else if (local.updatedAt > remote.updatedAt) await upload(local)
  return true
}

/* ---------- records ---------- */

type ServerRow = {
  id: string
  ciphertext: string
  deleted: boolean
  client_updated_at: string
  updated_at: string
}

let running: Promise<void> | null = null
let again = false

export function syncNow(): Promise<void> {
  if (!syncConfigured || !navigator.onLine) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    try {
      do {
        again = false
        await syncOnce()
      } while (again)
    } finally {
      running = null
    }
  })()
  return running
}

async function syncOnce() {
  if (state.phase !== 'idle' && state.phase !== 'error' && state.phase !== 'syncing') return
  const sb = await supabase()
  set({ phase: 'syncing', error: undefined })
  try {
    if (!(await syncVault(sb))) return
    if (!getMeta()) return set({ phase: 'idle' })
    await push(sb)
    await pull(sb)
    set({ phase: 'idle', lastSync: new Date().toISOString() })
  } catch (e) {
    set({ phase: 'error', error: e instanceof Error ? e.message : String(e) })
  }
}

async function push(sb: SupabaseClient) {
  const store = await db()
  const dirty = (await store.getAll('records')).filter((r) => r.dirty === 1 && r.ct !== undefined)
  for (let i = 0; i < dirty.length; i += 200) {
    const batch = dirty.slice(i, i + 200)
    const { error } = await sb.from('records').upsert(
      batch.map((r) => ({ id: r.id, ciphertext: r.ct, deleted: r.deleted, client_updated_at: r.updatedAt })),
      { onConflict: 'id' },
    )
    if (error) throw error
    // Mark clean only if nothing changed locally while uploading.
    const tx = store.transaction('records', 'readwrite')
    for (const r of batch) {
      const cur = await tx.store.get(r.id)
      if (cur && cur.updatedAt === r.updatedAt) await tx.store.put({ ...cur, dirty: 0 })
    }
    await tx.done
  }
}

async function pull(sb: SupabaseClient) {
  const store = await db()
  let cursor = (await kvGet<string | null>('syncCursor')) ?? '1970-01-01T00:00:00Z'
  // Re-read the last minute: a transaction can commit after a later timestamp was already seen.
  cursor = new Date(Math.max(0, Date.parse(cursor) - 60_000)).toISOString()
  for (;;) {
    const { data, error } = await sb
      .from('records')
      .select('id,ciphertext,deleted,client_updated_at,updated_at')
      .gte('updated_at', cursor)
      .order('updated_at')
      .limit(500)
    if (error) throw error
    const rows = (data ?? []) as ServerRow[]
    const changed: StoredRow[] = []
    const tx = store.transaction('records', 'readwrite')
    for (const r of rows) {
      const local = await tx.store.get(r.id)
      if (local && (local.updatedAt > r.client_updated_at || (local.dirty === 1 && local.updatedAt === r.client_updated_at))) continue
      if (local && local.updatedAt === r.client_updated_at && local.ct === r.ciphertext) continue
      const row: StoredRow = { id: r.id, updatedAt: r.client_updated_at, deleted: r.deleted, ct: r.ciphertext, dirty: 0 }
      await tx.store.put(row)
      changed.push(row)
    }
    await tx.done
    if (isUnlocked() && changed.length) {
      const decrypted = []
      for (const r of changed) {
        try {
          decrypted.push(await decryptRow(r))
        } catch {
          /* locked or foreign row: it stays encrypted on disk and is decrypted at next unlock */
        }
      }
      applyRemote(decrypted)
    }
    if (rows.length) cursor = rows[rows.length - 1].updated_at
    await kvSet('syncCursor', cursor)
    if (rows.length < 500) break
  }
}

/* ---------- wiring ---------- */

let pushTimer: ReturnType<typeof setTimeout> | undefined
function schedule(ms = 1500) {
  clearTimeout(pushTimer)
  pushTimer = setTimeout(() => void syncNow(), ms)
}

export function startSync() {
  if (!syncConfigured) return
  onLocalWrite(() => schedule())
  onMetaChange(() => schedule(0))
  onUnlock(() => {
    schedule(0)
  })
  window.addEventListener('online', () => schedule(0))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') schedule(0)
  })
  setInterval(() => document.visibilityState === 'visible' && schedule(0), 120_000)
  void refreshAuthState().catch((e) => set({ phase: 'error', error: String(e) }))
}
