import type { Expense } from './types'
import { fmtEURTile, fmtGBPTile } from './money'

export type Currency = 'GBP' | 'EUR'
export const CURRENCIES = ['GBP', 'EUR'] as const

export type Total = { gbp: number; eur: number; eurApprox: boolean }

export function total(list: Expense[]): Total {
  let gbp = 0
  let eur = 0
  let eurApprox = false
  for (const e of list) {
    gbp += e.gbpPence
    if (e.eurCents == null) eurApprox = true
    else eur += e.eurCents
    if (!e.eurExact) eurApprox = true
  }
  return { gbp, eur, eurApprox }
}

/** Formats a total in the chosen currency; "≈" marks estimated EUR. */
export function fmtIn(cur: Currency, t: Total) {
  if (cur === 'GBP') return fmtGBPTile(t.gbp)
  return `${t.eurApprox ? '≈ ' : ''}${fmtEURTile(t.eur)}`
}
