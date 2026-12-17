import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import { todayLondon } from './lib/dates'
import { backfillEur } from './lib/eur'
import { capturePrefill } from './lib/prefill'
import { getRate, initRates } from './lib/rates'
import { startSync } from './lib/sync'
import { initVault, onUnlock } from './lib/vault'
import { VaultGate } from './screens/VaultGate'
import './lib/store' // registers the decrypt-on-unlock hook
import './styles.css'

registerSW({ immediate: true })

async function boot() {
  await Promise.all([initRates(), capturePrefill()])
  onUnlock(() => {
    void getRate(todayLondon()).then(() => backfillEur())
  })
  startSync()
  await initVault()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <VaultGate>
        <App />
      </VaultGate>
    </StrictMode>,
  )
  window.addEventListener('online', () => void backfillEur())
}

void boot()
