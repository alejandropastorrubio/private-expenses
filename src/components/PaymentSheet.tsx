import { useEffect, useRef, useState, type FormEvent } from 'react'
import { nowTimeLondon, todayLondon } from '../lib/dates'
import { backfillEur, provisionalEur } from '../lib/eur'
import { fmtGBP, parseAmount } from '../lib/money'
import { addExpense, setDeleted, type ClubItem } from '../lib/store'
import { showToast } from '../lib/toast'

/** Adds a Sport expense linked to a society (membership, court hire, kit…). */
export function PaymentSheet({ club, onDone }: { club: ClubItem; onDone: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const today = todayLondon()
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [date, setDate] = useState(today)
  const [busy, setBusy] = useState(false) // a double tap must not save the payment twice
  const pence = parseAmount(amount)

  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])

  async function save(ev: FormEvent) {
    ev.preventDefault()
    if (!pence || !date || busy) return
    setBusy(true)
    const id = await addExpense({
      type: 'expense',
      date,
      time: date === today ? nowTimeLondon() : '12:00',
      gbpPence: pence,
      ...provisionalEur(pence),
      category: 'sport',
      note: note.trim() || undefined,
      source: 'manual',
      clubId: club.id,
    })
    void backfillEur()
    showToast({
      message: `Saved ${fmtGBP(pence)} · ${club.name}`,
      actionLabel: 'Undo',
      onAction: () => void setDeleted(id, true),
    })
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
      aria-labelledby="payment-title"
    >
      <form onSubmit={save} className="form">
        <h2 id="payment-title">
          Payment · {club.emoji} {club.name}
        </h2>
        <label>
          Amount (£)
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus required />
        </label>
        <label>
          Note
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Membership, court hire, kit…"
            maxLength={200}
          />
        </label>
        <label>
          Date
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <p className="hint">Saved in Expenses as Sport, counted in this society's cost per session.</p>
        <div className="actions">
          <span className="spacer" />
          <button type="button" className="btn" onClick={() => ref.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!pence || busy}>
            Save
          </button>
        </div>
      </form>
    </dialog>
  )
}
