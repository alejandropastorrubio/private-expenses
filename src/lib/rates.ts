import { useSyncExternalStore } from 'react'
import { db, type CachedRate } from './db'
import { todayLondon } from './dates'

// ECB reference rates via Frankfurter. Only the date is sent — never an amount.
const API = 'https://api.frankfurter.dev/v1'
const RECHECK_MS = 60 * 60 * 1000

let latest: CachedRate | null = null
const listeners = new Set<() => void>()

function setLatest(r: CachedRate) {
  if (latest && r.rateDate < latest.rateDate) return
  latest = r
  for (const l of listeners) l()
}

export async function initRates() {
  for (const r of await (await db()).getAll('rates')) setLatest(r)
}

export const latestRate = () => latest?.rate ?? null

export function useLatestRate() {
  return useSyncExternalStore((l) => {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, latestRate)
}

/** GBP→EUR rate for a date: cached if final or recently checked, otherwise fetched. */
export async function getRate(date: string): Promise<CachedRate | null> {
  const store = await db()
  const cached = await store.get('rates', date)
  if (cached && (cached.final || Date.now() - Date.parse(cached.fetchedAt) < RECHECK_MS)) {
    return cached
  }
  if (!navigator.onLine) return cached ?? null
  try {
    const res = await fetch(`${API}/${date}?base=GBP&symbols=EUR`, {
      signal: AbortSignal.timeout(5000),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!res.ok) return cached ?? null
    const body = (await res.json()) as { date?: unknown; rates?: { EUR?: unknown } }
    const rate = body.rates?.EUR
    if (typeof rate !== 'number' || !(rate > 0) || typeof body.date !== 'string') {
      return cached ?? null
    }
    // Today's ECB rate is published ~16:00 CET; until then we get yesterday's (provisional).
    const rec: CachedRate = {
      date,
      rateDate: body.date,
      rate,
      final: body.date === date || date < todayLondon(),
      fetchedAt: new Date().toISOString(),
    }
    await store.put('rates', rec)
    setLatest(rec)
    return rec
  } catch {
    return cached ?? null
  }
}
