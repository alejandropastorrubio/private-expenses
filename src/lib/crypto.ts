// End-to-end encryption primitives. Everything uses the browser's WebCrypto; no crypto libraries.

const enc = new TextEncoder()
const dec = new TextDecoder()

/* ---------- encodings ---------- */

export function toB64(buf: ArrayBuffer | Uint8Array) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

export function fromB64(s: string) {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export const toB64Url = (buf: ArrayBuffer | Uint8Array) =>
  toB64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export const fromB64Url = (s: string) =>
  fromB64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))

const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no I, O, 0, 1 — easy to copy by hand

export const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n))

/* ---------- recovery key ---------- */

/** 20 random bytes (160 bits) shown as 8 groups of 4 characters. */
export function newRecoveryKey() {
  const bytes = randomBytes(20)
  let bits = ''
  for (const b of bytes) bits += b.toString(2).padStart(8, '0')
  let out = ''
  for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)]
  return out.match(/.{4}/g)!.join('-')
}

/** Parses a typed recovery key (case, spaces and dashes ignored). Null if malformed. */
export function parseRecoveryKey(input: string): Uint8Array<ArrayBuffer> | null {
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (s.length !== 32) return null
  let bits = ''
  for (const ch of s) {
    const v = B32.indexOf(ch)
    if (v < 0) return null
    bits += v.toString(2).padStart(5, '0')
  }
  const out = new Uint8Array(20)
  for (let i = 0; i < 20; i++) out[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2)
  return out
}

/* ---------- keys ---------- */

const GCM = { name: 'AES-GCM', length: 256 } as const

/** New random data key. Extractable only so it can be wrapped right after creation. */
export const newDataKey = () => crypto.subtle.generateKey(GCM, true, ['encrypt', 'decrypt'])

/** Key-encryption key from high-entropy material (passkey PRF output or recovery key). */
export async function deriveKek(material: BufferSource, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey('raw', material, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('expenses-tracker/kek/v1') },
    base,
    GCM,
    false,
    ['wrapKey', 'unwrapKey'],
  )
}

export async function wrapDataKey(dataKey: CryptoKey, kek: CryptoKey) {
  const iv = randomBytes(12)
  const wrapped = await crypto.subtle.wrapKey('raw', dataKey, kek, { name: 'AES-GCM', iv })
  return { iv: toB64(iv), wrapped: toB64(wrapped) }
}

/** Unwraps as a NON-extractable key: once unlocked, the raw key can't be read back out. */
export function unwrapDataKey(w: { iv: string; wrapped: string }, kek: CryptoKey, extractable = false) {
  return crypto.subtle.unwrapKey(
    'raw',
    fromB64(w.wrapped),
    kek,
    { name: 'AES-GCM', iv: fromB64(w.iv) },
    GCM,
    extractable,
    ['encrypt', 'decrypt'],
  )
}

/* ---------- records ---------- */

/** Pads with spaces (ignored by JSON.parse) so the size of a blob doesn't tell a bus trip from a Tube one. */
function padded(value: unknown) {
  const bytes = enc.encode(JSON.stringify(value))
  const out = new Uint8Array(Math.ceil(bytes.length / BLOCK) * BLOCK).fill(0x20)
  out.set(bytes)
  return out
}
const BLOCK = 256

/** AES-256-GCM, random 96-bit IV, record id as associated data (blobs can't be swapped). */
export async function encryptJson(key: CryptoKey, id: string, value: unknown) {
  const iv = randomBytes(12)
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: enc.encode(id) },
    key,
    padded(value),
  )
  const out = new Uint8Array(12 + ct.byteLength)
  out.set(iv)
  out.set(new Uint8Array(ct), 12)
  return toB64(out)
}

export async function decryptJson<T>(key: CryptoKey, id: string, blob: string): Promise<T> {
  const bytes = fromB64(blob)
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: enc.encode(id) },
    key,
    bytes.slice(12),
  )
  return JSON.parse(dec.decode(pt)) as T
}
