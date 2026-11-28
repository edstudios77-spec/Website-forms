import { Link } from 'react-router-dom'

export const BRAND = 'Trustworthy'

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="text-[18px] font-bold tracking-tight text-ink" aria-label={`${BRAND} home`}>
      {BRAND}
    </Link>
  )
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="container-page flex flex-col gap-1 py-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>© {new Date().getFullYear()} {BRAND}</p>
        <p>
          Websites by Michael, Daniel &amp; David
          <span className="mx-2 text-line">|</span>
          <Link to="/admin" className="hover:text-ink">Staff login</Link>
        </p>
      </div>
    </footer>
  )
}
