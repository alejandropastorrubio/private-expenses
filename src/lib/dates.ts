const TZ = 'Europe/London'

const dateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const dayFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})
const dayYearFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

const shortFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' })

/** YYYY-MM-DD in London (now, or at a given moment). */
export const todayLondon = (at = new Date()) => dateFmt.format(at)
/** HH:mm in London (now, or at a given moment). */
export const nowTimeLondon = (at = new Date()) => timeFmt.format(at)

// Plain dates are handled as UTC midnight so DST never shifts them.
const toUtc = (date: string) => new Date(`${date}T00:00:00Z`)
const fromUtc = (d: Date) => d.toISOString().slice(0, 10)

export function addDays(date: string, n: number) {
  const d = toUtc(date)
  d.setUTCDate(d.getUTCDate() + n)
  return fromUtc(d)
}

/** Monday of the week containing `date`. */
export function weekStart(date: string) {
  const dow = toUtc(date).getUTCDay() // 0 = Sunday
  return addDays(date, -((dow + 6) % 7))
}

/** "1 Oct" */
export const shortDate = (date: string) => shortFmt.format(toUtc(date))

export function dayLabel(date: string) {
  const today = todayLondon()
  if (date === today) return 'Today'
  if (date === addDays(today, -1)) return 'Yesterday'
  const d = toUtc(date)
  return (date.slice(0, 4) === today.slice(0, 4) ? dayFmt : dayYearFmt).format(d)
}
