import { useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { Logo, SiteFooter } from '../components/Brand'
import { Check, Copy } from '../components/Icons'

type State = { reference: string; name?: string; email?: string; project?: string } | null

export default function Success() {
  const { ref } = useParams()
  const state = useLocation().state as State
  const [copied, setCopied] = useState(false)

  // The confirmation is only shown straight after the server confirmed the submission.
  if (!state?.reference || state.reference !== ref) return <Navigate to="/" replace />

  const first = (state.name ?? '').split(' ')[0]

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
      <header className="container-page flex h-20 items-center">
        <Logo />
      </header>
      <main className="container-page flex flex-1 flex-col items-center justify-center py-16 text-center">
        <div className="animate-rise grid size-16 place-items-center rounded-full bg-ink text-white">
          <Check className="size-7" />
        </div>
        <h1 className="animate-rise mt-8 max-w-3xl text-4xl font-semibold tracking-[-0.03em] sm:text-6xl" style={{ animationDelay: '80ms' }}>
          Your Vision Has Been Received.
        </h1>
        <p className="animate-rise mt-6 max-w-xl text-lg leading-relaxed text-muted" style={{ animationDelay: '140ms' }}>
          {first ? `Thank you, ${first}. ` : ''}Thank you for choosing Baiden Creatives. We’ve received your project brief
          and will review your requirements. Our team will contact you to discuss the next steps.
        </p>

        <div className="animate-rise card mt-10 w-full max-w-md p-6 text-left" style={{ animationDelay: '200ms' }}>
          <p className="eyebrow">Project reference</p>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="font-mono text-2xl font-medium tracking-wider" aria-live="polite">{state.reference}</p>
            <button type="button" onClick={copy} className="btn-secondary btn-sm">
              {copied ? <><Check /> Copied</> : <><Copy /> Copy</>}
            </button>
          </div>
          {state.project && <p className="mt-4 text-sm text-muted">Project: <span className="text-ink">{state.project}</span></p>}
          <p className="mt-1 text-sm text-muted">Please quote this reference in any correspondence with us.</p>
        </div>

        <ol className="animate-rise mt-12 grid w-full max-w-3xl gap-3 text-left sm:grid-cols-3" style={{ animationDelay: '260ms' }}>
          {[
            ['Review', 'We study your brief and note any questions.'],
            ['Conversation', `We contact you${state.email ? ` at ${state.email}` : ''} to discuss details.`],
            ['Proposal', 'You receive a scope, timeline and quotation.'],
          ].map(([t, d], i) => (
            <li key={t} className="rounded-2xl border border-line p-5">
              <span className="font-mono text-xs text-muted">{String(i + 1).padStart(2, '0')}</span>
              <p className="mt-2 font-medium">{t}</p>
              <p className="mt-1 text-sm text-muted">{d}</p>
            </li>
          ))}
        </ol>

        <div className="mt-12 flex flex-col gap-3 sm:flex-row">
          <button type="button" onClick={() => window.print()} className="btn-secondary">Print confirmation</button>
          <a href="https://baidencreatives.org" className="btn-primary">Visit baidencreatives.org</a>
        </div>
        <Link to="/" className="mt-6 text-sm text-muted hover:text-ink">Back to start</Link>
      </main>
      <SiteFooter />
    </div>
  )
}
