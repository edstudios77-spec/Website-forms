import { Link } from 'react-router-dom'

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="text-[17px] font-semibold tracking-tight text-ink" aria-label="Baiden Creatives home">
      Baiden Creatives
    </Link>
  )
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="container-page flex flex-col gap-2 py-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>© {new Date().getFullYear()} Baiden Creatives</p>
        <a href="https://baidencreatives.org" className="hover:text-ink" target="_blank" rel="noreferrer">
          baidencreatives.org
        </a>
      </div>
    </footer>
  )
}
