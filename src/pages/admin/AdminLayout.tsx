import type { ReactNode } from 'react'
import { Logo } from '../../components/Brand'
import { useAuth } from '../../lib/auth'

export function AdminLayout({ children }: { children: ReactNode }) {
  const { session, signOut } = useAuth()
  return (
    <div className="min-h-dvh bg-wash">
      <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur print:hidden">
        <div className="container-page flex h-16 items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Logo to="/admin" />
            <span className="hidden border-l border-line pl-3 text-sm text-muted sm:inline">Admin</span>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-muted md:inline">{session?.user.email}</span>
            <button className="btn-secondary btn-sm" onClick={signOut}>Sign out</button>
          </div>
        </div>
      </header>
      <main className="container-page py-8 sm:py-10">{children}</main>
    </div>
  )
}

const STATUS_STYLE: Record<string, string> = {
  new_submission: 'bg-blue-50 text-blue-800',
  under_review: 'bg-neutral-200 text-ink',
  awaiting_client_response: 'bg-amber-100 text-amber-900',
  quotation_sent: 'bg-sky-100 text-sky-900',
  approved: 'bg-emerald-100 text-emerald-900',
  in_development: 'bg-violet-100 text-violet-900',
  completed: 'bg-neutral-800 text-white',
  cancelled: 'bg-neutral-100 text-neutral-500',
}

export function StatusBadge({ status, label }: { status: string; label: string }) {
  return (
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS_STYLE[status] ?? 'bg-neutral-100'}`}>
      {label}
    </span>
  )
}
