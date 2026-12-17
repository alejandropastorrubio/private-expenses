import { useMemo } from 'react'
import { ColumnChart } from '../components/ColumnChart'
import { CurrencyToggle } from '../components/CurrencyToggle'
import { category } from '../lib/categories'
import { dayLabel, todayLondon } from '../lib/dates'
import {
  PERIOD_IDS,
  PERIODS,
  byCategory,
  byDay,
  byWeek,
  byWeekday,
  dateRange,
  periodRange,
} from '../lib/insights'
import { fmtEUR, fmtEURTile, fmtGBP, fmtGBPTile } from '../lib/money'
import { usePref } from '../lib/prefs'
import { useExpenses } from '../lib/store'
import { CURRENCIES, total } from '../lib/totals'

const shortDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' })
const fmtShort = (d: string) => shortDate.format(new Date(`${d}T00:00:00Z`))

export function InsightsScreen() {
  const all = useExpenses()
  const [period, setPeriod] = usePref('insightsPeriod', PERIOD_IDS)
  const [cur, setCur] = usePref('currency', CURRENCIES)
  const today = todayLondon()
  const { start, end } = periodRange(period, today)

  const list = useMemo(() => all.filter((e) => e.date >= start && e.date <= end), [all, start, end])
  const days = dateRange(start, end).length
  const t = total(list)
  const approx = cur === 'EUR' && t.eurApprox
  const fmt = cur === 'GBP' ? fmtGBP : fmtEUR
  const fmtTile = cur === 'GBP' ? fmtGBPTile : fmtEURTile
  const sym = cur === 'GBP' ? '£' : '€'
  const tick = (major: number) => `${sym}${major >= 1000 ? `${major / 1000}k` : major}`
  const compact = (minor: number) =>
    `${sym}${minor >= 100_000 ? `${(minor / 100_000).toFixed(1)}k` : Math.round(minor / 100)}`
  const sum = cur === 'GBP' ? t.gbp : t.eur

  const cats = byCategory(list, cur)
  const weekly = days > 45
  const series = weekly
    ? byWeek(list, start, end, cur).map((w) => ({
        key: w.week,
        label: fmtShort(w.week),
        value: w.value,
        detail: `Week of ${fmtShort(w.week)}`,
      }))
    : byDay(list, start, end, cur).map((d) => ({
        key: d.date,
        label: new Date(`${d.date}T00:00:00Z`).getUTCDate().toString(),
        value: d.value,
        detail: dayLabel(d.date),
      }))
  const avg = Math.round(sum / (weekly ? series.length : days))
  const weekdays = byWeekday(list, start, end, cur)

  return (
    <section className="insights" aria-label="Insights">
      <div className="filters" role="group" aria-label="Period">
        {PERIODS.map((p) => (
          <button
            key={p.id}
            type="button"
            className="chip"
            aria-pressed={period === p.id}
            onClick={() => setPeriod(p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="range-row">
        <span className="muted small">
          {fmtShort(start)} – {fmtShort(end)} · {days} {days === 1 ? 'day' : 'days'}
          {approx && ' · € estimated from ECB rates'}
        </span>
        <CurrencyToggle cur={cur} setCur={setCur} />
      </div>

      <div className="summary">
        <div className="card">
          <div className="muted small">Spent</div>
          <div className="big">{fmtTile(sum)}</div>
        </div>
        <div className="card">
          <div className="muted small">Per day</div>
          <div className="big">{fmtTile(Math.round(sum / days))}</div>
        </div>
        <div className="card">
          <div className="muted small">Top category</div>
          <div className="big">
            {cats[0] ? `${category(cats[0].id).emoji} ${category(cats[0].id).short}` : '—'}
          </div>
        </div>
      </div>

      {list.length === 0 ? (
        <p className="empty">No expenses in this period.</p>
      ) : (
        <>
          <article className="panel">
            <h3>By category</h3>
            <ul className="hbars">
              {cats.map((c) => {
                const meta = category(c.id)
                return (
                  <li key={c.id}>
                    <span className="hbar-label">
                      <span aria-hidden="true">{meta.emoji}</span>
                      {meta.short}
                    </span>
                    <span className="hbar-track">
                      <span className="hbar" style={{ width: `${(c.value / cats[0].value) * 100}%` }} />
                    </span>
                    <span className="hbar-value">
                      {fmt(c.value)}
                      <span className="muted small"> {Math.round((c.value / sum) * 100)}%</span>
                    </span>
                  </li>
                )
              })}
            </ul>
          </article>

          <article className="panel">
            <h3>{weekly ? 'Per week' : 'Per day'}</h3>
            <ColumnChart
              data={series}
              format={fmt}
              tick={tick}
              reference={{ value: avg, label: `avg ${fmt(avg)}` }}
              labelEvery={Math.ceil(series.length / 8)}
              ariaLabel={`Spending ${weekly ? 'per week' : 'per day'}`}
            />
            <details className="table-view">
              <summary>Show as table</summary>
              <table>
                <tbody>
                  {series
                    .filter((s) => s.value > 0)
                    .map((s) => (
                      <tr key={s.key}>
                        <th scope="row">{s.detail}</th>
                        <td>{fmt(s.value)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </details>
          </article>

          <article className="panel">
            <h3>Average by weekday</h3>
            <ColumnChart
              data={weekdays.map((w) => ({
                key: w.label,
                label: w.label,
                value: w.avg,
                detail: `${w.label} · average of ${w.days} ${w.days === 1 ? 'day' : 'days'}`,
              }))}
              format={fmt}
              tick={tick}
              valueLabel={compact}
              ariaLabel="Average spending by weekday"
            />
          </article>
        </>
      )}
    </section>
  )
}
