import { useEffect, useRef, useState, type FormEvent } from 'react'
import { todayLondon } from '../lib/dates'
import { calendarDay, tflDay } from '../lib/fares'
import { modifyTrip, setDeleted, type TripItem } from '../lib/store'
import { showToast } from '../lib/toast'
import type { TripMode } from '../lib/types'
import { MODES } from './modes'

export function TripSheet({ trip, onDone }: { trip: TripItem; onDone: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [mode, setMode] = useState<TripMode>(trip.mode)
  const [date, setDate] = useState(calendarDay(trip.date, trip.time))
  const [time, setTime] = useState(trip.time)

  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])

  async function save(ev: FormEvent) {
    ev.preventDefault()
    if (!date || !time) return
    await modifyTrip(trip.id, () => ({ mode, time, date: tflDay(date, time) }))
    ref.current?.close()
  }

  async function remove() {
    await setDeleted(trip.id, true)
    showToast({ message: 'Trip deleted', actionLabel: 'Undo', onAction: () => void setDeleted(trip.id, false) })
    ref.current?.close()
  }

  return (
    <dialog
      ref={ref}
      className="sheet"
      onClose={onDone}
      onClick={(e) => {
        if (e.target === ref.current) ref.current.close()
      }}
      aria-labelledby="trip-title"
    >
      <form onSubmit={save} className="form">
        <h2 id="trip-title">Edit trip</h2>
        <div className="modes small-modes" role="radiogroup" aria-label="Mode">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={mode === m.id}
              className="mode"
              onClick={() => setMode(m.id)}
            >
              <span aria-hidden="true">{m.emoji}</span> {m.label}
            </button>
          ))}
        </div>
        <div className="row-2">
          <label>
            Date
            <input type="date" value={date} max={todayLondon()} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label>
            Time
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
          </label>
        </div>
        <div className="actions">
          <button type="button" className="btn danger" onClick={remove}>
            Delete
          </button>
          <span className="spacer" />
          <button type="button" className="btn" onClick={() => ref.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="btn primary">
            Save
          </button>
        </div>
      </form>
    </dialog>
  )
}
