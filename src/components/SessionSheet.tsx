import { useEffect, useRef, useState, type FormEvent } from 'react'
import { todayLondon } from '../lib/dates'
import { modifySession, setDeleted, useClubs, type SessionItem } from '../lib/store'
import { showToast } from '../lib/toast'

export function SessionSheet({ session, onDone }: { session: SessionItem; onDone: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const clubs = useClubs()
  const [clubId, setClubId] = useState(session.clubId)
  const [date, setDate] = useState(session.date)
  const [time, setTime] = useState(session.time)

  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])

  async function save(ev: FormEvent) {
    ev.preventDefault()
    if (!date || !time) return
    await modifySession(session.id, () => ({ clubId, date, time }))
    ref.current?.close()
  }

  async function remove() {
    await setDeleted(session.id, true)
    showToast({ message: 'Session deleted', actionLabel: 'Undo', onAction: () => void setDeleted(session.id, false) })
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
      aria-labelledby="session-title"
    >
      <form onSubmit={save} className="form">
        <h2 id="session-title">Edit session</h2>
        <label>
          Society
          <select value={clubId} onChange={(e) => setClubId(e.target.value)}>
            {clubs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.emoji} {c.name}
              </option>
            ))}
          </select>
        </label>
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
          <button type="button" className="btn danger" onClick={() => void remove()}>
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
