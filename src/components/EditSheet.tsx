import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CATEGORIES, category } from '../lib/categories'
import { todayLondon } from '../lib/dates'
import { backfillEur, provisionalEur } from '../lib/eur'
import { fmtEUR, parseAmount, penceToInput } from '../lib/money'
import { modifyExpense, setDeleted, useClubs, type ExpenseItem } from '../lib/store'
import { showToast } from '../lib/toast'
import type { CategoryId, Expense } from '../lib/types'

export function EditSheet({ expense, onDone }: { expense: ExpenseItem; onDone: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [amount, setAmount] = useState(penceToInput(expense.gbpPence))
  const [cat, setCat] = useState<CategoryId>(expense.category)
  const [merchant, setMerchant] = useState(expense.merchant ?? '')
  const [note, setNote] = useState(expense.note ?? '')
  const [date, setDate] = useState(expense.date)
  const [time, setTime] = useState(expense.time)
  const clubs = useClubs()
  // A link to a deleted society shows as "None" but is kept unless changed here.
  const initialClub = clubs.some((c) => c.id === expense.clubId) ? expense.clubId! : ''
  const [clubId, setClubId] = useState(initialClub)
  const pence = parseAmount(amount)

  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])

  async function save(ev: FormEvent) {
    ev.preventDefault()
    if (!pence || !date || !time) return
    await modifyExpense(expense.id, (cur) => {
      const patch: Partial<Expense> = {
        category: cat,
        merchant: merchant.trim() || undefined,
        note: note.trim() || undefined,
        date,
        time,
      }
      if (clubId !== initialClub) patch.clubId = clubId || undefined
      if (pence !== cur.gbpPence) Object.assign(patch, { gbpPence: pence }, provisionalEur(pence))
      else if (date !== cur.date && !cur.eurExact) patch.eurRateFinal = false
      return patch
    })
    void backfillEur()
    ref.current?.close()
  }

  async function remove() {
    await setDeleted(expense.id, true)
    showToast({
      message: `Deleted ${category(expense.category).short}`,
      actionLabel: 'Undo',
      onAction: () => void setDeleted(expense.id, false),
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
      aria-labelledby="edit-title"
    >
      <form onSubmit={save} className="form">
        <h2 id="edit-title">Edit expense</h2>
        <label>
          Amount (£)
          <input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-invalid={!pence}
            required
          />
        </label>
        {expense.eurExact && pence === expense.gbpPence && expense.eurCents != null && (
          <p className="hint">{fmtEUR(expense.eurCents)} charged by the bank (exact)</p>
        )}
        <label>
          Category
          <select value={cat} onChange={(e) => setCat(e.target.value as CategoryId)}>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.emoji} {c.label}
              </option>
            ))}
          </select>
        </label>
        {clubs.length > 0 && (
          <label>
            Society (Sport tab)
            <select value={clubId} onChange={(e) => setClubId(e.target.value)}>
              <option value="">— None —</option>
              {clubs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Merchant
          <input value={merchant} onChange={(e) => setMerchant(e.target.value)} maxLength={60} />
        </label>
        <label>
          Note
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </label>
        <div className="row-2">
          <label>
            Date
            <input
              type="date"
              value={date}
              max={todayLondon()}
              onChange={(e) => setDate(e.target.value)}
              required
            />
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
          <button type="submit" className="btn primary" disabled={!pence}>
            Save
          </button>
        </div>
      </form>
    </dialog>
  )
}
