import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Logo } from '../../components/Brand'
import { Alert } from '../../components/Icons'
import { useAuth } from '../../lib/auth'

export default function AdminLogin() {
  const { admin, loading, needsSetup, serverError, signIn, setup } = useAuth()
  const navigate = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/admin'
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!loading && admin) return <Navigate to={from} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (needsSetup) {
      if (password.length < 10) return setError('The password must be at least 10 characters.')
      if (password !== confirm) return setError('The passwords do not match.')
    }
    setBusy(true)
    try {
      if (needsSetup) await setup({ code: code.trim(), email: email.trim(), name: name.trim(), password })
      else await signIn(email.trim(), password)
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
          {loading ? (
            <div className="grid h-40 place-items-center text-muted"><span className="spinner size-6" aria-label="Loading" /></div>
          ) : serverError ? (
            <div>
              <h1 className="text-lg font-semibold">Staff sign in</h1>
              <p className="mt-3 flex items-start gap-2 rounded-md bg-red-50 p-3 text-sm text-danger" role="alert">
                <Alert className="mt-0.5 size-4 shrink-0" /> {serverError}
              </p>
            </div>
          ) : (
            <>
              <div className="mb-6">
                <h1 className="text-lg font-semibold">{needsSetup ? 'Set up staff access' : 'Staff sign in'}</h1>
                <p className="text-sm text-muted">
                  {needsSetup
                    ? 'Create the first administrator account. You will need the setup code.'
                    : 'Authorised administrators only'}
                </p>
              </div>
              <form onSubmit={submit} className="space-y-4" noValidate>
                {needsSetup && (
                  <>
                    <div>
                      <label htmlFor="code" className="label">Setup code</label>
                      <input id="code" autoComplete="off" spellCheck={false} className="input font-mono" value={code} onChange={(e) => setCode(e.target.value)} />
                    </div>
                    <div>
                      <label htmlFor="name" className="label">Your name</label>
                      <input id="name" autoComplete="name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
                    </div>
                  </>
                )}
                <div>
                  <label htmlFor="email" className="label">{needsSetup ? 'Email' : 'Email or username'}</label>
                  <input id="email" type={needsSetup ? 'email' : 'text'} autoComplete="username" autoCapitalize="none" spellCheck={false} required className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="password" className="label">Password</label>
                  <input id="password" type="password" autoComplete={needsSetup ? 'new-password' : 'current-password'} required className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
                  {needsSetup && <p className="help">At least 10 characters.</p>}
                </div>
                {needsSetup && (
                  <div>
                    <label htmlFor="confirm" className="label">Confirm password</label>
                    <input id="confirm" type="password" autoComplete="new-password" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                  </div>
                )}
                {error && <p className="error" role="alert"><Alert className="mt-0.5 size-3.5 shrink-0" /> {error}</p>}
                <button type="submit" className="btn-primary w-full" disabled={busy || !email || !password || (needsSetup && !code)}>
                  {busy ? <span className="spinner" /> : needsSetup ? 'Create account' : 'Sign in'}
                </button>
                {!needsSetup && (
                  <p className="text-center text-sm text-muted">Forgotten your password? Ask an administrator to reset it.</p>
                )}
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
