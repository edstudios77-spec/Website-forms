import { Link } from 'react-router-dom'
import { Logo, SiteFooter } from '../components/Brand'
import { ArrowRight, Clock, Lock, Save } from '../components/Icons'
import { loadDraft } from '../lib/draft'

const PREPARE = [
  { t: 'Your business details', d: 'Company name, contact details, industry and location.' },
  { t: 'Your goals', d: 'What the website should achieve and who it is for.' },
  { t: 'Inspiration', d: 'Links or screenshots of websites you admire.' },
  { t: 'Brand assets', d: 'Logo, colours, images or content — if you have them.' },
  { t: 'Domain & hosting', d: 'Whether you already own a domain or hosting plan.' },
  { t: 'Budget & timeline', d: 'A rough budget range and when you’d like to launch.' },
]

const STEPS = [
  'Client information',
  'Website overview',
  'Website category',
  'Design preferences',
  'Website pages',
  'Features & functionality',
  'Content & brand assets',
  'Domain & technical',
  'Budget & timeline',
  'Review & submit',
]

export default function Landing() {
  const draft = loadDraft()
  const hasDraft = draft && Object.keys(draft.answers).length > 0

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="container-page flex h-20 items-center justify-between">
        <Logo />
        <Link to="/brief" className="btn-secondary btn-sm hidden sm:inline-flex">
          {hasDraft ? 'Resume brief' : 'Start brief'}
        </Link>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="container-page pt-12 pb-20 sm:pt-24 sm:pb-28">
          <p className="eyebrow animate-rise">Client project brief</p>
          <h1 className="animate-rise mt-5 max-w-4xl text-[44px] leading-[1.02] font-semibold tracking-[-0.035em] sm:text-7xl md:text-[88px]" style={{ animationDelay: '60ms' }}>
            Let’s Build Something Great.
          </h1>
          <p className="animate-rise mt-7 max-w-2xl text-lg leading-relaxed text-muted sm:text-xl" style={{ animationDelay: '120ms' }}>
            Every great website starts with a clear vision. Tell us about your business, your goals and what you want
            your website to achieve. We’ll take it from there.
          </p>
          <div className="animate-rise mt-10 flex flex-col gap-3 sm:flex-row sm:items-center" style={{ animationDelay: '180ms' }}>
            <Link to="/brief" className="btn-primary h-14 px-8 text-base">
              {hasDraft ? 'Continue Your Project Brief' : 'Start Your Project Brief'}
              <ArrowRight />
            </Link>
            {hasDraft && (
              <span className="text-sm text-muted sm:ml-3">
                Your progress was saved {new Date(draft!.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.
              </span>
            )}
          </div>

          <dl className="animate-rise mt-16 grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:grid-cols-3" style={{ animationDelay: '240ms' }}>
            {[
              { icon: <Clock />, t: '5–10 minutes', d: 'Ten short sections. Most clients finish in one sitting.' },
              { icon: <Save />, t: 'Progress is saved', d: 'Close the tab and come back — your answers stay on this device.' },
              { icon: <Lock />, t: 'Private & secure', d: 'Your brief is encrypted in transit and only seen by our team.' },
            ].map((x) => (
              <div key={x.t} className="bg-white p-6 sm:p-7">
                <dt className="flex items-center gap-3 font-medium">
                  <span className="grid size-10 place-items-center rounded-full bg-wash">{x.icon}</span>
                  {x.t}
                </dt>
                <dd className="mt-3 text-[15px] leading-relaxed text-muted">{x.d}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Intro */}
        <section className="border-t border-line bg-wash">
          <div className="container-page grid gap-12 py-20 sm:py-28 md:grid-cols-[1fr_1.2fr]">
            <div>
              <p className="eyebrow">Why a brief</p>
              <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">A clear start makes a better website.</h2>
            </div>
            <div className="space-y-5 text-lg leading-relaxed text-muted">
              <p>
                Baiden Creatives designs and builds websites for corporate teams, startups, entrepreneurs and small
                businesses. Before we design anything, we want to understand your business properly.
              </p>
              <p>
                This brief replaces long back-and-forth messages with one structured conversation. Your answers help us
                prepare an accurate proposal, timeline and quotation — and make sure nothing important is missed.
              </p>
            </div>
          </div>
        </section>

        {/* Prepare */}
        <section className="container-page py-20 sm:py-28">
          <div className="grid gap-12 md:grid-cols-[1fr_1.2fr]">
            <div>
              <p className="eyebrow">Before you begin</p>
              <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">What to have ready.</h2>
              <p className="mt-4 max-w-sm text-muted">
                Don’t have everything? That’s fine — answer what you can and we’ll fill the gaps together.
              </p>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2">
              {PREPARE.map((p, i) => (
                <li key={p.t} className="card p-5">
                  <span className="font-mono text-xs text-muted">{String(i + 1).padStart(2, '0')}</span>
                  <p className="mt-3 font-medium">{p.t}</p>
                  <p className="mt-1 text-[15px] text-muted">{p.d}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Process */}
        <section className="bg-ink text-white">
          <div className="container-page py-20 sm:py-28">
            <div className="grid gap-12 md:grid-cols-[1fr_1.2fr]">
              <div>
                <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-neutral-400">What’s inside</p>
                <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">Ten focused sections.</h2>
                <p className="mt-4 max-w-sm text-neutral-400">
                  You’ll review every answer before submitting, and receive a project reference number for your records.
                </p>
              </div>
              <ol className="grid gap-x-8 sm:grid-cols-2">
                {STEPS.map((s, i) => (
                  <li key={s} className="flex items-baseline gap-4 border-b border-white/10 py-4">
                    <span className="font-mono text-xs text-neutral-500">{String(i + 1).padStart(2, '0')}</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="mt-16 flex flex-col items-start justify-between gap-6 rounded-3xl border border-white/10 p-8 sm:flex-row sm:items-center">
              <div>
                <p className="text-xl font-medium">Ready when you are.</p>
                <p className="mt-1 text-neutral-400">It takes about 5–10 minutes.</p>
              </div>
              <Link to="/brief" className="btn bg-white text-ink hover:bg-neutral-200">
                Start Your Project Brief <ArrowRight />
              </Link>
            </div>
          </div>
        </section>

        {/* Privacy */}
        <section className="container-page py-16">
          <div className="flex items-start gap-4 text-[15px] leading-relaxed text-muted">
            <Lock className="mt-0.5 size-5 shrink-0 text-ink" />
            <p className="max-w-3xl">
              <span className="font-medium text-ink">Your privacy matters.</span> The information and files you share
              are stored securely, are only accessible to authorised members of the Baiden Creatives team, and are used
              solely to plan and quote your project. We never sell or share your details.
            </p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
