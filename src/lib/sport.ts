import type { ClubItem, ExpenseItem, SessionItem } from './store'
import { total, type Total } from './totals'
import { TERMS } from './transportConfig'

/** Suggested emojis for a new society. */
export const CLUB_EMOJIS = ['🎾', '🏸', '⚽', '🏀', '🏐', '🏊', '🧗', '🥊', '🏃', '🧘', '🏋️', '🚣', '🤸', '♟️', '🎭', '🎵']

/** Default membership end: last day of the last term. */
export const DEFAULT_CLUB_END = TERMS[TERMS.length - 1].end

/** Projections need a few sessions and two weeks of history to mean anything. */
const MIN_SESSIONS = 2
const MIN_DAYS = 14

const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

/** Splits a total evenly over `n` sessions. */
export const perSession = (t: Total, n: number): Total => ({
  gbp: Math.round(t.gbp / n),
  eur: Math.round(t.eur / n),
  eurApprox: t.eurApprox,
})

export type ClubStats = {
  club: ClubItem
  payments: ExpenseItem[]
  paid: Total
  sessions: number
  perSession: Total | null // null = no sessions yet
  ended: boolean // membership over: perSession is the final price
  /** Where the cost per session ends up if the current pace continues until `club.end`. */
  projected: { sessions: number; perSession: Total } | null
}

export function clubStats(
  club: ClubItem,
  expenses: ExpenseItem[],
  sessions: SessionItem[],
  today: string,
): ClubStats {
  const payments = expenses.filter((e) => e.clubId === club.id)
  const paid = total(payments)
  const attended = sessions.filter((s) => s.clubId === club.id)
  const n = attended.length
  const ended = club.end < today

  let projected: ClubStats['projected'] = null
  const firstDay = attended.reduce((min, s) => (s.date < min ? s.date : min), club.start)
  const elapsed = daysBetween(firstDay, today) + 1
  const remaining = daysBetween(today, club.end)
  if (!ended && remaining > 0 && n >= MIN_SESSIONS && elapsed >= MIN_DAYS) {
    const projectedSessions = Math.round(n + (n / elapsed) * remaining)
    projected = { sessions: projectedSessions, perSession: perSession(paid, projectedSessions) }
  }

  return { club, payments, paid, sessions: n, perSession: n ? perSession(paid, n) : null, ended, projected }
}

export const isActiveOn = (club: ClubItem, date: string) => club.start <= date && date <= club.end
