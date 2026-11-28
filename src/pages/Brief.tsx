import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Logo } from '../components/Brand'
import { Alert, ArrowLeft, ArrowRight, Check } from '../components/Icons'
import { FieldControl } from '../form/Fields'
import { ReviewSummary } from '../form/Review'
import {
  REVIEW_STEP,
  STEPS,
  TOTAL_STEPS,
  allFiles,
  cleanAnswers,
  isVisible,
  validateStep,
  type Answers,
  type Value,
} from '../form/schema'
import { clearDraft, loadDraft, newDraft, saveDraft, type Draft } from '../lib/draft'
import { supabase, supabaseConfigured } from '../lib/supabase'

export default function Brief() {
  const navigate = useNavigate()
  const initial = useMemo(() => loadDraft(), [])
  const [draft, setDraft] = useState<Draft>(() => initial ?? newDraft())
  const [restored, setRestored] = useState(() => Boolean(initial && Object.keys(initial.answers).length))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [attempted, setAttempted] = useState(false)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const [uploading, setUploading] = useState(false)
  const [returnToReview, setReturnToReview] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [confirmError, setConfirmError] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const topRef = useRef<HTMLDivElement>(null)

  const { step, answers, draftId } = draft
  const isReview = step >= STEPS.length
  const current = STEPS[Math.min(step, STEPS.length - 1)]

  // --- Autosave ------------------------------------------------------------
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    setSaveState('saving')
    const t = setTimeout(() => setSaveState(saveDraft(draft) ? 'saved' : 'failed'), 400)
    return () => clearTimeout(t)
  }, [draft])

  // Warn before leaving while something could still be lost.
  useEffect(() => {
    const risky = uploading || submitting || saveState === 'failed' || saveState === 'saving'
    if (!risky) return
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [uploading, submitting, saveState])

  // --- Updates ---------------------------------------------------------------
  const setValue = useCallback((stepId: string, key: string, v: Value) => {
    setDraft((d) => ({
      ...d,
      answers: { ...d.answers, [stepId]: { ...d.answers[stepId], [key]: v } },
    }))
  }, [])

  // Re-validate live once the user has tried to continue.
  useEffect(() => {
    if (attempted && !isReview) setErrors(validateStep(current, answers))
  }, [answers, attempted, current, isReview])

  const goTo = (n: number) => {
    setDraft((d) => ({ ...d, step: Math.max(0, Math.min(n, STEPS.length)) }))
    setErrors({})
    setAttempted(false)
    setSubmitError(null)
    requestAnimationFrame(() => {
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      topRef.current?.focus({ preventScroll: true })
    })
  }

  const next = () => {
    const errs = validateStep(current, answers)
    setErrors(errs)
    setAttempted(true)
    if (Object.keys(errs).length) {
      const first = current.fields.find((f) => errs[f.id])
      const el = document.querySelector<HTMLElement>(`[data-field="${first?.id}"]`)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el?.querySelector<HTMLElement>('input, textarea, select')?.focus({ preventScroll: true })
      return
    }
    goTo(returnToReview ? STEPS.length : step + 1)
    if (returnToReview) setReturnToReview(false)
  }

  const back = () => goTo(step - 1)

  const editFromReview = (i: number) => {
    setReturnToReview(true)
    goTo(i)
  }

  const startOver = () => {
    if (!confirm('Start a new brief? Your current answers will be cleared from this device.')) return
    clearDraft()
    setDraft(newDraft())
    setRestored(false)
    setErrors({})
    setAttempted(false)
    setConfirmed(false)
  }

  // --- Submit ----------------------------------------------------------------
  const submit = async () => {
    setSubmitError(null)
    if (!confirmed) {
      setConfirmError(true)
      return
    }
    // Final full validation in case a draft was edited elsewhere.
    for (let i = 0; i < STEPS.length; i++) {
      if (Object.keys(validateStep(STEPS[i], answers)).length) {
        setSubmitError(`Some answers in “${STEPS[i].title}” need attention.`)
        goTo(i)
        setAttempted(true)
        setErrors(validateStep(STEPS[i], answers))
        return
      }
    }
    if (!supabaseConfigured) {
      setSubmitError('Submissions are not configured yet. Please contact Baiden Creatives directly.')
      return
    }

    setSubmitting(true)
    const clean: Answers = { ...cleanAnswers(answers), review: { confirmed: true } }
    const files = allFiles(clean)
    try {
      const { data, error } = await supabase.rpc('submit_project_brief', {
        p_draft_id: draftId,
        p_answers: clean,
        p_files: files,
        p_user_agent: navigator.userAgent,
      })
      if (error) throw error
      const row = Array.isArray(data) ? data[0] : data
      if (!row?.reference) throw new Error('No reference was returned.')
      clearDraft()
      navigate(`/success/${encodeURIComponent(row.reference)}`, {
        replace: true,
        state: { reference: row.reference, name: clean.client?.fullName, email: clean.client?.email, project: clean.overview?.projectName },
      })
    } catch (e) {
      const msg = (e as { message?: string }).message ?? ''
      const friendly =
        /fetch|network|Failed to fetch|timeout/i.test(msg)
          ? 'We couldn’t reach our servers. Check your connection and try again — your answers are saved.'
          : /check constraint|violates/i.test(msg)
            ? 'Some details look invalid. Please review your contact information and try again.'
            : msg && msg.length < 160
              ? msg
              : 'Something went wrong while submitting. Please try again — your answers are saved.'
      setSubmitError(friendly)
      setSubmitting(false)
    }
  }

  // --- Render ----------------------------------------------------------------
  const progress = Math.round(((isReview ? STEPS.length : step) / (TOTAL_STEPS - 1)) * 100)
  const meta = isReview ? REVIEW_STEP : current
  const errorCount = Object.keys(errors).length

  return (
    <div className="min-h-dvh bg-wash">
      <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur">
        <div className="container-page flex h-16 items-center justify-between gap-4">
          <Logo />
          <div className="flex items-center gap-4 text-sm">
            <SaveIndicator state={saveState} />
            <button type="button" onClick={startOver} className="hidden text-muted hover:text-ink sm:inline">
              Start over
            </button>
          </div>
        </div>
        <div
          className="h-[3px] bg-line"
          role="progressbar"
          aria-label="Brief progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
        >
          <div className="h-full bg-ink transition-[width] duration-500 ease-out" style={{ width: `${Math.max(progress, 3)}%` }} />
        </div>
      </header>

      <div className="container-page grid gap-10 py-8 sm:py-12 lg:grid-cols-[220px_1fr]">
        {/* Step rail (desktop) */}
        <nav aria-label="Brief sections" className="hidden lg:block">
          <ol className="sticky top-28 space-y-1">
            {[...STEPS, REVIEW_STEP].map((s, i) => {
              const done = i < step
              const active = i === Math.min(step, STEPS.length)
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    disabled={!done}
                    onClick={() => goTo(i)}
                    aria-current={active ? 'step' : undefined}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors ${active ? 'bg-white font-medium text-ink shadow-[0_0_0_1px_var(--color-line)]' : done ? 'text-ink hover:bg-white' : 'text-neutral-400'}`}
                  >
                    <span className={`grid size-5 shrink-0 place-items-center rounded-full border text-[10px] ${done ? 'border-ink bg-ink text-white' : active ? 'border-ink' : 'border-neutral-300'}`}>
                      {done ? <Check className="size-3" /> : i + 1}
                    </span>
                    {s.title}
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>

        <main className="min-w-0">
          {restored && (
            <div className="mb-6 flex items-center justify-between gap-4 rounded-2xl border border-line bg-white px-5 py-3.5 text-sm animate-rise">
              <span>Welcome back — we restored your saved progress.</span>
              <div className="flex shrink-0 items-center gap-3">
                <button type="button" className="text-muted underline-offset-4 hover:text-ink hover:underline" onClick={startOver}>Start over</button>
                <button type="button" aria-label="Dismiss" className="text-muted hover:text-ink" onClick={() => setRestored(false)}>✕</button>
              </div>
            </div>
          )}

          <div ref={topRef} tabIndex={-1} className="scroll-mt-28 outline-none">
            <p className="eyebrow">
              {meta.eyebrow} <span className="text-neutral-400">of {TOTAL_STEPS}</span>
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{meta.title}</h1>
            <p className="mt-3 max-w-2xl text-muted">{meta.description}</p>
          </div>

          <form
            key={step}
            noValidate
            className="card mt-8 animate-rise p-5 sm:p-8"
            onSubmit={(e) => {
              e.preventDefault()
              if (isReview) submit()
              else next()
            }}
          >
            {!isReview ? (
              <div className="grid gap-x-5 gap-y-7 sm:grid-cols-2">
                {current.fields.filter((f) => isVisible(f, answers)).map((f) => (
                  <FieldControl
                    key={f.id}
                    field={f}
                    value={answers[current.id]?.[f.id]}
                    error={errors[f.id]}
                    onChange={(v) => setValue(current.id, f.id, v)}
                    sibling={(k) => answers[current.id]?.[k]}
                    setSibling={(k, v) => setValue(current.id, k, v)}
                    selectedFeatures={answers.features?.features as string[]}
                    draftId={draftId}
                    onUploadingChange={setUploading}
                  />
                ))}
              </div>
            ) : (
              <>
                <ReviewSummary answers={answers} onEdit={editFromReview} />
                <div className="mt-8 border-t border-line pt-8">
                  <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors ${confirmError && !confirmed ? 'border-danger' : confirmed ? 'border-ink' : 'border-line'}`}>
                    <input
                      type="checkbox"
                      className="mt-0.5 size-5 shrink-0 accent-black"
                      checked={confirmed}
                      onChange={(e) => {
                        setConfirmed(e.target.checked)
                        setConfirmError(false)
                      }}
                      aria-invalid={confirmError && !confirmed ? true : undefined}
                      aria-describedby={confirmError ? 'confirm-err' : undefined}
                    />
                    <span className="text-[15px] leading-relaxed">
                      I confirm that the information provided is accurate and complete to the best of my knowledge, and
                      I agree to Baiden Creatives using it to plan and quote my project.
                    </span>
                  </label>
                  {confirmError && !confirmed && (
                    <p id="confirm-err" className="error" role="alert"><Alert className="mt-0.5 size-3.5 shrink-0" /> Please confirm before submitting.</p>
                  )}
                </div>
              </>
            )}

            {attempted && errorCount > 0 && (
              <div role="alert" className="mt-8 flex items-start gap-2 rounded-2xl bg-red-50 px-4 py-3 text-sm text-danger">
                <Alert className="mt-0.5 size-4 shrink-0" />
                {errorCount === 1 ? 'One answer needs your attention.' : `${errorCount} answers need your attention.`}
              </div>
            )}
            {submitError && (
              <div role="alert" className="mt-8 flex items-start gap-2 rounded-2xl bg-red-50 px-4 py-3 text-sm text-danger">
                <Alert className="mt-0.5 size-4 shrink-0" />
                {submitError}
              </div>
            )}

            <div className="mt-10 flex flex-col-reverse gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
              {step > 0 ? (
                <button type="button" onClick={back} className="btn-ghost" disabled={submitting}>
                  <ArrowLeft /> Previous
                </button>
              ) : (
                <Link to="/" className="btn-ghost"><ArrowLeft /> Home</Link>
              )}
              {isReview ? (
                <button type="submit" className="btn-primary min-w-48" disabled={submitting || uploading} aria-busy={submitting}>
                  {submitting ? (<><span className="spinner" /> Submitting…</>) : (<>Submit project brief <ArrowRight /></>)}
                </button>
              ) : (
                <button type="submit" className="btn-primary min-w-40" disabled={uploading}>
                  {uploading ? (<><span className="spinner" /> Uploading…</>) : returnToReview ? (<>Save & return to review <ArrowRight /></>) : (<>{step === STEPS.length - 1 ? 'Review answers' : 'Continue'} <ArrowRight /></>)}
                </button>
              )}
            </div>
          </form>

          <p className="mt-6 text-center text-[13px] text-muted lg:text-left">
            Your answers save automatically on this device. Fields marked * are required.
          </p>
        </main>
      </div>
    </div>
  )
}

function SaveIndicator({ state }: { state: 'idle' | 'saving' | 'saved' | 'failed' }) {
  if (state === 'idle') return null
  return (
    <span aria-live="polite" className={`inline-flex items-center gap-1.5 text-[13px] ${state === 'failed' ? 'text-danger' : 'text-muted'}`}>
      {state === 'saving' && (<><span className="spinner size-3" /> Saving</>)}
      {state === 'saved' && (<><Check className="size-3.5" /> Saved</>)}
      {state === 'failed' && (<><Alert className="size-3.5" /> Not saved on this device</>)}
    </span>
  )
}
