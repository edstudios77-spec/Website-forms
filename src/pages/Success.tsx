import { useState } from 'react'
import { Navigate, useLocation, useParams } from 'react-router-dom'
import { Logo, SiteFooter } from '../components/Brand'

type State = { reference: string; name?: string; email?: string; project?: string } | null

export default function Success() {
  const { ref } = useParams()
  const state = useLocation().state as State
  const [copied, setCopied] = useState(false)

  // The confirmation is only shown straight after the server confirmed the submission.
  if (!state?.reference || state.reference !== ref) return <Navigate to="/" replace />

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(state.reference)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* clipboard unavailable */
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-line">
        <div className="container-page flex h-16 items-center">
          <Logo />
        </div>
      </header>
      <main className="container-page flex-1 py-16 sm:py-24">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Your Vision Has Been Received.</h1>
          <p className="mt-5 text-lg leading-relaxed text-muted">
            Thank you for choosing Baiden Creatives. We’ve received your project brief and will review your
            requirements. Our team will contact you to discuss the next steps.
          </p>

          <div className="mt-10 rounded-lg border border-line p-5">
            <p className="text-sm text-muted">Project reference</p>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
              <p className="font-mono text-xl font-medium" aria-live="polite">{state.reference}</p>
              <button type="button" onClick={copy} className="btn-secondary btn-sm">{copied ? 'Copied' : 'Copy'}</button>
            </div>
            <p className="mt-3 text-sm text-muted">Please quote this reference when contacting us about your project.</p>
          </div>

          <dl className="mt-8 grid gap-4 text-sm sm:grid-cols-2">
            {state.project && (
              <div><dt className="text-muted">Project</dt><dd className="mt-0.5">{state.project}</dd></div>
            )}
            {state.email && (
              <div><dt className="text-muted">We will contact you at</dt><dd className="mt-0.5">{state.email}</dd></div>
            )}
          </dl>

          <div className="mt-10 flex flex-wrap gap-3">
            <a href="https://baidencreatives.org" className="btn-primary">Go to baidencreatives.org</a>
            <button type="button" onClick={() => window.print()} className="btn-secondary">Print</button>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
