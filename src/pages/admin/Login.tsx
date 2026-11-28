import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Logo } from '../../components/Brand'
import { Alert, Lock } from '../../components/Icons'
import { useAuth } from '../../lib/auth'
import { supabase, supabaseConfigured } from '../../lib/supabase'

export default function AdminLogin() {
  const { session, isAdmin, loading, signOut } = useAuth()
  const navigate = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/admin'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  if (!loading && session && isAdmin) return <Navigate to={from} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if (!supabaseConfigured) {
      setError('Supabase is not configured for this deployment.')
      return
    }
    setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) {
      setError(/invalid/i.test(error.message) ? 'Incorrect email or password.' : error.message)
      return
    }
    navigate(from, { replace: true })
  }

  const reset = async () => {
    setError(null)
    if (!email.trim()) {
      setError('Enter your email address first, then select “Forgot password”.')
      return
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/admin/reset-password`,
    })
    if (error) setError(error.message)
    else setNotice('If that account exists, a password reset link is on its way.')
  }

  const signedInNotAdmin = !loading && session && !isAdmin

  return (
    <div className="grid min-h-dvh place-items-center bg-wash px-5 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <div className="card p-7 sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-full bg-wash"><Lock /></span>
            <div>
              <h1 className="font-semibold">Team sign in</h1>
              <p className="text-sm text-muted">Authorised administrators only</p>
            </div>
          </div>

          {signedInNotAdmin ? (
            <div className="space-y-4">
              <p className="rounded-2xl bg-red-50 p-4 text-sm text-danger">
                {session.user.email} is signed in but does not have administrator access.
              </p>
              <button className="btn-secondary w-full" onClick={signOut}>Sign out</button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="email" className="label">Email</label>
                <input id="email" type="email" autoComplete="username" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div>
                <label htmlFor="password" className="label">Password</label>
                <input id="password" type="password" autoComplete="current-password" required className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              {error && <p className="error" role="alert"><Alert className="mt-0.5 size-3.5 shrink-0" /> {error}</p>}
              {notice && <p className="help" role="status">{notice}</p>}
              <button type="submit" className="btn-primary w-full" disabled={busy || !email || !password}>
                {busy ? <><span className="spinner" /> Signing in…</> : 'Sign in'}
              </button>
              <button type="button" className="w-full text-center text-sm text-muted hover:text-ink" onClick={reset}>
                Forgot password?
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
