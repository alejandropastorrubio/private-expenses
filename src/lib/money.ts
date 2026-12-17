const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })
const eur = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR' })

const gbp0 = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 })
const eur0 = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })

export const fmtGBP = (pence: number) => gbp.format(pence / 100)
export const fmtEUR = (cents: number) => eur.format(cents / 100)

/** For tight summary tiles: drops pence from £1,000 upwards. */
export const fmtGBPTile = (pence: number) => (pence >= 100_000 ? gbp0 : gbp).format(pence / 100)
export const fmtEURTile = (cents: number) => (cents >= 100_000 ? eur0 : eur).format(cents / 100)

/** "4.5", "4,50", "£4.50" → 450. Returns null for empty/invalid/zero. */
export function parseAmount(input: string): number | null {
  const s = input.replace(/[£€\s]/g, '').replace(',', '.')
  if (!/^\d{1,6}(\.\d{0,2})?$/.test(s)) return null
  const pence = Math.round(Number(s) * 100)
  return pence > 0 ? pence : null
}

/** 450 → "4.50" (for editable inputs). */
export const penceToInput = (pence: number) => (pence / 100).toFixed(2)

/** Keypad editing: max 5 integer digits and 2 decimals. */
export function applyKey(s: string, key: string): string {
  if (key === 'back') return s.slice(0, -1)
  if (key === '.') {
    if (s.includes('.')) return s
    return s === '' ? '0.' : `${s}.`
  }
  const [int, dec] = s.split('.')
  if (dec !== undefined) return dec.length >= 2 ? s : s + key
  if (int === '0') return key
  if (int.length >= 5) return s
  return s + key
}
