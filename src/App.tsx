import { useEffect, useState } from 'react'
import { NavBar, type Tab } from './components/NavBar'
import { Toaster } from './components/Toaster'
import { capturePrefill, pendingPrefill } from './lib/prefill'
import { AddScreen } from './screens/AddScreen'
import { ExpensesScreen } from './screens/ExpensesScreen'
import { InsightsScreen } from './screens/InsightsScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { SportScreen } from './screens/SportScreen'
import { TransportScreen } from './screens/TransportScreen'

const PATHS: Record<Tab, string> = {
  add: '/',
  expenses: '/expenses',
  insights: '/insights',
  transport: '/transport',
  sport: '/sport',
  settings: '/settings',
}

function tabFromLocation(): Tab {
  return (Object.keys(PATHS) as Tab[]).find((t) => PATHS[t] === location.pathname) ?? 'add'
}

export default function App() {
  const [tab, setTab] = useState<Tab>(() => (pendingPrefill() ? 'add' : tabFromLocation()))
  const [prefillKey, setPrefillKey] = useState(0)

  useEffect(() => {
    const onPop = () => setTab(tabFromLocation())
    // A share normally reloads the app; this catches one that lands while it stays open.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      void capturePrefill().then((p) => {
        if (!p) return
        history.replaceState(null, '', PATHS.add)
        setTab('add')
        setPrefillKey((k) => k + 1) // remount Add so it picks up the new values
      })
    }
    window.addEventListener('popstate', onPop)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('popstate', onPop)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  function go(t: Tab) {
    if (t === tab) return
    history.pushState(null, '', PATHS[t])
    setTab(t)
    window.scrollTo(0, 0)
  }

  return (
    <div className="app">
      <main className={`main main-${tab}`}>
        {tab === 'add' && <AddScreen key={prefillKey} />}
        {tab === 'expenses' && <ExpensesScreen />}
        {tab === 'insights' && <InsightsScreen />}
        {tab === 'transport' && <TransportScreen />}
        {tab === 'sport' && <SportScreen />}
        {tab === 'settings' && <SettingsScreen />}
      </main>
      <NavBar tab={tab} onChange={go} />
      <Toaster />
    </div>
  )
}
