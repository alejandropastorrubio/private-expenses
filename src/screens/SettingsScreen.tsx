import { useRef, useState, type FormEvent } from 'react'
import { AccountPanel } from '../components/AccountPanel'
import { downloadBackup, lastBackup, restoreBackup } from '../lib/backup'
import { showToast } from '../lib/toast'
import {
  AUTO_LOCK_OPTIONS,
  addPasskey,
  getAutoLock,
  lock,
  passkeysAvailable,
  removePasskey,
  rotateRecoveryKey,
  setAutoLock,
  useVault,
  type AutoLock,
} from '../lib/vault'

const fmtDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric' })

export function SettingsScreen() {
  const { meta } = useVault()
  const [autoLock, setAutoLockState] = useState<AutoLock>(getAutoLock)
  const [askRecovery, setAskRecovery] = useState<null | 'passkey' | 'rotate'>(null)
  const [recoveryInput, setRecoveryInput] = useState('')
  const [newRecovery, setNewRecovery] = useState<Awaited<ReturnType<typeof rotateRecoveryKey>> | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [backupAt, setBackupAt] = useState(lastBackup)
  const file = useRef<HTMLInputElement>(null)
  const passkeys = meta?.wraps.filter((w) => w.kind === 'passkey') ?? []

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setErr(null)
    try {
      await fn()
    } catch (e) {
      setErr(e instanceof DOMException && e.name === 'NotAllowedError' ? 'Cancelled or timed out.' : e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  function submitRecovery(e: FormEvent) {
    e.preventDefault()
    void run(async () => {
      if (askRecovery === 'passkey') {
        await addPasskey(recoveryInput)
        showToast({ message: 'Passkey added' })
      } else {
        setNewRecovery(await rotateRecoveryKey(recoveryInput))
      }
      setRecoveryInput('')
      setAskRecovery(null)
    })
  }

  return (
    <section className="settings" aria-label="Settings">
      <article className="panel">
        <h3>Security</h3>
        <div className="setting-row">
          <label htmlFor="autolock">Lock automatically</label>
          <select
            id="autolock"
            value={autoLock}
            onChange={(e) => {
              const v = e.target.value as AutoLock
              setAutoLockState(v)
              void setAutoLock(v)
            }}
          >
            {AUTO_LOCK_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        <h4>Passkeys (fingerprint unlock)</h4>
        {passkeys.length === 0 && <p className="muted small">None yet — you unlock with the recovery key.</p>}
        <ul className="plain-list">
          {passkeys.map((p) => (
            <li key={p.id}>
              <span>👆 Passkey · added {fmtDate.format(new Date(p.createdAt))}</span>
              <button
                type="button"
                className="link danger"
                onClick={() => {
                  if (confirm('Remove this passkey? It will no longer unlock the app.')) void removePasskey(p.id)
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>

        {askRecovery ? (
          <form className="form" onSubmit={submitRecovery}>
            <label>
              {askRecovery === 'passkey' ? 'Enter your recovery key to add a passkey' : 'Enter your current recovery key'}
              <input className="mono" autoComplete="off" spellCheck={false} value={recoveryInput} onChange={(e) => setRecoveryInput(e.target.value)} />
            </label>
            <div className="actions">
              <button type="button" className="btn" onClick={() => setAskRecovery(null)}>
                Cancel
              </button>
              <span className="spacer" />
              <button type="submit" className="btn primary" disabled={busy}>
                Continue
              </button>
            </div>
          </form>
        ) : (
          <div className="actions wrap">
            {passkeysAvailable() && (
              <button type="button" className="btn" onClick={() => setAskRecovery('passkey')}>
                Add passkey on this device
              </button>
            )}
            <button type="button" className="btn" onClick={() => setAskRecovery('rotate')}>
              Replace recovery key
            </button>
            <button type="button" className="btn" onClick={lock}>
              Lock now
            </button>
          </div>
        )}
        {newRecovery && (
          <div className="new-recovery">
            <p className="small">
              <strong>New recovery key — save it now.</strong> The old one stops working when you confirm (old backups still
              need the old key).
            </p>
            <p className="recovery mono">{newRecovery.recovery}</p>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await newRecovery.confirm()
                  setNewRecovery(null)
                })
              }
            >
              I saved it
            </button>
          </div>
        )}
      </article>

      <article className="panel">
        <h3>Sync</h3>
        <AccountPanel />
      </article>

      <article className="panel">
        <h3>Backup</h3>
        <p className="muted small">
          The backup file stays encrypted: it can only be opened with your recovery key or passkey.{' '}
          {backupAt ? `Last backup ${fmtDate.format(new Date(backupAt))}.` : 'No backup yet.'}
        </p>
        <div className="actions wrap">
          <button
            type="button"
            className="btn primary"
            onClick={() =>
              void run(async () => {
                await downloadBackup()
                setBackupAt(lastBackup())
              })
            }
          >
            Download backup
          </button>
          <button type="button" className="btn" onClick={() => file.current?.click()}>
            Restore backup
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f)
                void run(async () => {
                  const n = await restoreBackup(f)
                  showToast({ message: `Restored ${n} ${n === 1 ? 'record' : 'records'}` })
                })
            }}
          />
        </div>
      </article>

      {err && <p className="error">{err}</p>}

      <p className="muted small about">
        Expenses tracker · data encrypted on device (AES-256-GCM) · no analytics, no trackers.
      </p>
    </section>
  )
}
