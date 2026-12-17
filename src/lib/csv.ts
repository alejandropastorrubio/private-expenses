import { category } from './categories'
import { getClubs, type ExpenseItem } from './store'
import { todayLondon } from './dates'

const cell = (v: string | number | boolean | null | undefined) => {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

/** Builds the CSV on the device and downloads it; nothing leaves the browser. */
export function downloadCsv(expenses: ExpenseItem[]) {
  const clubName = new Map(getClubs().map((c) => [c.id, c.name]))
  const header = ['date', 'time', 'category', 'society', 'merchant', 'note', 'gbp', 'eur', 'eur_exact']
  const lines = expenses.map((e) =>
    [
      e.date,
      e.time,
      category(e.category).label,
      e.clubId ? clubName.get(e.clubId) : '',
      e.merchant,
      e.note,
      (e.gbpPence / 100).toFixed(2),
      e.eurCents == null ? '' : (e.eurCents / 100).toFixed(2),
      e.eurExact,
    ]
      .map(cell)
      .join(','),
  )
  const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `expenses-${todayLondon()}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
