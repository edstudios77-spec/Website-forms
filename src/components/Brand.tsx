import { Link } from 'react-router-dom'

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="group inline-flex items-center gap-2.5" aria-label="Baiden Creatives home">
      <span className="grid size-8 place-items-center rounded-[10px] bg-ink text-[12px] font-bold tracking-tight text-white">
        BC
      </span>
      <span className="text-[15px] font-semibold tracking-tight">
        Baiden <span className="font-normal text-muted">Creatives</span>
      </span>
    </Link>
  )
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="container-page flex flex-col gap-3 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>© {new Date().getFullYear()} Baiden Creatives. Website design, development & graphic design.</p>
        <a href="https://baidencreatives.org" className="hover:text-ink" target="_blank" rel="noreferrer">
          baidencreatives.org
        </a>
      </div>
    </footer>
  )
}
