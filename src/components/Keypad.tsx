const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const

export function Keypad({ onKey }: { onKey: (key: string) => void }) {
  return (
    <div className="keypad">
      {KEYS.map((k) => (
        <button
          key={k}
          type="button"
          className="key"
          aria-label={k === 'back' ? 'Delete digit' : k === '.' ? 'Decimal point' : k}
          onClick={() => onKey(k)}
        >
          {k === 'back' ? '⌫' : k}
        </button>
      ))}
    </div>
  )
}
