import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

export type CachedRate = {
  date: string // requested date
  rateDate: string // ECB date the rate belongs to (weekends → previous business day)
  rate: number // 1 GBP = rate EUR
  final: boolean
  fetchedAt: string
}

export type DayWeather = {
  date: string
  precipMm: number
  code: number // WMO weather code
  tmax: number
  final: boolean // past days don't change any more
  fetchedAt: string
}

/** A record as stored on the device and on the server: only `ct` holds readable data, encrypted. */
export type StoredRow = {
  id: string
  updatedAt: string
  deleted: boolean
  ct: string // AES-GCM ciphertext of the record data (base64)
  dirty: 0 | 1 // 1 = changed locally, not yet uploaded
}

interface Schema extends DBSchema {
  records: { key: string; value: StoredRow }
  kv: { key: string; value: unknown }
  rates: { key: string; value: CachedRate }
  weather: { key: string; value: DayWeather }
}

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null

export function db() {
  dbPromise ??= openDB<Schema>('expenses-tracker', 3, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        d.createObjectStore('records', { keyPath: 'id' })
        d.createObjectStore('rates', { keyPath: 'date' })
      }
      if (oldVersion < 2) d.createObjectStore('weather', { keyPath: 'date' })
      if (oldVersion < 3) d.createObjectStore('kv')
    },
  })
  return dbPromise
}

export async function kvGet<T>(key: string) {
  return (await (await db()).get('kv', key)) as T | undefined
}

export async function kvSet(key: string, value: unknown) {
  await (await db()).put('kv', value, key)
}

export async function kvDel(key: string) {
  await (await db()).delete('kv', key)
}
