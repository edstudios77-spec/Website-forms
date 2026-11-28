import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Logo } from '../../components/Brand'
import { Alert } from '../../components/Icons'
import { useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'

export default function ResetPassword() {
  const { session, loading } = useAuth()
  const navigate = useNavigate()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (pw.length < 10) return setError('Use at least 10 characters.')
    if (pw !== pw2) return setError('Passwords do not match.')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password: pw })
    setBusy(false)
    if (error) setError(error.message)
    else navigate('/admin', { replace: true })
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-wash px-5 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <div className="card p-7 sm:p-8">
          <h1 className="mb-6 font-semibold">Set a new password</h1>
          {loading ? (
            <span className="spinner" />
          ) : !session ? (
            <p className="text-sm text-muted">This reset link is invalid or has expired. Request a new one from the sign-in page.</p>
          ) : (
            <form onSubmit={submit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="pw" className="label">New password</label>
                <input id="pw" type="password" autoComplete="new-password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} />
              </div>
              <div>
                <label htmlFor="pw2" className="label">Confirm password</label>
                <input id="pw2" type="password" autoComplete="new-password" className="input" value={pw2} onChange={(e) => setPw2(e.target.value)} />
              </div>
              {error && <p className="error" role="alert"><Alert className="mt-0.5 size-3.5 shrink-0" /> {error}</p>}
              <button className="btn-primary w-full" disabled={busy}>{busy ? <span className="spinner" /> : 'Update password'}</button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
