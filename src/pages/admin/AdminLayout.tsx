import { useState, type FormEvent, type ReactNode } from 'react'
import { Logo } from '../../components/Brand'
import { Alert, X } from '../../components/Icons'
import { useAuth } from '../../lib/auth'

export function AdminLayout({ children }: { children: ReactNode }) {
  const { admin, signOut } = useAuth()
  const [account, setAccount] = useState(false)
  return (
    <div className="min-h-dvh bg-wash">
      <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur print:hidden">
        <div className="container-page flex h-16 items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Logo to="/admin" />
            <span className="hidden border-l border-line pl-3 text-sm text-muted sm:inline">Admin</span>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-muted md:inline">{admin?.username ?? admin?.email}</span>
            <button className="btn-ghost btn-sm" onClick={() => setAccount(true)}>Account</button>
            <button className="btn-secondary btn-sm" onClick={signOut}>Sign out</button>
          </div>
        </div>
      </header>
      <main className="container-page py-8 sm:py-10">{children}</main>
      {account && <AccountDialog onClose={() => setAccount(false)} />}
    </div>
  )
}

function AccountDialog({ onClose }: { onClose: () => void }) {
  const { admin, updateAccount } = useAuth()
  const [username, setUsername] = useState(admin?.username ?? '')
  const [email, setEmail] = useState(admin?.email ?? '')
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [current, setCurrent] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaved(false)
    if (newPassword && newPassword !== confirm) return setError('The new passwords do not match.')
    setBusy(true)
    try {
      await updateAccount({ currentPassword: current, username: username.trim(), email: email.trim(), newPassword: newPassword || undefined })
      setSaved(true)
      setCurrent('')
      setNewPassword('')
      setConfirm('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="account-h" className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <form onSubmit={submit} noValidate className="card w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <h2 id="account-h" className="text-lg font-semibold">Your account</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded hover:bg-wash"><X /></button>
        </div>
        <div className="space-y-4">
          <div>
            <label htmlFor="acc-username" className="label">Username</label>
            <input id="acc-username" className="input" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div>
            <label htmlFor="acc-email" className="label">Email <span className="font-normal text-muted">Optional</span></label>
            <input id="acc-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label htmlFor="acc-new" className="label">New password <span className="font-normal text-muted">Leave blank to keep</span></label>
            <input id="acc-new" type="password" autoComplete="new-password" className="input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </div>
          {newPassword && (
            <div>
              <label htmlFor="acc-confirm" className="label">Confirm new password</label>
              <input id="acc-confirm" type="password" autoComplete="new-password" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </div>
          )}
          <div className="border-t border-line pt-4">
            <label htmlFor="acc-current" className="label">Current password</label>
            <input id="acc-current" type="password" autoComplete="current-password" className="input" value={current} onChange={(e) => setCurrent(e.target.value)} />
            <p className="help">Required to save any change.</p>
          </div>
          {error && <p className="error" role="alert"><Alert className="mt-0.5 size-3.5 shrink-0" /> {error}</p>}
          {saved && <p className="text-sm text-success" role="status">Your account has been updated.</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={onClose}>Close</button>
            <button type="submit" className="btn-primary" disabled={busy || !current}>{busy ? <span className="spinner" /> : 'Save changes'}</button>
          </div>
        </div>
      </form>
    </div>
  )
}

const STATUS_STYLE: Record<string, string> = {
  new_submission: 'bg-blue-50 text-blue-800',
  under_review: 'bg-neutral-200 text-ink',
  awaiting_client_response: 'bg-amber-100 text-amber-900',
  quotation_sent: 'bg-sky-100 text-sky-900',
  approved: 'bg-emerald-100 text-emerald-900',
  in_development: 'bg-violet-100 text-violet-900',
  completed: 'bg-neutral-800 text-white',
  cancelled: 'bg-neutral-100 text-neutral-500',
}

export function StatusBadge({ status, label }: { status: string; label: string }) {
  return (
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS_STYLE[status] ?? 'bg-neutral-100'}`}>
      {label}
    </span>
  )
}
