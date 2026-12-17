import { useMemo, useState } from 'react'
import { CurrencyToggle } from '../components/CurrencyToggle'
import { EditSheet } from '../components/EditSheet'
import { CATEGORIES, category } from '../lib/categories'
import { START_DATE } from '../lib/config'
import { downloadBackup, lastBackup } from '../lib/backup'
import { downloadCsv } from '../lib/csv'
import { addDays, dayLabel, shortDate, todayLondon, weekStart } from '../lib/dates'
import { fmtEUR, fmtGBP } from '../lib/money'
import { usePref } from '../lib/prefs'
import { useClubs, useExpenses, type ExpenseItem } from '../lib/store'
import { CURRENCIES, fmtIn, total } from '../lib/totals'
import type { CategoryId } from '../lib/types'

export function ExpensesScreen() {
  const all = useExpenses()
  const clubs = useClubs()
  const clubName = useMemo(() => new Map(clubs.map((c) => [c.id, `${c.emoji} ${c.name}`])), [clubs])
  const [cur, setCur] = usePref('currency', CURRENCIES)
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState<CategoryId | null>(null)
  const [editing, setEditing] = useState<ExpenseItem | null>(null)
  const [, setTick] = useState(0) // re-render after a backup

  const today = todayLondon()
  const monday = weekStart(today)
  const summary = [
    { label: 'Today', t: total(all.filter((e) => e.date === today)) },
    { label: 'This week', t: total(all.filter((e) => e.date >= monday)) },
    { label: `Since ${shortDate(START_DATE)}`, t: total(all.filter((e) => e.date >= START_DATE)) },
  ]

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = all.filter(
      (e) =>
        (!cat || e.category === cat) &&
        (!q ||
          [e.merchant, e.note, category(e.category).label, clubName.get(e.clubId ?? '')].some((s) =>
            s?.toLowerCase().includes(q),
          )),
    )
    const byDate = new Map<string, ExpenseItem[]>()
    for (const e of list) {
      const g = byDate.get(e.date)
      if (g) g.push(e)
      else byDate.set(e.date, [e])
    }
    return [...byDate.entries()]
  }, [all, query, cat, clubName])

  const backupAt = lastBackup()
  const backupDue = all.length > 0 && (!backupAt || backupAt.slice(0, 10) < addDays(today, -7))

  return (
    <section className="expenses" aria-label="Expenses">
      {backupDue && (
        <div className="banner" role="note">
          <span>💾 Weekly backup due{backupAt ? '' : ' (none yet)'}</span>
          <button type="button" className="btn primary" onClick={() => void downloadBackup().then(() => setTick((t) => t + 1))}>
            Download
          </button>
        </div>
      )}
      <div className="summary">
        {summary.map((s) => (
          <div key={s.label} className="card">
            <div className="muted small">{s.label}</div>
            <div className="big">{fmtIn(cur, s.t)}</div>
          </div>
        ))}
      </div>

      <div className="toolbar">
        <input
          type="search"
          placeholder="Search merchant or note"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search"
        />
        <CurrencyToggle cur={cur} setCur={setCur} />
      </div>

      <div className="filters" role="group" aria-label="Filter by category">
        <button type="button" className="chip" aria-pressed={!cat} onClick={() => setCat(null)}>
          All
        </button>
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            className="chip"
            aria-pressed={cat === c.id}
            onClick={() => setCat(cat === c.id ? null : c.id)}
          >
            {c.emoji} {c.short}
          </button>
        ))}
      </div>

      {groups.length === 0 && (
        <p className="empty">
          {all.length === 0 ? 'No expenses yet. Add your first one from the Add tab.' : 'Nothing matches.'}
        </p>
      )}

      {groups.map(([date, list]) => (
        <section key={date} className="day" aria-label={dayLabel(date)}>
          <h3 className="day-head">
            <span>{dayLabel(date)}</span>
            <span>{fmtIn(cur, total(list))}</span>
          </h3>
          <ul>
            {list.map((e) => {
              const c = category(e.category)
              const title = e.merchant || e.note || c.label
              const club = e.clubId ? clubName.get(e.clubId) : undefined
              const sub = [c.label !== title ? c.label : null, club, e.merchant && e.note ? e.note : null, e.time]
                .filter(Boolean)
                .join(' · ')
              const eur =
                e.eurCents == null ? '€ —' : `${e.eurExact ? '' : '≈ '}${fmtEUR(e.eurCents)}`
              return (
                <li key={e.id}>
                  <button type="button" className="item" onClick={() => setEditing(e)}>
                    <span className="emo" aria-hidden="true">
                      {c.emoji}
                    </span>
                    <span className="item-text">
                      <span className="item-title">{title}</span>
                      <span className="muted small">{sub}</span>
                    </span>
                    <span className="item-amt">
                      <span>{cur === 'GBP' ? fmtGBP(e.gbpPence) : eur}</span>
                      <span className="muted small">{cur === 'GBP' ? eur : fmtGBP(e.gbpPence)}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}

      {all.length > 0 && (
        <button type="button" className="btn export" onClick={() => downloadCsv(all)}>
          Export CSV
        </button>
      )}

      {editing && <EditSheet expense={editing} onDone={() => setEditing(null)} />}
    </section>
  )
}
