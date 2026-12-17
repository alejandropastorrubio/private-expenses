import { useMemo, useState } from 'react'
import { LineChart } from '../components/LineChart'
import { MODES, modeEmoji } from '../components/modes'
import { TripSheet } from '../components/TripSheet'
import { compareBike, tripStats } from '../lib/bike'
import { addDays, dayLabel, nowTimeLondon, todayLondon } from '../lib/dates'
import { backfillEur, provisionalEur } from '../lib/eur'
import { priceDay, tflDay } from '../lib/fares'
import { fmtGBP, fmtGBPTile } from '../lib/money'
import { usePref } from '../lib/prefs'
import { addExpense, addRecords, setDeleted, useExpenses, useTrips, type TripItem } from '../lib/store'
import { showToast } from '../lib/toast'
import { BIKE_PURCHASE, RAINY_MM, TERMS } from '../lib/transportConfig'
import type { Trip, TripMode } from '../lib/types'
import { useWeather, weatherEmoji } from '../lib/weather'

const VIEWS = ['trips', 'compare'] as const
const shortDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' })
const fmtShort = (d: string) => shortDate.format(new Date(`${d}T00:00:00Z`))

export function TransportScreen() {
  const [view, setView] = usePref('transportView', VIEWS)
  return (
    <section className="transport" aria-label="Transport">
      <div className="segmented tabs" role="tablist" aria-label="Transport view">
        <button type="button" role="tab" aria-selected={view === 'trips'} aria-pressed={view === 'trips'} onClick={() => setView('trips')}>
          Trips
        </button>
        <button type="button" role="tab" aria-selected={view === 'compare'} aria-pressed={view === 'compare'} onClick={() => setView('compare')}>
          Bike vs pass
        </button>
      </div>
      {view === 'trips' ? <TripsView /> : <CompareView />}
    </section>
  )
}

/* ---------------- Trips ---------------- */

function TripsView() {
  const trips = useTrips()
  const today = tflDay(todayLondon(), nowTimeLondon())
  const [date, setDate] = useState(today)
  const [ret, setRet] = usePref('returnTrip', ['off', 'on'] as const)
  const [editing, setEditing] = useState<TripItem | null>(null)
  const weekStartDate = addDays(today, -6)
  const weather = useWeather(date < weekStartDate ? date : weekStartDate, today)

  const dayTrips = trips.filter((t) => t.date === date)
  const priced = priceDay(dayTrips)
  const w = weather.get(date)

  async function log(mode: TripMode) {
    const time = date === today ? nowTimeLondon() : '09:00'
    const trip: Trip = { type: 'trip', date, time, mode, zones: '1-2' }
    const ids = await addRecords(ret === 'on' ? [trip, trip] : [trip])
    navigator.vibrate?.(15)
    showToast({
      message: `Logged ${modeEmoji(mode)} ${ids.length > 1 ? 'return trip' : 'trip'}${date !== today ? ` · ${dayLabel(date)}` : ''}`,
      actionLabel: 'Undo',
      onAction: () => void setDeleted(ids, true),
    })
  }

  const recent = Array.from({ length: 7 }, (_, i) => addDays(today, -i))

  return (
    <>
      <div className="day-nav">
        <button type="button" className="btn icon" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
          ‹
        </button>
        <div className="day-nav-label">
          <strong>{dayLabel(date)}</strong>
          <span className="muted small">
            {w ? `${weatherEmoji(w)} ${w.precipMm >= RAINY_MM ? `${w.precipMm.toFixed(1)} mm rain` : 'dry'} · ${Math.round(w.tmax)}°` : ' '}
          </span>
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

      <div className="modes" role="group" aria-label="Log a trip">
        {MODES.map((m) => (
          <button key={m.id} type="button" className="mode big" onClick={() => void log(m.id)}>
            <span className="emo" aria-hidden="true">
              {m.emoji}
            </span>
            {m.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="chip return"
        aria-pressed={ret === 'on'}
        onClick={() => setRet(ret === 'on' ? 'off' : 'on')}
      >
        ↔ Return {ret === 'on' ? 'on · logs 2 trips' : 'off'}
      </button>

      <article className="panel">
        <h3 className="panel-head">
          <span>{dayLabel(date)}</span>
          <span className="muted small">
            {priced.trips.length === 0
              ? 'No trips'
              : `${fmtGBP(priced.total)} fares${priced.capped ? ' · capped' : ''}`}
          </span>
        </h3>
        {priced.trips.length > 0 && (
          <ul className="trip-list">
            {priced.trips.map((t) => (
              <li key={t.id}>
                <button type="button" className="item" onClick={() => setEditing(t)}>
                  <span className="emo" aria-hidden="true">
                    {modeEmoji(t.mode)}
                  </span>
                  <span className="item-text">
                    <span className="item-title">{MODES.find((m) => m.id === t.mode)?.label}</span>
                    <span className="muted small">
                      {t.time}
                      {t.mode === 'tube' ? (t.peak ? ' · peak' : ' · off-peak') : ''}
                      {t.hopper ? ' · Hopper (free)' : ''}
                    </span>
                  </span>
                  <span className="item-amt">{t.mode === 'bike' ? '£0' : fmtGBP(t.fare)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </article>

      <article className="panel">
        <h3>Last 7 days</h3>
        <ul className="week-list">
          {recent.map((d) => {
            const list = trips.filter((t) => t.date === d)
            const fare = priceDay(list).total
            const wd = weather.get(d)
            return (
              <li key={d}>
                <button type="button" className="week-row" aria-current={d === date ? 'date' : undefined} onClick={() => setDate(d)}>
                  <span className="week-day">{dayLabel(d)}</span>
                  <span aria-label={wd ? (wd.precipMm >= RAINY_MM ? 'rainy' : 'dry') : undefined}>{weatherEmoji(wd)}</span>
                  <span className="week-modes">
                    {list.length ? [...list].reverse().map((t) => modeEmoji(t.mode)).join('') : <span className="muted">—</span>}
                  </span>
                  <span className="week-fare">{fare ? fmtGBP(fare) : ''}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </article>

      {editing && <TripSheet trip={editing} onDone={() => setEditing(null)} />}
    </>
  )
}

/* ---------------- Bike vs pass ---------------- */

function CompareView() {
  const trips = useTrips()
  const expenses = useExpenses()
  const today = todayLondon()
  const c = useMemo(() => compareBike(trips, expenses, today), [trips, expenses, today])
  const weather = useWeather(TERMS[0].start, today)
  const stats = tripStats(trips, weather, today)
  const hasBike = expenses.some((e) => e.category === 'bike')
  const tick = (major: number) => `£${major >= 1000 ? `${major / 1000}k` : major}`

  return (
    <>
      {!hasBike && <BikePurchasePrompt />}

      {hasBike && (
        <div className="summary two">
          {(['bus', 'tube'] as const).map((k) => {
            const diff = c.now[k] - c.now.bike
            const v = c[k]
            return (
              <div key={k} className="card">
                <div className="muted small">vs full {k} pass</div>
                <div className="big">
                  {diff >= 0 ? `✅ ${fmtGBPTile(diff)} saved` : `⏳ ${fmtGBPTile(-diff)} to go`}
                </div>
                <div className="muted small">
                  {diff >= 0
                    ? v.aheadSince && `Ahead since ${fmtShort(v.aheadSince)}`
                    : v.projected
                      ? `On track for ~${fmtShort(v.projected)}`
                      : 'Not this year at the current pace'}
                  <br />
                  Pass {fmtGBP(c.now[k])} · bike {fmtGBP(c.now.bike)} so far
                </div>
              </div>
            )
          })}
        </div>
      )}

      <article className="panel">
        <h3>Cumulative cost (term days)</h3>
        {c.points.length > 1 ? (
          <LineChart
            series={[
              { key: 'bike', label: 'Bike', className: 's1', values: c.points.map((p) => p.bike) },
              { key: 'bus', label: 'Full bus', className: 's2', values: c.points.map((p) => p.bus) },
              { key: 'tube', label: 'Full tube', className: 's3', values: c.points.map((p) => p.tube) },
            ]}
            xLabels={c.points.map((p) => fmtShort(p.date))}
            format={fmtGBP}
            tick={tick}
            ariaLabel="Cumulative cost of bike, full bus pass and full tube pass"
          />
        ) : (
          <p className="muted small">The chart starts after the first term day.</p>
        )}
        <p className="muted small note">
          Passes are spread evenly over each term's days. Bike = bike expenses + bus/tube fares on term days.
        </p>
      </article>

      <article className="panel">
        <h3>Whole year (3 terms)</h3>
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Term</th>
              <th scope="col">Full tube</th>
              <th scope="col">Full bus</th>
              <th scope="col">Fares paid</th>
            </tr>
          </thead>
          <tbody>
            {c.terms.map((t) => (
              <tr key={t.name}>
                <th scope="row">
                  {t.name}
                  <span className="muted small block">
                    {fmtShort(t.start)} – {fmtShort(t.end)}
                  </span>
                </th>
                <td>{fmtGBP(t.tube)}</td>
                <td>{fmtGBP(t.bus)}</td>
                <td>{t.elapsed ? fmtGBP(t.fares) : '—'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{fmtGBP(c.projection.tube)}</td>
              <td>{fmtGBP(c.projection.bus)}</td>
              <td>{fmtGBP(c.faresSoFar)}</td>
            </tr>
          </tfoot>
        </table>
        <p className="projection">
          At this pace the bike option ends the year at <strong>{fmtGBP(c.projection.bike)}</strong> (
          {fmtGBP(c.bikeBase)} bike + fares), vs <strong>{fmtGBP(c.projection.bus)}</strong> full bus and{' '}
          <strong>{fmtGBP(c.projection.tube)}</strong> full tube.
        </p>
      </article>

      <article className="panel">
        <h3>Your trips in term</h3>
        <dl className="stats">
          <div>
            <dt>Bike share</dt>
            <dd>{stats.total ? `${Math.round(stats.bikeShare * 100)}%` : '—'}</dd>
          </div>
          <div>
            <dt>🚲 / 🚌 / 🚇</dt>
            <dd>
              {stats.counts.bike} / {stats.counts.bus} / {stats.counts.tube}
            </dd>
          </div>
          <div>
            <dt>🌧️ Rainy days biked</dt>
            <dd>{stats.rainyBiked}</dd>
          </div>
          <div>
            <dt>🌧️ Rainy days on bus/tube</dt>
            <dd>{stats.rainyTransit}</dd>
          </div>
          <div>
            <dt>☀️ Dry days on bus/tube</dt>
            <dd>{stats.dryTransit}</dd>
          </div>
        </dl>
      </article>

      <p className="muted small note">
        Student Oyster prices (−30%). Bike resale is not counted. Term passes use the fare valid on each term's
        first day; March 2027 TfL fares are not published yet.
      </p>
    </>
  )
}

function BikePurchasePrompt() {
  const [date, setDate] = useState<string>(TERMS[0].start)
  async function add() {
    for (const item of BIKE_PURCHASE) {
      await addExpense({
        type: 'expense',
        date,
        time: '12:00',
        gbpPence: item.gbpPence,
        ...provisionalEur(item.gbpPence),
        category: 'bike',
        note: item.label,
        source: 'manual',
      })
    }
    void backfillEur()
  }
  return (
    <article className="panel prompt">
      <h3>Add your bike purchase</h3>
      <p className="muted small">
        The comparison uses your Bike expenses. Add {BIKE_PURCHASE.map((i) => `${i.label.toLowerCase()} (${fmtGBP(i.gbpPence)})`).join(' and ')} to Expenses?
      </p>
      <div className="row-2">
        <input type="date" aria-label="Purchase date" value={date} max={todayLondon()} onChange={(e) => setDate(e.target.value)} />
        <button type="button" className="btn primary" onClick={() => void add()}>
          Add {fmtGBP(BIKE_PURCHASE.reduce((s, i) => s + i.gbpPence, 0))}
        </button>
      </div>
    </article>
  )
}
