export type Tab = 'add' | 'expenses' | 'insights' | 'transport' | 'sport' | 'settings'

const ICONS: Record<Tab, string> = {
  add: 'M12 5v14M5 12h14',
  expenses: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  insights: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  transport:
    'M5.5 17.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM18.5 17.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5.5 14l4-6h6l3 6M9.5 8 8 5H6M15.5 8l-3 6h-7',
  sport: 'M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12',
  settings:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
}

const LABELS: Record<Tab, string> = {
  add: 'Add',
  expenses: 'Expenses',
  insights: 'Insights',
  transport: 'Transport',
  sport: 'Sport',
  settings: 'Settings',
}

export function NavBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav className="nav" aria-label="Main">
      {(Object.keys(LABELS) as Tab[]).map((t) => (
        <button
          key={t}
          type="button"
          aria-current={t === tab ? 'page' : undefined}
          onClick={() => onChange(t)}
        >
          <svg
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d={ICONS[t]} />
          </svg>
          {LABELS[t]}
        </button>
      ))}
    </nav>
  )
}
