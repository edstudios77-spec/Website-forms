import { Link } from 'react-router-dom'
import { Logo, SiteFooter } from '../components/Brand'
import { loadDraft } from '../lib/draft'

export default function Landing() {
  const draft = loadDraft()
  const hasDraft = Boolean(draft && Object.keys(draft.answers).length > 0)

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-line">
        <div className="container-page flex h-16 items-center justify-between">
          <Logo />
          <a href="https://baidencreatives.org" className="text-sm text-muted hover:text-ink" target="_blank" rel="noreferrer">
            Main website
          </a>
        </div>
      </header>

      <main className="flex-1">
        <section className="container-page py-16 sm:py-24">
          <div className="max-w-2xl">
            <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Let’s Build Something Great.</h1>
            <p className="mt-5 text-lg leading-relaxed text-muted">
              Every great website starts with a clear vision. Tell us about your business, your goals and what you want
              your website to achieve. We’ll take it from there.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link to="/brief" className="btn-primary">
                {hasDraft ? 'Continue Your Project Brief' : 'Start Your Project Brief'}
              </Link>
              <span className="text-sm text-muted">Takes about 5–10 minutes</span>
            </div>
          </div>
        </section>

      </main>

      <SiteFooter />
    </div>
  )
}
