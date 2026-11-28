import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Logo } from '../../components/Brand'
import { Alert } from '../../components/Icons'
import { useAuth } from '../../lib/auth'

export default function AdminLogin() {
  const { admin, loading, signIn } = useAuth()
  const navigate = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/admin'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!loading && admin) return <Navigate to={from} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await signIn(email.trim(), password)
      navigate(from, { replace: true })
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-wash px-5 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <div className="card p-7 sm:p-8">
          <div className="mb-6">
            <h1 className="text-lg font-semibold">Staff sign in</h1>
            <p className="text-sm text-muted">Authorised administrators only</p>
          </div>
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
            <button type="submit" className="btn-primary w-full" disabled={busy || !email || !password}>
              {busy ? <><span className="spinner" /> Signing in</> : 'Sign in'}
            </button>
            <p className="text-center text-sm text-muted">Forgotten your password? Ask an administrator to reset it.</p>
          </form>
        </div>
      </div>
    </div>
  )
}
