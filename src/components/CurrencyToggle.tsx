import { CURRENCIES, type Currency } from '../lib/totals'

export function CurrencyToggle({ cur, setCur }: { cur: Currency; setCur: (c: Currency) => void }) {
  return (
    <div className="segmented" role="group" aria-label="Currency">
      {CURRENCIES.map((c) => (
        <button key={c} type="button" aria-pressed={cur === c} onClick={() => setCur(c)}>
          {c === 'GBP' ? '£' : '€'}
        </button>
      ))}
    </div>
  )
}
