import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { AccountPanel } from '../components/AccountPanel'
import { restoreBackup } from '../lib/backup'
import { syncConfigured } from '../lib/sync'
import {
  addPasskey,
  createVault,
  finishSetup,
  passkeysAvailable,
  unlockWithPasskey,
  unlockWithRecovery,
  useVault,
} from '../lib/vault'

/** Shows setup or the lock screen until the data key is available. */
export function VaultGate({ children }: { children: ReactNode }) {
  const { status, meta } = useVault()
  const [setupDone, setSetupDone] = useState(true)
  if (status === 'loading') return null
  if (status === 'none' || !setupDone)
    return <Onboarding onStart={() => setSetupDone(false)} onDone={() => setSetupDone(true)} />
  if (status === 'locked') return <LockScreen hasPasskey={!!meta?.wraps.some((w) => w.kind === 'passkey')} />
  return <>{children}</>
}

function errMsg(e: unknown) {
  if (e instanceof DOMException && e.name === 'NotAllowedError') return 'Cancelled or timed out. Try again.'
  return e instanceof Error ? e.message : String(e)
}

/* ---------------- Lock screen ---------------- */

function LockScreen({ hasPasskey }: { hasPasskey: boolean }) {
  const [useRecovery, setUseRecovery] = useState(!hasPasskey)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setErr(null)
    try {
      await fn()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="gate">
      <div className="gate-icon" aria-hidden="true">
        🔒
      </div>
      <h1>Expenses</h1>
      <p className="muted">Your data is encrypted on this device.</p>
      {hasPasskey && (
        <button type="button" className="btn primary big-btn" disabled={busy} onClick={() => void run(unlockWithPasskey)}>
          Unlock with fingerprint
        </button>
      )}
      {useRecovery ? (
        <form
          className="form gate-form"
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            void run(() => unlockWithRecovery(code))
          }}
        >
          <label>
            Recovery key
            <input
              className="mono"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          <button type="submit" className="btn" disabled={busy}>
            Unlock with recovery key
          </button>
        </form>
      ) : (
        <button type="button" className="link" onClick={() => setUseRecovery(true)}>
          Use recovery key instead
        </button>
      )}
      {err && <p className="error">{err}</p>}
    </main>
  )
}

/* ---------------- First-time setup ---------------- */

type Step = 'welcome' | 'recovery' | 'passkey' | 'signin'

function Onboarding({ onStart, onDone }: { onStart: () => void; onDone: () => void }) {
  const [step, setStep] = useState<Step>('welcome')
  const [vault, setVault] = useState<Awaited<ReturnType<typeof createVault>> | null>(null)
  const recovery = vault?.recovery ?? ''
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setErr(null)
    try {
      await fn()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  function saveRecoveryFile() {
    const blob = new Blob(
      [`Expenses tracker — recovery key\n\n${recovery}\n\nKeep this offline (printed or in a password manager).\nAnyone with it and your encrypted data can read your expenses.\n`],
      { type: 'text/plain' },
    )
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'expenses-recovery-key.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const last4 = recovery.slice(-4)

  return (
    <main className="gate">
      {step === 'welcome' && (
        <>
          <div className="gate-icon" aria-hidden="true">
            🔐
          </div>
          <h1>Private expenses</h1>
          <p className="muted">
            Everything you enter is encrypted on this device before it is stored or synced. Only your fingerprint or
            your recovery key can unlock it — not the server, not anyone else.
          </p>
          <button
            type="button"
            className="btn primary big-btn"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                onStart()
                setVault(await createVault())
                setStep('recovery')
              })
            }
          >
            Set up on this device
          </button>
          {syncConfigured && (
            <button type="button" className="btn big-btn" onClick={() => setStep('signin')}>
              I already use it on another device
            </button>
          )}
          <button type="button" className="link" onClick={() => file.current?.click()}>
            Restore from a backup file
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void run(async () => void (await restoreBackup(f)))
            }}
          />
        </>
      )}

      {step === 'recovery' && (
        <>
          <h1>Your recovery key</h1>
          <p className="muted">
            If you lose your phone and computer, this is the only way back into your data.
            <strong> Save it now</strong> — print it or store it in a password manager. It will not be shown again.
          </p>
          <p className="recovery mono" aria-label="Recovery key">
            {recovery}
          </p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => void navigator.clipboard?.writeText(recovery)}>
              Copy
            </button>
            <button type="button" className="btn" onClick={saveRecoveryFile}>
              Download .txt
            </button>
          </div>
          <label className="form gate-form">
            <span className="small">To confirm you saved it, type its last 4 characters</span>
            <input className="mono" value={confirm} maxLength={4} autoCapitalize="characters" onChange={(e) => setConfirm(e.target.value)} />
          </label>
          <button
            type="button"
            className="btn primary big-btn"
            disabled={busy || !vault || confirm.toUpperCase() !== last4}
            onClick={() =>
              void run(async () => {
                await vault!.confirm()
                setConfirm('')
                setStep('passkey')
              })
            }
          >
            I saved it
          </button>
        </>
      )}

      {step === 'passkey' && (
        <>
          <div className="gate-icon" aria-hidden="true">
            👆
          </div>
          <h1>Unlock with your fingerprint</h1>
          <p className="muted">
            Creates a passkey in your Google Password Manager. It syncs to Chrome on your other devices, so one touch
            unlocks the app everywhere.
          </p>
          {passkeysAvailable() ? (
            <button
              type="button"
              className="btn primary big-btn"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await addPasskey()
                  finishSetup()
                  onDone()
                })
              }
            >
              Create passkey
            </button>
          ) : (
            <p className="error">Passkeys need a secure (https) page. You can add one later in Settings.</p>
          )}
          <button
            type="button"
            className="link"
            onClick={() => {
              finishSetup()
              onDone()
            }}
          >
            Skip — unlock with the recovery key for now
          </button>
        </>
      )}

      {step === 'signin' && (
        <>
          <h1>Sign in</h1>
          <p className="muted">After signing in, unlock with your fingerprint (passkey synced by Google) or your recovery key.</p>
          <div className="panel gate-panel">
            <AccountPanel />
          </div>
          <button type="button" className="link" onClick={() => setStep('welcome')}>
            Back
          </button>
        </>
      )}

      {err && <p className="error">{err}</p>}
    </main>
  )
}
