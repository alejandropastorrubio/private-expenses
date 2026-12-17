import { useSyncExternalStore } from 'react'
import {
  deriveKek,
  fromB64,
  fromB64Url,
  newDataKey,
  newRecoveryKey,
  parseRecoveryKey,
  randomBytes,
  toB64,
  toB64Url,
  unwrapDataKey,
  wrapDataKey,
} from './crypto'
import { kvDel, kvGet, kvSet } from './db'
import { uuid } from './uuid'

/**
 * The vault holds the data key, wrapped (encrypted) once per unlock method:
 *  - passkey: key-encryption key derived from the passkey's PRF output (fingerprint)
 *  - recovery: key-encryption key derived from the printed recovery key
 * The data key itself is never stored or uploaded in readable form.
 */
export type Wrap = {
  id: string
  kind: 'passkey' | 'recovery'
  credentialId?: string // base64url, passkeys only
  prfSalt?: string // base64, PRF input, passkeys only
  salt: string // HKDF salt
  iv: string
  wrapped: string
  createdAt: string
}

export type VaultMeta = { vaultId: string; wraps: Wrap[]; createdAt: string; updatedAt: string }

type Status = 'loading' | 'none' | 'locked' | 'unlocked'

const AUTO_LOCK = ['5', '60', '1440', 'never'] as const
export type AutoLock = (typeof AUTO_LOCK)[number]
export const AUTO_LOCK_OPTIONS: { id: AutoLock; label: string }[] = [
  { id: '5', label: 'After 5 minutes' },
  { id: '60', label: 'After 1 hour' },
  { id: '1440', label: 'After 1 day' },
  { id: 'never', label: 'Never on this device' },
]

let status: Status = 'loading'
let meta: VaultMeta | null = null
let key: CryptoKey | null = null
let lastActivity = Date.now()
const listeners = new Set<() => void>()
const unlockHooks = new Set<(k: CryptoKey) => Promise<void> | void>()
const lockHooks = new Set<() => void>()

let snapshot: { status: Status; meta: VaultMeta | null } = { status, meta }
function emit() {
  snapshot = { status, meta }
  for (const l of listeners) l()
}

export function useVault() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => {
        listeners.delete(l)
      }
    },
    () => snapshot,
  )
}

export const onUnlock = (fn: (k: CryptoKey) => Promise<void> | void) => unlockHooks.add(fn)
export const onLock = (fn: () => void) => lockHooks.add(fn)

export function getKey() {
  if (!key) throw new Error('Vault is locked')
  return key
}
export const getMeta = () => meta
export const isUnlocked = () => key != null

/* ---------- auto-lock ---------- */

export function getAutoLock(): AutoLock {
  try {
    const v = localStorage.getItem('pref:autoLock')
    if (v && (AUTO_LOCK as readonly string[]).includes(v)) return v as AutoLock
  } catch {
    /* ignore */
  }
  return '5'
}

export async function setAutoLock(v: AutoLock) {
  try {
    localStorage.setItem('pref:autoLock', v)
  } catch {
    /* ignore */
  }
  await persistSession()
}

const timeoutMs = () => {
  const v = getAutoLock()
  return v === 'never' ? null : Number(v) * 60_000
}

type Session = { key: CryptoKey; expiresAt: number | null }

/** Keeps the (non-extractable) key on this device until the auto-lock time passes. */
async function persistSession() {
  if (!key) return
  const t = timeoutMs()
  await kvSet('session', { key, expiresAt: t == null ? null : Date.now() + t } satisfies Session)
}

function startAutoLockWatch() {
  const touch = () => {
    lastActivity = Date.now()
  }
  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, touch, { passive: true })
  document.addEventListener('visibilitychange', () => {
    if (status !== 'unlocked') return
    if (document.visibilityState === 'hidden') void persistSession()
    else checkIdle()
  })
  setInterval(checkIdle, 30_000)
}

function checkIdle() {
  const t = timeoutMs()
  if (status === 'unlocked' && t != null && Date.now() - lastActivity > t) lock()
}

/* ---------- lifecycle ---------- */

export async function initVault() {
  meta = (await kvGet<VaultMeta>('vault')) ?? null
  if (!meta) {
    status = 'none'
  } else {
    const s = await kvGet<Session>('session')
    if (s && (s.expiresAt == null || s.expiresAt > Date.now())) await setUnlocked(s.key)
    else {
      status = 'locked'
      await kvDel('session') // expired while the app was closed
    }
  }
  startAutoLockWatch()
  emit()
}

async function setUnlocked(k: CryptoKey) {
  key = k
  lastActivity = Date.now()
  for (const h of unlockHooks) await h(k)
  status = 'unlocked'
  await persistSession()
  emit()
}

export function lock() {
  key = null
  status = meta ? 'locked' : 'none'
  void kvDel('session')
  for (const h of lockHooks) h()
  emit()
}

const metaListeners = new Set<(m: VaultMeta) => void>()
/** Called after local changes to the vault description (for upload). */
export const onMetaChange = (fn: (m: VaultMeta) => void) => metaListeners.add(fn)

async function saveMeta(m: VaultMeta, notify = true) {
  meta = notify ? { ...m, updatedAt: new Date().toISOString() } : m
  await kvSet('vault', meta)
  emit()
  if (notify) for (const l of metaListeners) l(meta)
}

/** Switches to another vault (from the server or a backup); it must then be unlocked. */
export async function adoptMeta(m: VaultMeta) {
  if (meta?.vaultId === m.vaultId) return replaceMeta(m)
  key = null
  await kvDel('session')
  await saveMeta(m, false)
  status = 'locked'
  for (const h of lockHooks) h()
  emit()
}

/** Newer description of the same vault (e.g. a passkey added on another device). */
export async function replaceMeta(m: VaultMeta) {
  if (!meta || meta.vaultId !== m.vaultId || m.updatedAt <= meta.updatedAt) return
  await saveMeta(m, false)
}

/* ---------- create ---------- */

let setupKey: CryptoKey | null = null // extractable copy, only during first setup

/**
 * Prepares a new vault and returns its recovery key (shown once, never stored). Nothing is saved
 * until `confirm`, so closing the app before writing the key down can't leave a vault nobody can open.
 */
export async function createVault() {
  const dataKey = await newDataKey()
  const recovery = newRecoveryKey()
  const salt = randomBytes(32)
  const kek = await deriveKek(parseRecoveryKey(recovery)!, salt)
  const w = await wrapDataKey(dataKey, kek)
  const m: VaultMeta = {
    vaultId: uuid(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    wraps: [{ id: uuid(), kind: 'recovery', salt: toB64(salt), ...w, createdAt: new Date().toISOString() }],
  }
  // Re-import as non-extractable for everyday use.
  const usable = await unwrapDataKey(w, kek)
  const confirm = async () => {
    setupKey = dataKey
    await saveMeta(m)
    await setUnlocked(usable)
  }
  return { recovery, confirm }
}

export const finishSetup = () => {
  setupKey = null
}

/* ---------- passkeys (WebAuthn PRF) ---------- */

export const passkeysAvailable = () =>
  window.isSecureContext && typeof PublicKeyCredential !== 'undefined'

type PrfResults = { prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } } }

async function prfGet(wraps: Wrap[]) {
  const evalByCredential = Object.fromEntries(
    wraps.map((w) => [w.credentialId!, { first: fromB64(w.prfSalt!) }]),
  )
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(32),
      allowCredentials: wraps.map((w) => ({ type: 'public-key', id: fromB64Url(w.credentialId!) })),
      userVerification: 'required',
      extensions: { prf: { evalByCredential } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null
  if (!cred) throw new Error('Cancelled')
  const out = (cred.getClientExtensionResults() as PrfResults).prf?.results?.first
  if (!out) throw new Error('This passkey cannot unlock (no PRF support)')
  return { credentialId: toB64Url(cred.rawId), out }
}

/**
 * Registers a passkey on this device and wraps the data key with it.
 * Needs the extractable key: available during setup, otherwise via the recovery key.
 */
export async function addPasskey(recoveryKey?: string) {
  if (!meta) throw new Error('No vault')
  let dataKey = setupKey
  if (!dataKey) {
    if (!recoveryKey) throw new Error('Recovery key required')
    dataKey = await unwrapWithRecovery(recoveryKey, true)
  }
  const prfSalt = randomBytes(32)
  const cred = (await navigator.credentials.create({
    publicKey: {
      rp: { name: 'Expenses' },
      user: { id: randomBytes(16), name: 'Expenses tracker', displayName: 'Expenses tracker' },
      challenge: randomBytes(32),
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      extensions: { prf: { eval: { first: prfSalt } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null
  if (!cred) throw new Error('Cancelled')
  const ext = (cred.getClientExtensionResults() as PrfResults).prf
  if (!ext?.enabled && !ext?.results?.first) throw new Error('This device’s passkeys can’t unlock data (no PRF support)')
  const credentialId = toB64Url(cred.rawId)
  const draft: Wrap = { id: uuid(), kind: 'passkey', credentialId, prfSalt: toB64(prfSalt), salt: '', iv: '', wrapped: '', createdAt: new Date().toISOString() }
  // Some authenticators only return the PRF output on authentication, so ask once more if needed.
  const out = ext.results?.first ?? (await prfGet([draft])).out
  const salt = randomBytes(32)
  const w = await wrapDataKey(dataKey, await deriveKek(out, salt))
  await saveMeta({ ...meta, wraps: [...meta.wraps, { ...draft, salt: toB64(salt), ...w }] })
}

export async function unlockWithPasskey() {
  const passkeys = meta?.wraps.filter((w) => w.kind === 'passkey') ?? []
  if (!passkeys.length) throw new Error('No passkey set up')
  const { credentialId, out } = await prfGet(passkeys)
  const w = passkeys.find((p) => p.credentialId === credentialId)
  if (!w) throw new Error('Unknown passkey')
  await setUnlocked(await unwrapDataKey(w, await deriveKek(out, fromB64(w.salt))))
}

async function unwrapWithRecovery(recoveryKey: string, extractable = false) {
  const bytes = parseRecoveryKey(recoveryKey)
  if (!bytes) throw new Error('That doesn’t look like a recovery key')
  const w = meta?.wraps.find((x) => x.kind === 'recovery')
  if (!w) throw new Error('No recovery key set up')
  try {
    return await unwrapDataKey(w, await deriveKek(bytes, fromB64(w.salt)), extractable)
  } catch {
    throw new Error('Wrong recovery key')
  }
}

export async function unlockWithRecovery(recoveryKey: string) {
  await setUnlocked(await unwrapWithRecovery(recoveryKey))
}

/** Prepares a new recovery key. The current one keeps working until `confirm`. */
export async function rotateRecoveryKey(currentRecoveryKey: string) {
  if (!meta) throw new Error('No vault')
  const dataKey = await unwrapWithRecovery(currentRecoveryKey, true)
  const recovery = newRecoveryKey()
  const salt = randomBytes(32)
  const w = await wrapDataKey(dataKey, await deriveKek(parseRecoveryKey(recovery)!, salt))
  const confirm = async () => {
    if (!meta) throw new Error('No vault')
    const wraps = meta.wraps.filter((x) => x.kind !== 'recovery')
    wraps.push({ id: uuid(), kind: 'recovery', salt: toB64(salt), ...w, createdAt: new Date().toISOString() })
    await saveMeta({ ...meta, wraps })
  }
  return { recovery, confirm }
}

export async function removePasskey(wrapId: string) {
  if (!meta) return
  await saveMeta({ ...meta, wraps: meta.wraps.filter((w) => w.id !== wrapId) })
}
