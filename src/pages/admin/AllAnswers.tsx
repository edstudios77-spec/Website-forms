import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { StatusBadge } from './AdminLayout'
import { Alert, Download } from '../../components/Icons'
import { ReviewSummary } from '../../form/Review'
import { statusLabel } from '../../form/schema'
import { api } from '../../lib/api'
import { useAdminApi } from '../../lib/auth'
import type { FullBrief } from '../../lib/briefExport'
import { formatBytes } from '../../lib/upload'

type Page = { rows: FullBrief[]; total: number; pageSize: number }

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** Every brief with its complete answers, one after another. */
export function AllAnswers({ query, page, onPage }: { query: string; page: number; onPage: (p: number) => void }) {
  const call = useAdminApi()
  const [data, setData] = useState<Page | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<Record<string, boolean>>({})

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    const qs = new URLSearchParams(query)
    qs.set('full', '1')
    qs.set('page', String(page))
    call(() => api<Page>(`/api/admin/submissions?${qs}`))
      .then((r) => {
        if (!active) return
        setData(r)
        setOpen(Object.fromEntries(r.rows.map((b) => [b.id, true])))
      })
      .catch((e) => active && setError((e as Error).message))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [query, page, call])

  if (loading && !data) return <div className="card mt-6 grid h-48 place-items-center text-muted"><span className="spinner size-6" aria-label="Loading" /></div>
  if (error) return <p role="alert" className="mt-6 flex items-center gap-2 rounded-md bg-red-50 px-4 py-3 text-sm text-danger"><Alert /> {error}</p>
  if (!data || data.rows.length === 0) return <div className="card mt-6 grid h-48 place-items-center text-muted">No briefs to show.</div>

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize))
  const allOpen = data.rows.every((b) => open[b.id])

  return (
    <div className={`mt-6 ${loading ? 'opacity-60' : ''}`}>
      <div className="mb-3 flex items-center justify-between text-sm">
        <span className="text-muted">
          Showing {(page - 1) * data.pageSize + 1}–{Math.min(page * data.pageSize, data.total)} of {data.total}
        </span>
        <button type="button" className="text-muted underline-offset-4 hover:text-ink hover:underline" onClick={() => setOpen(Object.fromEntries(data.rows.map((b) => [b.id, !allOpen])))}>
          {allOpen ? 'Collapse all' : 'Expand all'}
        </button>
      </div>

      <div className="space-y-4">
        {data.rows.map((b) => (
          <article key={b.id} className="card overflow-hidden">
            <header className="flex flex-col gap-3 border-b border-line bg-wash px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <button type="button" className="min-w-0 text-left" onClick={() => setOpen((o) => ({ ...o, [b.id]: !o[b.id] }))} aria-expanded={open[b.id]}>
                <p className="text-xs text-muted">{b.reference} · {when(b.created_at)}</p>
                <p className="mt-0.5 font-semibold">{b.project_name}</p>
                <p className="text-sm text-muted">{b.client_name} · {b.company_name} · {b.email} · {b.phone}</p>
              </button>
              <div className="flex shrink-0 items-center gap-3">
                <StatusBadge status={b.status} label={statusLabel(b.status)} />
                <Link to={`/admin/briefs/${b.id}`} className="btn-secondary btn-sm">Open</Link>
              </div>
            </header>
            {open[b.id] && (
              <div className="p-5 sm:p-6">
                <ReviewSummary answers={b.answers} />
                {b.files.length > 0 && (
                  <div className="mt-6 border-t border-line pt-5">
                    <h3 className="text-sm font-semibold">Uploaded files</h3>
                    <ul className="mt-2 space-y-1.5 text-sm">
                      {b.files.map((f) => (
                        <li key={f.id}>
                          <a href={`/api/admin/file?id=${f.id}&download=1`} className="inline-flex items-center gap-2 underline-offset-4 hover:underline">
                            <Download className="size-3.5" /> {f.file_name}
                          </a>
                          <span className="text-muted"> · {formatBytes(f.size_bytes)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </article>
        ))}
      </div>

      {pages > 1 && (
        <nav className="mt-6 flex items-center justify-end gap-2 text-sm" aria-label="Pagination">
          <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
          <button className="btn-secondary btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
        </nav>
      )}
    </div>
  )
}
