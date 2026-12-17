import { useSyncExternalStore } from 'react'
import { decryptJson, encryptJson } from './crypto'
import { db, type StoredRow } from './db'
import { nextStamp } from './stamp'
import type { Club, Expense, RecordData, RecordRow, Session, Trip } from './types'
import { uuid } from './uuid'
import { getKey, onLock, onUnlock } from './vault'

export type ExpenseItem = Expense & { id: string; updatedAt: string }
export type TripItem = Trip & { id: string; updatedAt: string }
export type ClubItem = Club & { id: string; updatedAt: string }
export type SessionItem = Session & { id: string; updatedAt: string }

// Decrypted records live only in memory while the vault is unlocked.
let rows = new Map<string, RecordRow>()
let expenses: ExpenseItem[] = []
let trips: TripItem[] = []
let clubs: ClubItem[] = []
let sessions: SessionItem[] = []
const listeners = new Set<() => void>()
const writeListeners = new Set<() => void>()

/** Notified after local writes (used to schedule an upload). */
export const onLocalWrite = (fn: () => void) => writeListeners.add(fn)

const newestFirst = (
  a: { date: string; time: string; updatedAt: string },
  b: { date: string; time: string; updatedAt: string },
) => (b.date + b.time).localeCompare(a.date + a.time) || b.updatedAt.localeCompare(a.updatedAt)

function emit() {
  const e: ExpenseItem[] = []
  const t: TripItem[] = []
  const c: ClubItem[] = []
  const s: SessionItem[] = []
  for (const r of rows.values()) {
    if (r.deleted) continue
    const meta = { id: r.id, updatedAt: r.updatedAt }
    if (r.data.type === 'expense') e.push({ ...r.data, ...meta })
    else if (r.data.type === 'trip') t.push({ ...r.data, ...meta })
    else if (r.data.type === 'club') c.push({ ...r.data, ...meta })
    else if (r.data.type === 'session') s.push({ ...r.data, ...meta })
  }
  expenses = e.sort(newestFirst)
  trips = t.sort(newestFirst)
  clubs = c.sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name))
  sessions = s.sort(newestFirst)
  for (const l of listeners) l()
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const getExpenses = () => expenses
export const getTrips = () => trips
export const getClubs = () => clubs
export const getSessions = () => sessions
export const recordCount = () => rows.size

export function useExpenses() {
  return useSyncExternalStore(subscribe, getExpenses)
}

export function useTrips() {
  return useSyncExternalStore(subscribe, getTrips)
}

export function useClubs() {
  return useSyncExternalStore(subscribe, getClubs)
}

export function useSessions() {
  return useSyncExternalStore(subscribe, getSessions)
}

export const encryptRow = async (r: RecordRow, dirty: 0 | 1): Promise<StoredRow> => ({
  id: r.id,
  updatedAt: r.updatedAt,
  deleted: r.deleted,
  ct: await encryptJson(getKey(), r.id, r.data),
  dirty,
})

export const decryptRow = async (r: StoredRow, key = getKey()): Promise<RecordRow> => ({
  id: r.id,
  updatedAt: r.updatedAt,
  deleted: r.deleted,
  data: await decryptJson<RecordData>(key, r.id, r.ct),
})

/** Decrypts everything on unlock; encrypts rows left in plain form by the first version of the app. */
onUnlock(async (key) => {
  const store = (await db()).transaction('records').store
  const all = (await store.getAll()) as (StoredRow | (RecordRow & { ct?: undefined }))[]
  const next = new Map<string, RecordRow>()
  const legacy: StoredRow[] = []
  for (const r of all) {
    if (r.ct === undefined) {
      const plain = r as RecordRow
      next.set(plain.id, plain)
      legacy.push({ id: plain.id, updatedAt: plain.updatedAt, deleted: plain.deleted, ct: await encryptJson(key, plain.id, plain.data), dirty: 1 })
    } else {
      try {
        next.set(r.id, await decryptRow(r as StoredRow, key))
      } catch {
        console.warn('Skipping a record that could not be decrypted', r.id)
      }
    }
  }
  if (legacy.length) {
    const tx = (await db()).transaction('records', 'readwrite')
    await Promise.all([...legacy.map((r) => tx.store.put(r)), tx.done])
  }
  rows = next
  emit()
})

onLock(() => {
  rows = new Map()
  emit()
})

async function putAll(list: RecordRow[]) {
  const enc = await Promise.all(list.map((r) => encryptRow(r, 1)))
  const tx = (await db()).transaction('records', 'readwrite')
  await Promise.all([...enc.map((r) => tx.store.put(r)), tx.done])
  for (const r of list) rows.set(r.id, r)
  emit()
  for (const l of writeListeners) l()
}

/** Remote changes already written to IndexedDB by the sync; updates memory only. */
export function applyRemote(list: RecordRow[]) {
  if (!list.length) return
  for (const r of list) rows.set(r.id, r)
  emit()
}

/** Adds records in one transaction; returns their ids. */
export async function addRecords(data: RecordData[]) {
  const now = new Date().toISOString()
  const list = data.map((d) => ({ id: uuid(), updatedAt: now, deleted: false, data: d }))
  await putAll(list)
  return list.map((r) => r.id)
}

export async function addExpense(e: Expense) {
  const [id] = await addRecords([e])
  return id
}

async function modify<T extends RecordData>(
  id: string,
  type: T['type'],
  fn: (current: T) => Partial<T> | null,
  automatic = false,
) {
  const row = rows.get(id)
  if (!row || row.data.type !== type) return
  const patch = fn(row.data as T)
  if (!patch) return
  await putAll([{ ...row, updatedAt: nextStamp(row.updatedAt, automatic), data: { ...row.data, ...patch } as T }])
}

/** Applies `fn` to the current version of the expense; return null to skip. `automatic`: see nextStamp. */
export const modifyExpense = (id: string, fn: (current: Expense) => Partial<Expense> | null, automatic = false) =>
  modify<Expense>(id, 'expense', fn, automatic)

export const modifyTrip = (id: string, fn: (current: Trip) => Partial<Trip> | null) =>
  modify<Trip>(id, 'trip', fn)

export const modifyClub = (id: string, fn: (current: Club) => Partial<Club> | null) =>
  modify<Club>(id, 'club', fn)

export const modifySession = (id: string, fn: (current: Session) => Partial<Session> | null) =>
  modify<Session>(id, 'session', fn)

export async function setDeleted(ids: string | string[], deleted: boolean) {
  const list = (Array.isArray(ids) ? ids : [ids])
    .map((id) => rows.get(id))
    .filter((r): r is RecordRow => !!r && r.deleted !== deleted)
    .map((r) => ({ ...r, updatedAt: nextStamp(r.updatedAt), deleted }))
  if (list.length) await putAll(list)
}
