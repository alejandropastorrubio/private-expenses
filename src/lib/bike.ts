import { addDays } from './dates'
import { paygByDay, seasonPrice } from './fares'
import { dateRange } from './insights'
import type { DayWeather } from './db'
import type { ExpenseItem, TripItem } from './store'
import { RAINY_MM, STUDENT_DISCOUNT, TERMS } from './transportConfig'

export type Point = { date: string; bike: number; bus: number; tube: number }

export type TermRow = {
  name: string
  start: string
  end: string
  days: number
  elapsed: number
  tube: number // full-term pass prices
  bus: number
  fares: number // PAYG fares paid so far in this term (bike option)
}

const inTerm = (date: string) => TERMS.some((t) => date >= t.start && date <= t.end)

/**
 * Bike vs full bus pass vs full tube Travelcard, over term days only.
 * - Bike: Bike-category expenses (purchase, repairs) + PAYG fares of logged bus/tube trips on term days.
 * - Passes: student-priced season tickets per term, spread evenly over the term's days so far.
 */
export function compareBike(trips: TripItem[], expenses: ExpenseItem[], today: string) {
  const payg = paygByDay(trips.filter((t) => inTerm(t.date) && t.date <= today))
  const bikeSpend = expenses.filter((e) => e.category === 'bike' && e.date <= today)
  const firstStart = TERMS[0].start

  const terms: TermRow[] = TERMS.map((t) => {
    const days = dateRange(t.start, t.end).length
    const elapsed = today < t.start ? 0 : dateRange(t.start, today < t.end ? today : t.end).length
    let fares = 0
    for (const [d, c] of payg) if (d >= t.start && d <= t.end) fares += c
    return {
      ...t,
      days,
      elapsed,
      tube: seasonPrice('travelcard', t.start, t.end, STUDENT_DISCOUNT),
      bus: seasonPrice('bus', t.start, t.end, STUDENT_DISCOUNT),
      fares,
    }
  })

  // Cumulative lines from the first term start to today.
  const points: Point[] = []
  let bike = bikeSpend.filter((e) => e.date < firstStart).reduce((s, e) => s + e.gbpPence, 0)
  let bus = 0
  let tube = 0
  const end = today < TERMS[TERMS.length - 1].end ? today : TERMS[TERMS.length - 1].end
  for (const date of today < firstStart ? [] : dateRange(firstStart, end)) {
    bike += bikeSpend.filter((e) => e.date === date).reduce((s, e) => s + e.gbpPence, 0)
    bike += payg.get(date) ?? 0
    const term = terms.find((t) => date >= t.start && date <= t.end)
    if (term) {
      bus += term.bus / term.days
      tube += term.tube / term.days
    }
    points.push({ date, bike, bus: Math.round(bus), tube: Math.round(tube) })
  }

  const last = points[points.length - 1] ?? { bike, bus: 0, tube: 0 }
  const bikeBase = bikeSpend.reduce((s, e) => s + e.gbpPence, 0)
  const faresSoFar = terms.reduce((s, t) => s + t.fares, 0)
  const elapsedDays = terms.reduce((s, t) => s + t.elapsed, 0)
  const totalDays = terms.reduce((s, t) => s + t.days, 0)

  // Day since which the pass has cost at least as much as the bike (null = bike not ahead now).
  const aheadSince = (k: 'bus' | 'tube') => {
    let since: string | null = null
    for (let i = points.length - 1; i >= 0 && points[i][k] >= points[i].bike; i--) since = points[i].date
    return since
  }

  // At the current fare pace, first future term day where the pass overtakes the bike (null = never).
  const fareRate = elapsedDays ? faresSoFar / elapsedDays : 0
  const projectedEven = (k: 'bus' | 'tube') => {
    let b = last.bike
    let p = last[k]
    for (const t of terms) {
      const from = today < t.start ? t.start : addDays(today, 1)
      for (let d = from; d <= t.end; d = addDays(d, 1)) {
        b += fareRate
        p += t[k] / t.days
        if (p >= b) return d
      }
    }
    return null
  }

  return {
    points,
    terms,
    bikeBase,
    faresSoFar,
    now: last,
    bus: { aheadSince: aheadSince('bus'), projected: projectedEven('bus') },
    tube: { aheadSince: aheadSince('tube'), projected: projectedEven('tube') },
    projection: {
      bike: bikeBase + (elapsedDays ? Math.round((faresSoFar / elapsedDays) * totalDays) : 0),
      bus: terms.reduce((s, t) => s + t.bus, 0),
      tube: terms.reduce((s, t) => s + t.tube, 0),
    },
  }
}

/** Trip counts and weather split over term days up to today. */
export function tripStats(trips: TripItem[], weather: Map<string, DayWeather>, today: string) {
  const days = new Map<string, Set<string>>()
  const counts = { bike: 0, bus: 0, tube: 0 }
  for (const t of trips) {
    if (!inTerm(t.date) || t.date > today) continue
    counts[t.mode]++
    const s = days.get(t.date) ?? new Set<string>()
    s.add(t.mode)
    days.set(t.date, s)
  }
  let rainyBiked = 0
  let rainyTransit = 0
  let dryTransit = 0
  for (const [date, modes] of days) {
    const w = weather.get(date)
    if (!w) continue
    const transit = modes.has('bus') || modes.has('tube')
    if (w.precipMm >= RAINY_MM) {
      if (modes.has('bike')) rainyBiked++
      if (transit) rainyTransit++
    } else if (transit) dryTransit++
  }
  const total = counts.bike + counts.bus + counts.tube
  return { counts, total, bikeShare: total ? counts.bike / total : 0, rainyBiked, rainyTransit, dryTransit }
}
