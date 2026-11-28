import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AdminLayout, StatusBadge } from './AdminLayout'
import { Alert, Download, Search } from '../../components/Icons'
import { CATEGORIES, STATUSES, formatDate, statusLabel } from '../../form/schema'
import { supabase } from '../../lib/supabase'
import { download, toCsv } from '../../lib/export'

const PAGE = 25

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
  note_count: number
}

const sanitize = (q: string) => q.replace(/[,()*%\\"':]/g, ' ').trim().slice(0, 80)

function buildQuery(params: URLSearchParams, select = '*', count = false) {
  let q = supabase.from('submission_index').select(select, count ? { count: 'exact' } : undefined)
  const text = sanitize(params.get('q') ?? '')
  if (text) {
    const like = `%${text}%`
    q = q.or(
      ['client_name', 'company_name', 'project_name', 'reference', 'email'].map((c) => `${c}.ilike.${like}`).join(','),
    )
  }
  const status = params.get('status')
  if (status) q = q.eq('status', status)
  const cat = params.get('type')
  if (cat) q = q.contains('categories', [cat])
  const from = params.get('from')
  if (from) q = q.gte('created_at', new Date(`${from}T00:00:00`).toISOString())
  const to = params.get('to')
  if (to) {
    const end = new Date(`${to}T00:00:00`)
    end.setDate(end.getDate() + 1)
    q = q.lt('created_at', end.toISOString())
  }
  return q.order('created_at', { ascending: false })
}

export default function Dashboard() {
  const [params, setParams] = useSearchParams()
  const [rows, setRows] = useState<Row[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [stats, setStats] = useState<Record<string, number>>({})
  const [exporting, setExporting] = useState(false)
  const [search, setSearch] = useState(params.get('q') ?? '')
  const page = Math.max(1, Number(params.get('page') ?? 1))
  const paramKey = params.toString()

  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params)
    if (v) p.set(k, v)
    else p.delete(k)
    if (k !== 'page') p.delete('page')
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
    const p = new URLSearchParams(paramKey)
    buildQuery(p, '*', true)
      .range((page - 1) * PAGE, page * PAGE - 1)
      .then(({ data, error, count }) => {
        if (!active) return
        if (error) setError(error.message)
        else {
          setRows((data ?? []) as unknown as Row[])
          setTotal(count ?? 0)
        }
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [paramKey, page])

  useEffect(() => {
    supabase
      .from('submissions')
      .select('status')
      .then(({ data }) => {
        const s: Record<string, number> = { all: data?.length ?? 0 }
        for (const r of data ?? []) s[r.status] = (s[r.status] ?? 0) + 1
        setStats(s)
      })
  }, [])

  const exportCsv = async () => {
    setExporting(true)
    const { data, error } = await buildQuery(new URLSearchParams(paramKey)).range(0, 4999)
    setExporting(false)
    if (error) return setError(error.message)
    const list = (data ?? []) as unknown as Row[]
    const csv = toCsv(
      list.map((r) => ({
        Reference: r.reference,
        Submitted: new Date(r.created_at).toISOString(),
        Status: statusLabel(r.status),
        Project: r.project_name,
        Client: r.client_name,
        Company: r.company_name,
        Email: r.email,
        Phone: r.phone,
        Country: r.country,
        Categories: r.categories,
        Budget: r.budget,
        Urgency: r.urgency,
        'Launch date': r.launch_date,
        Files: r.file_count,
      })),
    )
    download(`baiden-briefs-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv')
  }

  const pages = Math.max(1, Math.ceil(total / PAGE))
  const hasFilters = ['q', 'status', 'type', 'from', 'to'].some((k) => params.get(k))
  const active = useMemo(
    () => (stats.under_review ?? 0) + (stats.awaiting_client_response ?? 0) + (stats.quotation_sent ?? 0) + (stats.approved ?? 0) + (stats.in_development ?? 0),
    [stats],
  )

  return (
    <AdminLayout>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Dashboard</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Project briefs</h1>
        </div>
        <button className="btn-secondary btn-sm self-start sm:self-auto" onClick={exportCsv} disabled={exporting || total === 0}>
          {exporting ? <span className="spinner" /> : <Download />} Export CSV
        </button>
      </div>

      <dl className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { k: '', label: 'All briefs', v: stats.all },
          { k: 'new_submission', label: 'New', v: stats.new_submission },
          { k: '', label: 'In progress', v: active, noLink: true },
          { k: 'completed', label: 'Completed', v: stats.completed },
        ].map((s) => {
          const content = (
            <>
              <dt className="text-sm text-muted">{s.label}</dt>
              <dd className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{s.v ?? '–'}</dd>
            </>
          )
          return s.noLink ? (
            <div key={s.label} className="card p-5">{content}</div>
          ) : (
            <button key={s.label} type="button" onClick={() => set('status', s.k)} className={`card p-5 text-left transition-colors hover:border-ink ${(params.get('status') ?? '') === s.k ? 'border-ink' : ''}`}>
              {content}
            </button>
          )
        })}
      </dl>

      {/* Filters */}
      <div className="card mt-6 grid gap-3 p-4 md:grid-cols-[1.6fr_1fr_1fr_auto_auto]">
        <label className="relative">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" />
          <input className="input h-11 pl-10" placeholder="Search client, project or reference" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label>
          <span className="sr-only">Status</span>
          <select className="input h-11" value={params.get('status') ?? ''} onChange={(e) => set('status', e.target.value)}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        <label>
          <span className="sr-only">Project type</span>
          <select className="input h-11" value={params.get('type') ?? ''} onChange={(e) => set('type', e.target.value)}>
            <option value="">All project types</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-sm text-muted">From</span>
          <input type="date" className="input h-11 md:w-40" value={params.get('from') ?? ''} onChange={(e) => set('from', e.target.value)} />
        </label>
        <label className="flex items-center gap-2">
          <span className="text-sm text-muted">To</span>
          <input type="date" className="input h-11 md:w-40" value={params.get('to') ?? ''} onChange={(e) => set('to', e.target.value)} />
        </label>
      </div>
      {hasFilters && (
        <button
          type="button"
          className="mt-3 text-sm text-muted underline-offset-4 hover:text-ink hover:underline"
          onClick={() => {
            setSearch('')
            setParams({}, { replace: true })
          }}
        >
          Clear filters
        </button>
      )}

      {error && (
        <p role="alert" className="mt-6 flex items-center gap-2 rounded-2xl bg-red-50 px-4 py-3 text-sm text-danger"><Alert /> {error}</p>
      )}

      {/* Results */}
      <div className="card mt-6 overflow-hidden">
        {loading ? (
          <div className="grid h-48 place-items-center text-muted"><span className="spinner size-6" aria-label="Loading" /></div>
        ) : rows.length === 0 ? (
          <div className="grid h-48 place-items-center px-6 text-center text-muted">
            {hasFilters ? 'No briefs match these filters.' : 'No project briefs yet. Share your brief link with clients to get started.'}
          </div>
        ) : (
          <>
            {/* Table (desktop) */}
            <table className="hidden w-full text-sm md:table">
              <thead className="border-b border-line bg-wash/60 text-left text-[12px] tracking-wide text-muted uppercase">
                <tr>
                  <th className="px-5 py-3 font-medium">Reference</th>
                  <th className="px-5 py-3 font-medium">Client / project</th>
                  <th className="px-5 py-3 font-medium">Type</th>
                  <th className="px-5 py-3 font-medium">Budget</th>
                  <th className="px-5 py-3 font-medium">Submitted</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id} className="group relative hover:bg-wash/60">
                    <td className="px-5 py-4 font-mono text-[13px]">
                      <Link to={`/admin/briefs/${r.id}`} className="after:absolute after:inset-0">{r.reference}</Link>
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-medium">{r.project_name}</p>
                      <p className="text-muted">{r.client_name} · {r.company_name}</p>
                    </td>
                    <td className="max-w-56 px-5 py-4 text-muted"><span className="line-clamp-2">{r.categories.join(', ')}</span></td>
                    <td className="px-5 py-4 text-muted">{r.budget ?? '—'}</td>
                    <td className="px-5 py-4 whitespace-nowrap text-muted">{formatDate(r.created_at)}</td>
                    <td className="px-5 py-4"><StatusBadge status={r.status} label={statusLabel(r.status)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* Cards (mobile) */}
            <ul className="divide-y divide-line md:hidden">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link to={`/admin/briefs/${r.id}`} className="block p-4 active:bg-wash">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-xs text-muted">{r.reference}</span>
                      <StatusBadge status={r.status} label={statusLabel(r.status)} />
                    </div>
                    <p className="mt-2 font-medium">{r.project_name}</p>
                    <p className="text-sm text-muted">{r.client_name} · {formatDate(r.created_at)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {pages > 1 && (
        <nav className="mt-6 flex items-center justify-between text-sm" aria-label="Pagination">
          <span className="text-muted">
            {(page - 1) * PAGE + 1}–{Math.min(page * PAGE, total)} of {total}
          </span>
          <div className="flex gap-2">
            <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => set('page', String(page - 1))}>Previous</button>
            <button className="btn-secondary btn-sm" disabled={page >= pages} onClick={() => set('page', String(page + 1))}>Next</button>
          </div>
        </nav>
      )}
    </AdminLayout>
  )
}
