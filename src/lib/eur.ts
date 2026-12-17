import { getRate, latestRate } from './rates'
import { getExpenses, modifyExpense } from './store'
import type { Expense } from './types'

/** EUR fields for a manually entered GBP amount, using the latest known rate as provisional. */
export function provisionalEur(gbpPence: number): Pick<
  Expense,
  'eurCents' | 'eurExact' | 'eurRate' | 'eurRateFinal'
> {
  const rate = latestRate()
  return {
    eurCents: rate ? Math.round(gbpPence * rate) : null,
    eurExact: false,
    eurRate: rate,
    eurRateFinal: false,
  }
}

let running = false
let again = false

/** Replaces provisional EUR values with the ECB rate of each expense's date. */
export async function backfillEur() {
  if (running) {
    again = true
    return
  }
  running = true
  try {
    do {
      again = false
      const pending = getExpenses().filter((e) => !e.eurExact && !e.eurRateFinal)
      for (const date of new Set(pending.map((e) => e.date))) {
        const r = await getRate(date)
        if (!r) continue
        for (const e of pending.filter((p) => p.date === date)) {
          await modifyExpense(e.id, (cur) => {
            if (cur.eurExact || cur.date !== date) return null
            const eurCents = Math.round(cur.gbpPence * r.rate)
            if (eurCents === cur.eurCents && r.rate === cur.eurRate && r.final === cur.eurRateFinal) {
              return null
            }
            return { eurCents, eurRate: r.rate, eurRateFinal: r.final }
          }, true)
        }
      }
    } while (again)
  } finally {
    running = false
  }
}
