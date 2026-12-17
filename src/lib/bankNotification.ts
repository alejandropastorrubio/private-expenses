/**
 * Reads a bank's card-payment notification, e.g.
 *   "Pagaste 12,40 GBP (14,26 €) en Noodle Bar"
 * The English wording ("You spent 4.50 GBP (€5.18) at Pret") is accepted too.
 * Runs only on the device; the text arrives through Android's share sheet (see prefill.ts).
 */

export type BankPayment = { gbpPence: number; eurCents: number | null; merchant?: string }

export type ParseResult = { ok: true; payment: BankPayment } | { ok: false; reason: string }

const NUM = String.raw`\d[\d.,\u00a0\u202f ]*\d|\d`
const GBP = new RegExp(String.raw`(${NUM})\s*(?:GBP|£)|£\s*(${NUM})`, 'i')
const EUR = new RegExp(String.raw`(${NUM})\s*(?:EUR|€)|€\s*(${NUM})`, 'i')
// Money coming back: said before the amount ("Recibiste un reembolso de 5,00 GBP…"), so a shop's
// name after it can't trigger it.
const REFUND = /reembols|devoluci|abono|recibiste|cancel|refund|received/i
// A payment that didn't go through; words no shop name uses, so the whole text is checked.
const DECLINED = /rechazad|denegad|declined/i

/** "1.234,56" / "1,234.56" / "130,00" / "4.5" / "1 234,56" → pence. */
export function parseLocaleAmount(raw: string): number | null {
  const s = raw.replace(/[\s\u00a0\u202f]/g, '')
  const lastSep = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'))
  let int = s
  let dec = ''
  // A separator followed by 1–2 digits is the decimal mark; anything else groups thousands.
  if (lastSep >= 0 && s.length - lastSep - 1 <= 2) {
    int = s.slice(0, lastSep)
    dec = s.slice(lastSep + 1)
  }
  int = int.replace(/[.,]/g, '')
  if (!/^\d{1,6}$/.test(int) || !/^\d{0,2}$/.test(dec)) return null
  const pence = Number(int) * 100 + Number(dec.padEnd(2, '0'))
  return pence > 0 ? pence : null
}

export function parseBankNotification(text: string): ParseResult {
  const t = text.replace(/\s+/g, ' ').trim()
  const g = GBP.exec(t)
  if (REFUND.test(g ? t.slice(0, g.index) : t) || DECLINED.test(t))
    return { ok: false, reason: 'Refund or declined payment — not added' }
  const gbpPence = g && parseLocaleAmount(g[1] ?? g[2])
  if (!g || !gbpPence) return { ok: false, reason: 'No £ amount in the bank notification' }
  const e = EUR.exec(t)
  const eurCents = e ? parseLocaleAmount(e[1] ?? e[2]) : null
  // Merchant = whatever follows "en" / "at" after the amounts.
  const end = Math.max(g.index + g[0].length, e ? e.index + e[0].length : 0)
  const tail = t.slice(end)
  const m = /^\)?\s*(?:en|at|bei|chez|à)\s+(.+?)\.?$/i.exec(tail)
  const merchant = m?.[1].trim().slice(0, 60) || undefined
  return { ok: true, payment: { gbpPence, eurCents, merchant } }
}
