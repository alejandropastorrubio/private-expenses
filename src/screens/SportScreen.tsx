import { useMemo, useState } from 'react'
import { ClubSheet } from '../components/ClubSheet'
import { CurrencyToggle } from '../components/CurrencyToggle'
import { EditSheet } from '../components/EditSheet'
import { PaymentSheet } from '../components/PaymentSheet'
import { SessionSheet } from '../components/SessionSheet'
import { addDays, dayLabel, nowTimeLondon, todayLondon } from '../lib/dates'
import { fmtEUR, fmtGBP } from '../lib/money'
import { usePref } from '../lib/prefs'
import { clubStats, isActiveOn, perSession } from '../lib/sport'
import {
  addRecords,
  setDeleted,
  useClubs,
  useExpenses,
  useSessions,
  type ClubItem,
  type ExpenseItem,
  type SessionItem,
} from '../lib/store'
import { showToast } from '../lib/toast'
import { CURRENCIES, fmtIn, total, type Currency } from '../lib/totals'

type Sheet =
  | { kind: 'club'; club: ClubItem | null }
  | { kind: 'payment'; club: ClubItem }
  | { kind: 'session'; session: SessionItem }
  | { kind: 'expense'; expense: ExpenseItem }
  | null

const shortDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' })
const fmtShort = (d: string) => shortDate.format(new Date(`${d}T00:00:00Z`))
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function SportScreen() {
  const clubs = useClubs()
  const sessions = useSessions()
  const expenses = useExpenses()
  const [cur, setCur] = usePref('currency', CURRENCIES)
  const today = todayLondon()
  const [date, setDate] = useState(today)
  const [sheet, setSheet] = useState<Sheet>(null)

  const stats = useMemo(
    () => clubs.map((c) => clubStats(c, expenses, sessions, today)),
    [clubs, expenses, sessions, today],
  )
  const clubById = new Map(clubs.map((c) => [c.id, c]))
  const active = clubs.filter((c) => isActiveOn(c, date))
  const daySessions = sessions.filter((s) => s.date === date && clubById.has(s.clubId))

  const allPaid = total(stats.flatMap((s) => s.payments))
  const allSessions = stats.reduce((n, s) => n + s.sessions, 0)

  async function log(club: ClubItem) {
    const time = date === today ? nowTimeLondon() : '18:00'
    const [id] = await addRecords([{ type: 'session', clubId: club.id, date, time }])
    navigator.vibrate?.(15)
    const s = stats.find((x) => x.club.id === club.id)
    const n = (s?.sessions ?? 0) + 1
    const each = s && s.paid.gbp ? ` · now ${fmtGBP(Math.round(s.paid.gbp / n))} each` : ''
    showToast({
      message: `${club.emoji} Session ${n}${date !== today ? ` · ${dayLabel(date)}` : ''}${each}`,
      actionLabel: 'Undo',
      onAction: () => void setDeleted(id, true),
    })
  }

  return (
    <section className="sport" aria-label="Sport">
      {clubs.length === 0 ? (
        <article className="panel prompt">
          <h3>Join your first society</h3>
          <p className="muted small">
            Add a society or club, link what you paid for it, and log each session with one tap. You'll see what
            every session really cost you — e.g. £100 course ÷ 10 sessions = £10 each.
          </p>
          <button type="button" className="btn primary" onClick={() => setSheet({ kind: 'club', club: null })}>
            + Add society
          </button>
        </article>
      ) : (
        <>
          <div className="day-nav">
            <button type="button" className="btn icon" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
              ‹
            </button>
            <div className="day-nav-label">
              <strong>{dayLabel(date)}</strong>
              <span className="muted small">{active.length ? 'Tap to log a session' : ' '}</span>
            </div>
            <button
              type="button"
              className="btn icon"
              aria-label="Next day"
              disabled={date >= today}
              onClick={() => setDate(addDays(date, 1))}
            >
              ›
            </button>
          </div>

          {active.length > 0 ? (
            <div className="modes" role="group" aria-label="Log a session">
              {active.map((c) => {
                const n = daySessions.filter((s) => s.clubId === c.id).length
                return (
                  <button key={c.id} type="button" className="mode big club-btn" onClick={() => void log(c)}>
                    <span className="emo" aria-hidden="true">
                      {c.emoji}
                    </span>
                    <span className="club-name">{c.name}</span>
                    {n > 0 && <span className="badge">×{n}</span>}
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="muted small center">No society membership on this day.</p>
          )}

          {daySessions.length > 0 && (
            <article className="panel">
              <h3 className="panel-head">
                <span>{dayLabel(date)}</span>
                <span className="muted small">{plural(daySessions.length, 'session')}</span>
              </h3>
              <ul className="trip-list">
                {daySessions.map((s) => {
                  const c = clubById.get(s.clubId)!
                  return (
                    <li key={s.id}>
                      <button type="button" className="item" onClick={() => setSheet({ kind: 'session', session: s })}>
                        <span className="emo" aria-hidden="true">
                          {c.emoji}
                        </span>
                        <span className="item-text">
                          <span className="item-title">{c.name}</span>
                          <span className="muted small">{s.time}</span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </article>
          )}

          <div className="toolbar sport-head">
            <h2>Your societies</h2>
            <CurrencyToggle cur={cur} setCur={setCur} />
          </div>

          <div className="summary">
            <div className="card">
              <div className="muted small">Paid</div>
              <div className="big">{fmtIn(cur, allPaid)}</div>
            </div>
            <div className="card">
              <div className="muted small">Sessions</div>
              <div className="big">{allSessions}</div>
            </div>
            <div className="card">
              <div className="muted small">Per session</div>
              <div className="big">{allSessions ? fmtIn(cur, perSession(allPaid, allSessions)) : '—'}</div>
            </div>
          </div>

          {stats.map((s) => (
            <article key={s.club.id} className="panel club">
              <div className="club-head">
                <span className="emo" aria-hidden="true">
                  {s.club.emoji}
                </span>
                <span className="item-text">
                  <span className="item-title">{s.club.name}</span>
                  <span className="muted small">
                    {fmtShort(s.club.start)} – {fmtShort(s.club.end)}
                    {s.ended ? ' · ended' : ''}
                  </span>
                </span>
                <span className="club-price">
                  <strong>{s.perSession ? fmtIn(cur, s.perSession) : '—'}</strong>
                  <span className="muted small">{s.ended ? 'final / session' : 'per session'}</span>
                </span>
              </div>

              <p className="small club-line">
                {fmtIn(cur, s.paid)} paid · {plural(s.sessions, 'session')}
              </p>
              {s.projected && (
                <p className="muted small club-line">
                  At this pace: ~{plural(s.projected.sessions, 'session')} by {fmtShort(s.club.end)} →{' '}
                  <strong>{fmtIn(cur, s.projected.perSession)}</strong> each
                </p>
              )}
              {s.payments.length === 0 && (
                <p className="muted small club-line">
                  No payments linked yet. Add one here, or link an expense from its edit screen.
                </p>
              )}

              {s.payments.length > 0 && (
                <ul className="payment-list">
                  {s.payments.map((e) => (
                    <li key={e.id}>
                      <button type="button" className="payment-row" onClick={() => setSheet({ kind: 'expense', expense: e })}>
                        <span className="muted">{fmtShort(e.date)}</span>
                        <span className="payment-note">{e.note || e.merchant || 'Payment'}</span>
                        <span className="payment-amt">{amountIn(cur, e)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="actions">
                <button type="button" className="link" onClick={() => setSheet({ kind: 'payment', club: s.club })}>
                  + Payment
                </button>
                <span className="spacer" />
                <button type="button" className="link" onClick={() => setSheet({ kind: 'club', club: s.club })}>
                  Edit
                </button>
              </div>
            </article>
          ))}

          <button type="button" className="btn add-club" onClick={() => setSheet({ kind: 'club', club: null })}>
            + Add society
          </button>
          <p className="muted small note">
            Cost per session = everything linked to the society ÷ sessions logged. The projection assumes you keep the
            same pace until the membership ends.
          </p>
        </>
      )}

      {sheet?.kind === 'club' && <ClubSheet club={sheet.club} onDone={() => setSheet(null)} />}
      {sheet?.kind === 'payment' && <PaymentSheet club={sheet.club} onDone={() => setSheet(null)} />}
      {sheet?.kind === 'session' && <SessionSheet session={sheet.session} onDone={() => setSheet(null)} />}
      {sheet?.kind === 'expense' && <EditSheet expense={sheet.expense} onDone={() => setSheet(null)} />}
    </section>
  )
}

const amountIn = (cur: Currency, e: ExpenseItem) =>
  cur === 'GBP' ? fmtGBP(e.gbpPence) : e.eurCents == null ? '€ —' : `${e.eurExact ? '' : '≈ '}${fmtEUR(e.eurCents)}`
