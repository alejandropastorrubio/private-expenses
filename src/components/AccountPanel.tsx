import { useEffect, useState, type FormEvent } from 'react'
import { signIn, signOut, startTotp, syncConfigured, syncNow, useSync, verifyTotp } from '../lib/sync'

const fmtTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })

/** Sign-in (email + password, then authenticator app) and sync status. */
export function AccountPanel() {
  const sync = useSync()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [totp, setTotp] = useState<{ factorId: string; qr: string | null; secret: string | null } | null>(null)

  useEffect(() => {
    if (sync.phase !== 'needs-2fa' || totp) return
    let alive = true
    startTotp()
      .then((t) => alive && setTotp(t))
      .catch((e: Error) => alive && setErr(e.message))
    return () => {
      alive = false
    }
  }, [sync.phase, totp])

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setErr(null)
    try {
      await fn()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (!syncConfigured)
    return (
      <p className="muted small">
        Sync is not set up yet. Your data stays on this device only (see SETUP.md to connect Supabase).
      </p>
    )

  if (sync.phase === 'signed-out')
    return (
      <form
        className="form"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void run(async () => {
            await signIn(email.trim(), password)
            setPassword('')
          })
        }}
      >
        <label>
          Email
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {err && <p className="error">{err}</p>}
        <div className="actions">
          <span className="spacer" />
          <button type="submit" className="btn primary" disabled={busy}>
            Sign in
          </button>
        </div>
      </form>
    )

  if (sync.phase === 'needs-2fa')
    return (
      <form
        className="form"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          if (totp) void run(() => verifyTotp(totp.factorId, code))
        }}
      >
        {totp?.qr ? (
          <>
            <p className="small">Scan with your authenticator app (Google Authenticator, 1Password…), then enter the 6-digit code.</p>
            <img className="qr" src={totp.qr} alt="Authenticator QR code" width={180} height={180} />
            <p className="muted small">
              Or enter this key: <code>{totp.secret}</code>
            </p>
          </>
        ) : (
          <p className="small">Enter the 6-digit code from your authenticator app.</p>
        )}
        <label>
          Authenticator code
          <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required />
        </label>
        {err && <p className="error">{err}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={() => void run(signOut)}>
            Cancel
          </button>
          <span className="spacer" />
          <button type="submit" className="btn primary" disabled={busy || !totp}>
            Verify
          </button>
        </div>
      </form>
    )

  return (
    <div className="form">
      <p className="small">
        Signed in as <strong>{sync.email}</strong>
      </p>
      <p className="muted small">
        {sync.phase === 'syncing'
          ? 'Syncing…'
          : sync.phase === 'vault-mismatch'
            ? 'This device has data from a different vault, so it can’t sync. To switch: export your expenses as CSV if you want to keep them, then clear this site’s data in the browser and sign in again.'
            : sync.phase === 'error'
              ? `Sync error: ${sync.error}`
              : sync.lastSync
                ? `Last synced ${fmtTime.format(new Date(sync.lastSync))}`
                : 'Not synced yet'}
      </p>
      {err && <p className="error">{err}</p>}
      <div className="actions">
        <button type="button" className="btn" onClick={() => void run(signOut)}>
          Sign out
        </button>
        <span className="spacer" />
        <button type="button" className="btn primary" disabled={busy} onClick={() => void run(syncNow)}>
          Sync now
        </button>
      </div>
    </div>
  )
}
