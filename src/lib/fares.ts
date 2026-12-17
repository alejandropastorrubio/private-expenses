import { addDays, weekStart } from './dates'
import type { Trip } from './types'

/** Zones 1–2 adult contactless prices in pence. Each row overrides the previous from `from`. */
type Fares = {
  tubePeak: number
  tubeOffPeak: number
  bus: number
  dailyCap: number // tube + bus
  busDailyCap: number
  weeklyCap: number // Mon–Sun, tube + bus
  busWeeklyCap: number
  travelcard7Day: number
  travelcardMonthly: number
  busPass7Day: number
  busPassMonthly: number
}

const FARE_ROWS: { from: string; values: Partial<Fares> }[] = [
  // TfL "Adult rate prices 2026"; bus fares frozen until 1 Nov 2026 (GLA MD3517).
  {
    from: '2026-03-01',
    values: {
      tubePeak: 360,
      tubeOffPeak: 310,
      bus: 175,
      dailyCap: 890,
      busDailyCap: 525,
      weeklyCap: 4470,
      busWeeklyCap: 2470,
      travelcard7Day: 4470,
      travelcardMonthly: 17_170,
      busPass7Day: 2470,
      busPassMonthly: 9490,
    },
  },
  // Bus increase from 1 Nov 2026. Monthly pass = 3.84 × 7-day, rounded up to 10p (estimate).
  {
    from: '2026-11-01',
    values: { bus: 185, busDailyCap: 555, busWeeklyCap: 2610, busPass7Day: 2610, busPassMonthly: 10_030 },
  },
  // TODO: add the March 2027 fares when TfL publishes them.
]

export function faresOn(date: string): Fares {
  const out = {} as Fares
  for (const row of FARE_ROWS) if (row.from <= date) Object.assign(out, row.values)
  return out
}

/** England bank holidays (gov.uk); no peak fares on these days. */
const BANK_HOLIDAYS = new Set([
  '2026-04-03',
  '2026-04-06',
  '2026-05-04',
  '2026-05-25',
  '2026-08-31',
  '2026-12-25',
  '2026-12-28',
  '2027-01-01',
  '2027-03-26',
  '2027-03-29',
  '2027-05-03',
  '2027-05-31',
  '2027-08-30',
  '2027-12-27',
  '2027-12-28',
])

/** Tube peak: Mon–Fri (not bank holidays) 06:30–09:30 and 16:00–19:00. */
export function isPeak(date: string, time: string) {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay()
  if (dow === 0 || dow === 6 || BANK_HOLIDAYS.has(date)) return false
  return (time >= '06:30' && time < '09:30') || (time >= '16:00' && time < '19:00')
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

/** TfL day for a London date/time: before 04:30 belongs to the previous day. */
export const tflDay = (date: string, time: string) => (time < '04:30' ? addDays(date, -1) : date)
/** The opposite: London date of a time within a TfL day. */
export const calendarDay = (day: string, time: string) => (time < '04:30' ? addDays(day, 1) : day)

/** Minutes since the TfL day's midnight; times after the next midnight count as +24h. */
const tflMinutes = (time: string) => minutes(time) + (time < '04:30' ? 24 * 60 : 0)

export type PricedTrip<T extends Trip> = T & { fare: number; peak: boolean; hopper: boolean }

/**
 * Prices one TfL day of trips (any order): single fares with peak/off-peak and the bus Hopper
 * (unlimited buses within 60 min of the first touch), then the daily cap. Two buses in the same
 * minute are the two legs of a "Return", not a transfer: both pay.
 */
export function priceDay<T extends Trip>(dayTrips: T[]) {
  const sorted = [...dayTrips].sort((a, b) => tflMinutes(a.time) - tflMinutes(b.time))
  let hopperStart: number | null = null
  let lastBus: number | null = null
  let anyTube = false
  const priced: PricedTrip<T>[] = sorted.map((t) => {
    const f = faresOn(t.date)
    const m = tflMinutes(t.time)
    if (t.mode === 'tube') {
      anyTube = true
      const peak = isPeak(t.date, t.time)
      return { ...t, fare: peak ? f.tubePeak : f.tubeOffPeak, peak, hopper: false }
    }
    if (t.mode === 'bus') {
      const transfer = hopperStart != null && m !== lastBus && m - hopperStart < 60
      lastBus = m
      if (transfer) return { ...t, fare: 0, peak: false, hopper: true }
      hopperStart = m
      return { ...t, fare: f.bus, peak: false, hopper: false }
    }
    return { ...t, fare: 0, peak: false, hopper: false }
  })
  const raw = priced.reduce((s, t) => s + t.fare, 0)
  const f = faresOn(sorted[0]?.date ?? '2026-03-01')
  const cap = anyTube ? f.dailyCap : f.busDailyCap
  return { trips: priced, raw, total: Math.min(raw, cap), capped: raw > cap, anyTube }
}

/** Pay-as-you-go cost per TfL day after daily and Monday–Sunday weekly caps. */
export function paygByDay(trips: Trip[]) {
  const byDay = new Map<string, Trip[]>()
  for (const t of trips) {
    if (t.mode === 'bike') continue
    const list = byDay.get(t.date)
    if (list) list.push(t)
    else byDay.set(t.date, [t])
  }
  const out = new Map<string, number>()
  let week = ''
  let weekSpent = 0
  let weekTube = false
  for (const date of [...byDay.keys()].sort()) {
    if (weekStart(date) !== week) {
      week = weekStart(date)
      weekSpent = 0
      weekTube = false
    }
    const day = priceDay(byDay.get(date)!)
    weekTube ||= day.anyTube
    const f = faresOn(date)
    const cap = weekTube ? f.weeklyCap : f.busWeeklyCap
    const cost = Math.max(0, Math.min(day.total, cap - weekSpent))
    weekSpent += cost
    out.set(date, cost)
  }
  return out
}

const round10 = (p: number) => Math.round(p / 10) * 10

function addMonths(date: string, n: number) {
  const [y, m, d] = date.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1 + n, 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  first.setUTCDate(Math.min(d, last))
  return first.toISOString().slice(0, 10)
}

/**
 * Season ticket covering start..end (inclusive), bought on `start`.
 * ≥ 1 month: odd-period approximation = monthly × whole months + monthly/30 × extra days.
 * < 1 month: 7-day tickets.
 */
export function seasonPrice(kind: 'travelcard' | 'bus', start: string, end: string, discount: number) {
  const f = faresOn(start)
  const monthly = kind === 'travelcard' ? f.travelcardMonthly : f.busPassMonthly
  const week = kind === 'travelcard' ? f.travelcard7Day : f.busPass7Day
  let months = 0
  let cursor = start
  while (addDays(addMonths(cursor, 1), -1) <= end) {
    months++
    cursor = addMonths(cursor, 1)
  }
  const extraDays = cursor > end ? 0 : (Date.parse(end) - Date.parse(cursor)) / 86_400_000 + 1
  const adult =
    months === 0 ? Math.ceil(extraDays / 7) * week : round10(monthly * months + (monthly / 30) * extraDays)
  return round10(adult * (1 - discount))
}
