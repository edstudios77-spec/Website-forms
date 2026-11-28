import { Link } from 'react-router-dom'
import { Logo, SiteFooter } from '../components/Brand'
import { loadDraft } from '../lib/draft'

const PREPARE = [
  'Your business and contact details',
  'What the website should achieve and who it is for',
  'Links to websites you like',
  'Logo, brand colours, images or written content, if available',
  'Domain and hosting details, if you have them',
  'An approximate budget and timeline',
]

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

        <section className="border-t border-line bg-wash">
          <div className="container-page grid gap-12 py-14 sm:py-16 md:grid-cols-2">
            <div>
              <h2 className="text-lg font-semibold">About this form</h2>
              <p className="mt-3 leading-relaxed text-muted">
                Baiden Creatives designs and develops websites for companies, startups and small businesses. This form
                collects the information we need to prepare an accurate proposal, timeline and quotation for your
                project.
              </p>
              <p className="mt-3 leading-relaxed text-muted">
                Your answers are saved on this device as you go, so you can close the page and continue later. You will
                be able to review everything before you submit.
              </p>
            </div>
            <div>
              <h2 className="text-lg font-semibold">Before you start</h2>
              <p className="mt-3 text-muted">It helps to have the following to hand:</p>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-muted marker:text-neutral-400">
                {PREPARE.map((p) => <li key={p}>{p}</li>)}
              </ul>
              <p className="mt-3 text-sm text-muted">If you don’t have everything yet, answer what you can.</p>
            </div>
          </div>
        </section>

        <section className="container-page py-12">
          <h2 className="text-lg font-semibold">Privacy</h2>
          <p className="mt-3 max-w-3xl leading-relaxed text-muted">
            The information and files you submit are stored securely and are only accessible to authorised Baiden
            Creatives staff. We use them solely to plan and quote your project and do not share them with third parties.
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
