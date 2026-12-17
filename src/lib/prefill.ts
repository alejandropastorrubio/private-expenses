import { parseBankNotification } from './bankNotification'
import { nowTimeLondon, todayLondon } from './dates'
import { showToast } from './toast'

/** A card payment waiting on the Add screen; date/time = when the notification arrived. */
export type Prefill = { gbpPence: number; eurCents: number | null; merchant?: string; date: string; time: string }

// Written by public/share-target.js (service worker) when text is shared to the app.
const SHARE_CACHE = 'share-inbox'
const SHARE_KEY = '/__shared'

let pending: Prefill | null = null

/**
 * Takes text shared to the app (the bank notification, via Expenses Capture) out of the
 * device-only inbox, deletes it there, and keeps the parsed payment until the expense is saved.
 */
export async function capturePrefill(): Promise<Prefill | null> {
  if (!('caches' in self)) return null
  let shared: { text: string; at: number } | undefined
  try {
    const cache = await caches.open(SHARE_CACHE)
    const res = await cache.match(SHARE_KEY)
    if (!res) return null
    await cache.delete(SHARE_KEY)
    shared = (await res.json()) as { text: string; at: number }
  } catch {
    return null
  }
  const r = parseBankNotification(shared.text)
  if (!r.ok) {
    showToast({ message: r.reason }, 8000)
    return null
  }
  const at = new Date(shared.at)
  pending = { ...r.payment, date: todayLondon(at), time: nowTimeLondon(at) }
  return pending
}

export const pendingPrefill = () => pending

export function clearPrefill() {
  pending = null
}
