import { useEffect, useRef, useState, type FormEvent } from 'react'
import { nowTimeLondon, todayLondon } from '../lib/dates'
import { backfillEur, provisionalEur } from '../lib/eur'
import { parseAmount } from '../lib/money'
import { CLUB_EMOJIS, DEFAULT_CLUB_END } from '../lib/sport'
import { addExpense, addRecords, getSessions, modifyClub, setDeleted, type ClubItem } from '../lib/store'
import { showToast } from '../lib/toast'
import type { Club } from '../lib/types'

/** Creates a society (club = null) or edits one. */
export function ClubSheet({ club, onDone }: { club: ClubItem | null; onDone: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const today = todayLondon()
  const [name, setName] = useState(club?.name ?? '')
  const [emoji, setEmoji] = useState(club?.emoji ?? CLUB_EMOJIS[0])
  const [start, setStart] = useState(club?.start ?? today)
  const [end, setEnd] = useState(club?.end ?? (DEFAULT_CLUB_END > today ? DEFAULT_CLUB_END : today))
  const [fee, setFee] = useState('')
  const [busy, setBusy] = useState(false) // a double tap must not create the society twice
  const pence = parseAmount(fee)
  const valid = name.trim() !== '' && !!start && !!end && end >= start && (fee === '' || !!pence)

  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])

  async function save(ev: FormEvent) {
    ev.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    const fields = { name: name.trim(), emoji, start, end }
    if (club) {
      await modifyClub(club.id, () => fields)
    } else {
      const data: Club = { type: 'club', ...fields }
      const [id] = await addRecords([data])
      if (pence) {
        await addExpense({
          type: 'expense',
          date: start <= today ? start : today,
          time: start < today ? '12:00' : nowTimeLondon(),
          gbpPence: pence,
          ...provisionalEur(pence),
          category: 'sport',
          note: `${fields.name} membership`,
          source: 'manual',
          clubId: id,
        })
        void backfillEur()
      }
      showToast({ message: `Added ${emoji} ${fields.name}` })
    }
    ref.current?.close()
  }

  async function remove() {
    if (!club) return
    const ids = [club.id, ...getSessions().filter((s) => s.clubId === club.id).map((s) => s.id)]
    const n = ids.length - 1
    if (!confirm(`Delete ${club.name}${n ? ` and its ${n} session${n > 1 ? 's' : ''}` : ''}? Payments stay in Expenses.`)) return
    await setDeleted(ids, true)
    showToast({ message: `Deleted ${club.name}`, actionLabel: 'Undo', onAction: () => void setDeleted(ids, false) })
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
      aria-labelledby="club-title"
    >
      <form onSubmit={save} className="form">
        <h2 id="club-title">{club ? 'Edit society' : 'New society'}</h2>
        <label>
          Name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Tennis Society"
            maxLength={40}
            required
          />
        </label>
        <div className="emoji-pick" role="radiogroup" aria-label="Icon">
          {CLUB_EMOJIS.map((e) => (
            <button key={e} type="button" role="radio" aria-checked={emoji === e} className="mode" onClick={() => setEmoji(e)}>
              {e}
            </button>
          ))}
        </div>
        <div className="row-2">
          <label>
            Joined
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
          </label>
          <label>
            Membership ends
            <input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} required />
          </label>
        </div>
        {!club && (
          <>
            <label>
              Price paid (£, optional)
              <input
                inputMode="decimal"
                value={fee}
                onChange={(e) => setFee(e.target.value)}
                placeholder="e.g. 100"
                aria-invalid={fee !== '' && !pence}
              />
            </label>
            <p className="hint">Added to Expenses as Sport and linked to this society. Add more payments later.</p>
          </>
        )}
        <div className="actions">
          {club && (
            <button type="button" className="btn danger" onClick={() => void remove()}>
              Delete
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn" onClick={() => ref.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!valid || busy}>
            {club ? 'Save' : 'Add'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
