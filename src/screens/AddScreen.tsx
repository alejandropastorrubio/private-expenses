import { useCallback, useEffect, useMemo, useState } from 'react'
import { Keypad } from '../components/Keypad'
import { CATEGORIES, category } from '../lib/categories'
import { addDays, dayLabel, nowTimeLondon, todayLondon } from '../lib/dates'
import { backfillEur, provisionalEur } from '../lib/eur'
import { applyKey, fmtEUR, fmtGBP, parseAmount, penceToInput } from '../lib/money'
import { clearPrefill, pendingPrefill } from '../lib/prefill'
import { useLatestRate } from '../lib/rates'
import { addExpense, setDeleted, useClubs, useExpenses, type ExpenseItem } from '../lib/store'
import { showToast } from '../lib/toast'
import type { CategoryId, Expense } from '../lib/types'

type Repeat = { category: CategoryId; gbpPence: number; merchant?: string; note?: string }

/** Most frequent identical expenses of the last 60 days (seen at least twice). */
function quickRepeats(expenses: ExpenseItem[], today: string): Repeat[] {
  const since = addDays(today, -60)
  const counts = new Map<string, { r: Repeat; n: number }>()
  for (const e of expenses) {
    if (e.date < since) break // sorted newest first
    const key = [e.category, e.gbpPence, e.merchant ?? '', e.note ?? ''].join('|')
    const hit = counts.get(key)
    if (hit) hit.n++
    else
      counts.set(key, {
        r: { category: e.category, gbpPence: e.gbpPence, merchant: e.merchant, note: e.note },
        n: 1,
      })
  }
  return [...counts.values()]
    .filter((c) => c.n >= 2)
    .sort((a, b) => b.n - a.n)
    .slice(0, 4)
    .map((c) => c.r)
}

export function AddScreen() {
  const expenses = useExpenses()
  const rate = useLatestRate()
  const today = todayLondon()

  const prefill = pendingPrefill()
  const [amount, setAmount] = useState(prefill ? penceToInput(prefill.gbpPence) : '')
  const [exactEur, setExactEur] = useState<number | null>(prefill?.eurCents ?? null)
  const [source, setSource] = useState<Expense['source']>(prefill ? 'auto' : 'manual')
  const [details, setDetails] = useState(false)
  const [merchant, setMerchant] = useState(prefill?.merchant ?? '')
  const [note, setNote] = useState('')
  // A captured payment keeps the moment its notification arrived (it may wait behind the lock).
  const [date, setDate] = useState(prefill && prefill.date !== today ? prefill.date : '') // '' = today
  const [time, setTime] = useState(prefill?.time ?? '') // '' = now
  const [nudge, setNudge] = useState(false)
  const [pickClub, setPickClub] = useState(false) // Sport tapped: ask which society
  const clubs = useClubs()

  const pence = parseAmount(amount)
  const todayTotal = expenses.filter((e) => e.date === today).reduce((s, e) => s + e.gbpPence, 0)
  const repeats = useMemo(() => quickRepeats(expenses, today), [expenses, today])
  // The automation can fire twice for one payment: point out a twin saved the same day.
  const twin =
    source === 'auto' && exactEur != null
      ? expenses.find((e) => e.date === (date || today) && e.gbpPence === pence && e.eurCents === exactEur)
      : undefined

  const press = useCallback((k: string) => {
    setAmount((s) => applyKey(s, k))
    setExactEur(null) // a typed amount no longer matches the bank's EUR figure
  }, [])

  // Physical keyboard on the computer.
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return
      if ((ev.target as HTMLElement).closest('input, textarea, select, dialog')) return
      if (ev.key === 'Escape') {
        setAmount('')
        setExactEur(null)
        return
      }
      const k = /^\d$/.test(ev.key)
        ? ev.key
        : ev.key === '.' || ev.key === ','
          ? '.'
          : ev.key === 'Backspace'
            ? 'back'
            : null
      if (k) {
        ev.preventDefault()
        press(k)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [press])

  function reset() {
    clearPrefill()
    setAmount('')
    setExactEur(null)
    setSource('manual')
    setMerchant('')
    setNote('')
    setDate('')
    setTime('')
    setDetails(false)
    setPickClub(false)
  }

  async function save(e: Expense) {
    const id = await addExpense(e)
    navigator.vibrate?.(15)
    const club = e.clubId ? clubs.find((c) => c.id === e.clubId) : undefined
    showToast({
      message: `Saved ${fmtGBP(e.gbpPence)} · ${club ? club.name : category(e.category).short}`,
      actionLabel: 'Undo',
      onAction: () => void setDeleted(id, true),
    })
    void backfillEur()
  }

  // Societies whose membership hasn't ended by the expense date (you can pay before joining).
  const openClubs = clubs.filter((c) => c.end >= (date || today))

  async function saveWith(cat: CategoryId, clubId?: string) {
    if (!pence) {
      setNudge(true)
      setTimeout(() => setNudge(false), 400)
      return
    }
    if (cat === 'sport' && !pickClub && openClubs.length > 0) {
      setPickClub(true)
      return
    }
    const exact = exactEur != null
    await save({
      type: 'expense',
      date: date || todayLondon(),
      time: time || nowTimeLondon(),
      gbpPence: pence,
      ...(exact
        ? { eurCents: exactEur, eurExact: true, eurRate: exactEur / pence, eurRateFinal: true }
        : provisionalEur(pence)),
      category: cat,
      merchant: merchant.trim() || undefined,
      note: note.trim() || undefined,
      source,
      clubId,
    })
    reset()
  }

  function saveRepeat(r: Repeat) {
    void save({
      type: 'expense',
      date: todayLondon(),
      time: nowTimeLondon(),
      gbpPence: r.gbpPence,
      ...provisionalEur(r.gbpPence),
      category: r.category,
      merchant: r.merchant,
      note: r.note,
      source: 'manual',
    })
  }

  const when = date && date !== today ? `${dayLabel(date)}${time ? `, ${time}` : ''}` : time ? `Today, ${time}` : 'Now'

  return (
    <section className="add" aria-label="Add expense">
      <header className="add-top">
        <span className="muted">Today · {fmtGBP(todayTotal)}</span>
        <button
          type="button"
          className="chip"
          aria-expanded={details}
          onClick={() => setDetails((d) => !d)}
        >
          {when} · {details ? 'hide' : 'details'}
        </button>
      </header>

      <div className={`amount${nudge ? ' nudge' : ''}`} aria-live="polite">
        <span className="cur">£</span>
        <span className={amount ? '' : 'placeholder'}>{amount || '0'}</span>
      </div>
      <div className="eur-line">
        {exactEur != null
          ? `${fmtEUR(exactEur)} · exact from bank${merchant && !details ? ` · ${merchant}` : ''}`
          : pence && rate
            ? `≈ ${fmtEUR(Math.round(pence * rate))}`
            : ' '}
      </div>
      {twin && (
        <div className="eur-line warn" role="status">
          Same payment already saved at {twin.time} · <button type="button" className="link" onClick={reset}>discard</button>
        </div>
      )}

      {details && (
        <div className="details">
          <input
            placeholder="Merchant (e.g. Pret)"
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
            maxLength={60}
          />
          <input
            placeholder="Note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
          />
          <div className="row-2">
            <input
              type="date"
              aria-label="Date"
              value={date || today}
              max={today}
              onChange={(e) => setDate(e.target.value)}
            />
            <input
              type="time"
              aria-label="Time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </div>
        </div>
      )}

      {repeats.length > 0 && !amount && (
        <div className="repeats" aria-label="Quick repeats">
          {repeats.map((r) => (
            <button
              key={[r.category, r.gbpPence, r.merchant, r.note].join('|')}
              type="button"
              className="chip"
              onClick={() => saveRepeat(r)}
            >
              {category(r.category).emoji} {fmtGBP(r.gbpPence)}
              {r.merchant || r.note ? ` ${r.merchant ?? r.note}` : ''}
            </button>
          ))}
        </div>
      )}

      {pickClub ? (
        <div className="club-pick">
          <div className="add-top">
            <span className="muted">Which society is this for?</span>
            <button type="button" className="chip" onClick={() => setPickClub(false)}>
              ‹ Back
            </button>
          </div>
          <div className="cats" role="group" aria-label="Save as Sport for a society">
            {openClubs.map((c) => (
              <button key={c.id} type="button" className="cat" onClick={() => void saveWith('sport', c.id)}>
                <span className="emo" aria-hidden="true">
                  {c.emoji}
                </span>
                <span className="cat-name">{c.name}</span>
              </button>
            ))}
            <button type="button" className="cat" onClick={() => void saveWith('sport')}>
              <span className="emo" aria-hidden="true">
                {category('sport').emoji}
              </span>
              None
            </button>
          </div>
        </div>
      ) : (
        <div className="cats" role="group" aria-label="Save with category">
          {CATEGORIES.map((c) => (
            <button key={c.id} type="button" className="cat" onClick={() => void saveWith(c.id)}>
              <span className="emo" aria-hidden="true">
                {c.emoji}
              </span>
              {c.short}
            </button>
          ))}
        </div>
      )}

      <Keypad onKey={press} />
    </section>
  )
}
