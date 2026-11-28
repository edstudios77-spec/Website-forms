import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AdminLayout, StatusBadge } from './AdminLayout'
import { Alert, Download, Search } from '../../components/Icons'
import { CATEGORIES, STATUSES, formatDate, statusLabel } from '../../form/schema'
import { api } from '../../lib/api'
import { useAdminApi } from '../../lib/auth'
import { download } from '../../lib/export'
import { answersCsv, buildZip, fetchAllBriefs } from '../../lib/briefExport'
import { AllAnswers } from './AllAnswers'

type Row = {
  id: string
  reference: string
  project_name: string
  categories: string[]
  status: string
  budget: string | null
  urgency: string | null
  launch_date: string | null
  created_at: string
  client_name: string
  company_name: string
  email: string
  phone: string
  country: string
  file_count: number
}
type ListResponse = { rows: Row[]; total: number; pageSize: number; stats: Record<string, number> }

/** Turn the URL filters into API query params (dates become local-day boundaries). */
function apiParams(params: URLSearchParams, extra: Record<string, string> = {}, withPage = true) {
  const out = new URLSearchParams()
  for (const k of ['q', 'status', 'type', ...(withPage ? ['page'] : [])]) {
    const v = params.get(k)
    if (v) out.set(k, v)
  }
  const from = params.get('from')
  if (from) out.set('from', new Date(`${from}T00:00:00`).toISOString())
  const to = params.get('to')
  if (to) {
    const end = new Date(`${to}T00:00:00`)
    end.setDate(end.getDate() + 1)
    out.set('to', end.toISOString())
  }
  for (const [k, v] of Object.entries(extra)) out.set(k, v)
  return out.toString()
}

export default function Dashboard() {
  const [params, setParams] = useSearchParams()
  const call = useAdminApi()
  const [data, setData] = useState<ListResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [search, setSearch] = useState(params.get('q') ?? '')
  const page = Math.max(1, Number(params.get('page') ?? 1))
  const view = params.get('view') ?? ''
  const paramKey = params.toString()

  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params)
    if (v) p.set(k, v)
    else p.delete(k)
    if (k !== 'page') p.delete('page')
    if (k === 'view') p.delete('page')
    setParams(p, { replace: true })
  }

  // Debounced search box → URL
  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get('q') ?? '') !== search) set('q', search)
    }, 300)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    call(() => api<ListResponse>(`/api/admin/submissions?${apiParams(new URLSearchParams(paramKey))}`))
      .then((r) => active && setData(r))
      .catch((e) => active && setError((e as Error).message))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [paramKey, call])

  const [progress, setProgress] = useState<string | null>(null)
  const filterQuery = apiParams(new URLSearchParams(paramKey), {}, false)
  const stamp = () => new Date().toISOString().slice(0, 10)

  const exportAnswers = async () => {
    setExporting(true)
    setError(null)
    try {
      setProgress('Collecting answers')
      const briefs = await call(() => fetchAllBriefs(filterQuery, (n, t) => setProgress(`Collecting answers (${n} of ${t})`)))
      download(`Trustworthy briefs ${stamp()}.csv`, answersCsv(briefs), 'text/csv')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setExporting(false)
      setProgress(null)
    }
  }

  const exportEverything = async () => {
    setExporting(true)
    setError(null)
    try {
      setProgress('Collecting answers')
      const briefs = await call(() => fetchAllBriefs(filterQuery, (n, t) => setProgress(`Collecting answers (${n} of ${t})`)))
      const zip = await buildZip(briefs, setProgress)
      download(`Trustworthy briefs ${stamp()}.zip`, zip)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setExporting(false)
      setProgress(null)
    }
  }

  const rows = data?.rows ?? []
  const total = data?.total ?? 0
  const stats = data?.stats ?? {}
  const pageSize = data?.pageSize ?? 25
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const hasFilters = ['q', 'status', 'type', 'from', 'to'].some((k) => params.get(k))
  const inProgress = useMemo(
    () => ['under_review', 'awaiting_client_response', 'quotation_sent', 'approved', 'in_development'].reduce((n, k) => n + (stats[k] ?? 0), 0),
    [stats],
  )

  return (
    <AdminLayout>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="text-2xl font-semibold">Project briefs</h1>
        <div className="flex flex-wrap items-center gap-2">
          {progress && <span className="text-sm text-muted" aria-live="polite">{progress}</span>}
          <button className="btn-secondary btn-sm" onClick={exportAnswers} disabled={exporting || total === 0}>
            <Download /> Answers spreadsheet
          </button>
          <button className="btn-primary btn-sm" onClick={exportEverything} disabled={exporting || total === 0}>
            {exporting ? <span className="spinner" /> : <Download />} Download everything
          </button>
        </div>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { k: '', label: 'All briefs', v: stats.all },
          { k: 'new_submission', label: 'New', v: stats.new_submission },
          { k: null, label: 'In progress', v: inProgress },
          { k: 'completed', label: 'Completed', v: stats.completed },
        ].map((s) => {
          const content = (
            <>
              <dt className="text-sm text-muted">{s.label}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{data ? (s.v ?? 0) : '–'}</dd>
            </>
          )
          return s.k === null ? (
            <div key={s.label} className="card p-4">{content}</div>
          ) : (
            <button key={s.label} type="button" onClick={() => set('status', s.k!)} className={`card p-4 text-left transition-colors hover:border-neutral-500 ${(params.get('status') ?? '') === s.k ? 'border-ink' : ''}`}>
              {content}
            </button>
          )
        })}
      </dl>

      {/* Filters */}
      <div className="card mt-6 grid gap-3 p-4 md:grid-cols-[1.6fr_1fr_1fr_auto_auto]">
        <label className="relative">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" />
          <input className="input pl-10" placeholder="Search client, project or reference" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label>
          <span className="sr-only">Status</span>
          <select className="input" value={params.get('status') ?? ''} onChange={(e) => set('status', e.target.value)}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        <label>
          <span className="sr-only">Project type</span>
          <select className="input" value={params.get('type') ?? ''} onChange={(e) => set('type', e.target.value)}>
            <option value="">All project types</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-sm text-muted">From</span>
          <input type="date" className="input md:w-40" value={params.get('from') ?? ''} onChange={(e) => set('from', e.target.value)} />
        </label>
        <label className="flex items-center gap-2">
          <span className="text-sm text-muted">To</span>
          <input type="date" className="input md:w-40" value={params.get('to') ?? ''} onChange={(e) => set('to', e.target.value)} />
        </label>
      </div>
      {hasFilters && (
        <button
          type="button"
          className="mt-3 text-sm text-muted underline-offset-4 hover:text-ink hover:underline"
          onClick={() => {
            setSearch('')
            setParams(view ? { view } : {}, { replace: true })
          }}
        >
          Clear filters
        </button>
      )}

      {error && (
        <p role="alert" className="mt-6 flex items-center gap-2 rounded-md bg-red-50 px-4 py-3 text-sm text-danger"><Alert /> {error}</p>
      )}

      <div className="mt-6 flex gap-1 border-b border-line" role="tablist" aria-label="View">
        {[
          ['', 'List'],
          ['answers', 'All answers'],
        ].map(([v, label]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            onClick={() => set('view', v)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${view === v ? 'border-ink text-ink' : 'border-transparent text-muted hover:text-ink'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === 'answers' ? (
        <AllAnswers query={filterQuery} page={page} onPage={(p) => set('page', String(p))} />
      ) : (
        <>
      <div className="card mt-6 overflow-hidden">
        {loading && !data ? (
          <div className="grid h-48 place-items-center text-muted"><span className="spinner size-6" aria-label="Loading" /></div>
        ) : rows.length === 0 ? (
          <div className="grid h-48 place-items-center px-6 text-center text-muted">
            {hasFilters ? 'No briefs match these filters.' : 'No project briefs yet.'}
          </div>
        ) : (
          <div className={loading ? 'opacity-60' : ''}>
            {/* Table (desktop) */}
            <table className="hidden w-full text-sm md:table">
              <thead className="border-b border-line bg-wash text-left text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Reference</th>
                  <th className="px-4 py-2.5 font-medium">Client / project</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 font-medium">Budget</th>
                  <th className="px-4 py-2.5 font-medium">Submitted</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id} className="relative hover:bg-wash">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Link to={`/admin/briefs/${r.id}`} className="font-medium after:absolute after:inset-0">{r.reference}</Link>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{r.project_name}</p>
                      <p className="text-muted">{r.client_name} · {r.company_name}</p>
                    </td>
                    <td className="max-w-56 px-4 py-3 text-muted"><span className="line-clamp-2">{r.categories.join(', ')}</span></td>
                    <td className="px-4 py-3 text-muted">{r.budget ?? '-'}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted">{formatDate(r.created_at)}</td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} label={statusLabel(r.status)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* List (mobile) */}
            <ul className="divide-y divide-line md:hidden">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link to={`/admin/briefs/${r.id}`} className="block p-4 active:bg-wash">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs text-muted">{r.reference}</span>
                      <StatusBadge status={r.status} label={statusLabel(r.status)} />
                    </div>
                    <p className="mt-1.5 font-medium">{r.project_name}</p>
                    <p className="text-sm text-muted">{r.client_name} · {formatDate(r.created_at)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {pages > 1 && (
        <nav className="mt-6 flex items-center justify-between text-sm" aria-label="Pagination">
          <span className="text-muted">
            {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
          </span>
          <div className="flex gap-2">
            <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => set('page', String(page - 1))}>Previous</button>
            <button className="btn-secondary btn-sm" disabled={page >= pages} onClick={() => set('page', String(page + 1))}>Next</button>
          </div>
        </nav>
      )}
        </>
      )}
    </AdminLayout>
  )
}
