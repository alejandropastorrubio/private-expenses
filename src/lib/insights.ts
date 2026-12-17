import { START_DATE } from './config'
import { addDays, weekStart } from './dates'
import type { CategoryId, Expense } from './types'
import type { Currency } from './totals'

export type Period = 'week' | 'month' | '30d' | 'stay'

export const PERIODS: { id: Period; label: string }[] = [
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'stay', label: 'Whole stay' },
]
export const PERIOD_IDS = PERIODS.map((p) => p.id)

export function periodRange(p: Period, today: string) {
  const start =
    p === 'week'
      ? weekStart(today)
      : p === 'month'
        ? `${today.slice(0, 8)}01`
        : p === '30d'
          ? addDays(today, -29)
          : START_DATE
  return { start, end: today }
}

/** Inclusive list of dates from start to end. */
export function dateRange(start: string, end: string) {
  const out: string[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
  return out
}

/** Amount in the chosen currency (minor units). Unknown EUR counts as 0 and marks totals approximate. */
export const amountIn = (e: Expense, cur: Currency) =>
  cur === 'GBP' ? e.gbpPence : (e.eurCents ?? 0)

export function byCategory(list: Expense[], cur: Currency) {
  const m = new Map<CategoryId, number>()
  for (const e of list) m.set(e.category, (m.get(e.category) ?? 0) + amountIn(e, cur))
  return [...m.entries()]
    .map(([id, value]) => ({ id, value }))
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value)
}

export function byDay(list: Expense[], start: string, end: string, cur: Currency) {
  const m = new Map<string, number>()
  for (const e of list) m.set(e.date, (m.get(e.date) ?? 0) + amountIn(e, cur))
  return dateRange(start, end).map((date) => ({ date, value: m.get(date) ?? 0 }))
}

export function byWeek(list: Expense[], start: string, end: string, cur: Currency) {
  const m = new Map<string, number>()
  for (const e of list) {
    const w = weekStart(e.date)
    m.set(w, (m.get(w) ?? 0) + amountIn(e, cur))
  }
  const out: { week: string; value: number }[] = []
  for (let w = weekStart(start); w <= end; w = addDays(w, 7)) out.push({ week: w, value: m.get(w) ?? 0 })
  return out
}

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** Average spend per weekday; days without expenses count as zero. */
export function byWeekday(list: Expense[], start: string, end: string, cur: Currency) {
  const sums = new Array(7).fill(0)
  const days = new Array(7).fill(0)
  const dow = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7
  for (const d of dateRange(start, end)) days[dow(d)]++
  for (const e of list) sums[dow(e.date)] += amountIn(e, cur)
  return WEEKDAYS.map((label, i) => ({
    label,
    total: sums[i],
    days: days[i],
    avg: days[i] ? Math.round(sums[i] / days[i]) : 0,
  }))
}
