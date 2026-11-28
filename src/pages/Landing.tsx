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
          <span className="text-sm text-muted">Website design &amp; development</span>
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        <section className="container-page flex flex-1 flex-col items-center justify-center py-20 text-center sm:py-28">
          <div className="mx-auto max-w-2xl">
            <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Let’s Build Something Great.</h1>
            <p className="mt-5 text-lg leading-relaxed text-muted">
              Every great website starts with a clear vision. Tell us about your business, your goals and what you want
              your website to achieve. We’ll take it from there.
            </p>
            <div className="mt-8 flex flex-col items-center gap-3">
              <Link to="/brief" className="btn-primary">
                {hasDraft ? 'Continue Your Project Brief' : 'Start Your Project Brief'}
              </Link>
              <span className="text-sm text-muted">Takes about 5–10 minutes</span>
            </div>
          </div>

          <figure className="mx-auto mt-16 max-w-xl border-t border-line pt-8">
            <blockquote className="text-lg leading-relaxed">
              “People do business with people they know, like and trust. We don’t just build websites. What we build is
              credibility.”
            </blockquote>
            <figcaption className="mt-3 text-sm text-muted">Michael, Daniel &amp; David, Trustworthy</figcaption>
          </figure>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
