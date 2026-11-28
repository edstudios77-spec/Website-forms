import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AdminLayout, StatusBadge } from './AdminLayout'
import { Alert, ArrowLeft, Download, Eye, FileIcon, X } from '../../components/Icons'
import { ReviewSummary } from '../../form/Review'
import { STATUSES, STEPS, displayValue, isVisible, statusLabel, type Answers } from '../../form/schema'
import { useAuth } from '../../lib/auth'
import { download, toCsv } from '../../lib/export'
import { BUCKET, supabase } from '../../lib/supabase'
import { formatBytes } from '../../lib/upload'

type Client = { full_name: string; company_name: string; email: string; phone: string; whatsapp: string | null; country: string; city: string | null; industry: string }
type Submission = {
  id: string
  reference: string
  project_name: string
  status: string
  answers: Answers
  created_at: string
  updated_at: string
  clients: Client
}
type Asset = { id: string; storage_path: string; file_name: string; mime_type: string | null; size_bytes: number | null; kind: string; created_at: string }
type Note = { id: string; body: string; author_id: string | null; author_email: string | null; created_at: string }
type History = { id: number; from_status: string | null; to_status: string; changed_at: string }

const dt = (s: string) => new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export default function SubmissionDetail() {
  const { id } = useParams()
  const { session } = useAuth()
  const [sub, setSub] = useState<Submission | null>(null)
  const [assets, setAssets] = useState<Asset[]>([])
  const [notes, setNotes] = useState<Note[]>([])
  const [history, setHistory] = useState<History[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [statusBusy, setStatusBusy] = useState(false)
  const [note, setNote] = useState('')
  const [noteBusy, setNoteBusy] = useState(false)
  const [preview, setPreview] = useState<{ url: string; asset: Asset } | null>(null)
  const [thumbs, setThumbs] = useState<Record<string, string>>({})

  const loadSide = useCallback(async () => {
    if (!id) return
    const [n, h] = await Promise.all([
      supabase.from('internal_notes').select('*').eq('submission_id', id).order('created_at', { ascending: false }),
      supabase.from('status_history').select('*').eq('submission_id', id).order('changed_at', { ascending: false }),
    ])
    setNotes((n.data ?? []) as Note[])
    setHistory((h.data ?? []) as History[])
  }, [id])

  useEffect(() => {
    if (!id) return
    let active = true
    ;(async () => {
      setLoading(true)
      const [s, a] = await Promise.all([
        supabase.from('submissions').select('id, reference, project_name, status, answers, created_at, updated_at, clients(*)').eq('id', id).maybeSingle(),
        supabase.from('submission_assets').select('*').eq('submission_id', id).order('created_at'),
      ])
      if (!active) return
      if (s.error) setError(s.error.message)
      else if (!s.data) setError('This brief could not be found.')
      else setSub(s.data as unknown as Submission)
      const list = (a.data ?? []) as Asset[]
      setAssets(list)
      setLoading(false)
      await loadSide()
      // Signed thumbnail URLs for images (short-lived).
      const imgs = list.filter((x) => x.mime_type?.startsWith('image/') && x.mime_type !== 'image/heic')
      if (imgs.length) {
        const { data } = await supabase.storage.from(BUCKET).createSignedUrls(imgs.map((x) => x.storage_path), 600)
        if (active && data) setThumbs(Object.fromEntries(data.filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl as string])))
      }
    })()
    return () => {
      active = false
    }
  }, [id, loadSide])

  const changeStatus = async (status: string) => {
    if (!sub || status === sub.status) return
    setStatusBusy(true)
    const prev = sub.status
    setSub({ ...sub, status })
    const { error } = await supabase.from('submissions').update({ status }).eq('id', sub.id)
    setStatusBusy(false)
    if (error) {
      setSub({ ...sub, status: prev })
      setError(`Could not update status: ${error.message}`)
    } else loadSide()
  }

  const addNote = async (e: FormEvent) => {
    e.preventDefault()
    if (!note.trim() || !sub || !session) return
    setNoteBusy(true)
    const { error } = await supabase
      .from('internal_notes')
      .insert({ submission_id: sub.id, body: note.trim(), author_id: session.user.id, author_email: session.user.email })
    setNoteBusy(false)
    if (error) setError(`Could not save note: ${error.message}`)
    else {
      setNote('')
      loadSide()
    }
  }

  const deleteNote = async (n: Note) => {
    if (!confirm('Delete this note?')) return
    const { error } = await supabase.from('internal_notes').delete().eq('id', n.id)
    if (error) setError(error.message)
    else loadSide()
  }

  const signed = async (a: Asset, asDownload = false) => {
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(a.storage_path, 300, asDownload ? { download: a.file_name } : undefined)
    if (error || !data) {
      setError(`Could not open file: ${error?.message ?? 'unknown error'}`)
      return null
    }
    return data.signedUrl
  }

  const open = async (a: Asset) => {
    const url = await signed(a)
    if (!url) return
    if (a.mime_type?.startsWith('image/') || a.mime_type === 'application/pdf') setPreview({ url, asset: a })
    else window.open(url, '_blank', 'noopener')
  }

  const dl = async (a: Asset) => {
    const url = await signed(a, true)
    if (url) window.location.href = url
  }

  const exportJson = () => {
    if (!sub) return
    const data = {
      reference: sub.reference,
      status: statusLabel(sub.status),
      submitted_at: sub.created_at,
      client: sub.clients,
      answers: sub.answers,
      files: assets.map(({ file_name, mime_type, size_bytes, kind }) => ({ file_name, mime_type, size_bytes, kind })),
      notes: notes.map(({ body, author_email, created_at }) => ({ body, author_email, created_at })),
    }
    download(`${sub.reference}.json`, JSON.stringify(data, null, 2), 'application/json')
  }

  const exportCsv = () => {
    if (!sub) return
    const rows: Record<string, unknown>[] = [
      { Section: 'Meta', Question: 'Reference', Answer: sub.reference },
      { Section: 'Meta', Question: 'Status', Answer: statusLabel(sub.status) },
      { Section: 'Meta', Question: 'Submitted', Answer: sub.created_at },
    ]
    for (const step of STEPS)
      for (const f of step.fields) {
        if (!isVisible(f, sub.answers)) continue
        const v = displayValue(f, sub.answers[step.id])
        rows.push({ Section: step.title, Question: f.label, Answer: v ?? '' })
      }
    download(`${sub.reference}.csv`, toCsv(rows, ['Section', 'Question', 'Answer']), 'text/csv')
  }

  if (loading)
    return (
      <AdminLayout>
        <div className="grid h-64 place-items-center text-muted"><span className="spinner size-6" aria-label="Loading" /></div>
      </AdminLayout>
    )

  if (!sub)
    return (
      <AdminLayout>
        <Link to="/admin" className="btn-ghost -ml-4"><ArrowLeft /> All briefs</Link>
        <p className="mt-6 flex items-center gap-2 rounded-2xl bg-red-50 px-4 py-3 text-sm text-danger"><Alert /> {error}</p>
      </AdminLayout>
    )

  const c = sub.clients
  const wa = (c.whatsapp || c.phone).replace(/[^\d]/g, '')

  return (
    <AdminLayout>
      <Link to="/admin" className="btn-ghost -ml-4 print:hidden"><ArrowLeft /> All briefs</Link>

      <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-mono text-sm text-muted">{sub.reference}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">{sub.project_name}</h1>
          <p className="mt-2 text-muted">
            {c.full_name} · {c.company_name} · Submitted {dt(sub.created_at)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <button className="btn-secondary btn-sm" onClick={exportCsv}><Download /> CSV</button>
          <button className="btn-secondary btn-sm" onClick={exportJson}><Download /> JSON</button>
          <button className="btn-secondary btn-sm" onClick={() => window.print()}>Print / PDF</button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-6 flex items-center justify-between gap-2 rounded-2xl bg-red-50 px-4 py-3 text-sm text-danger">
          <span className="flex items-center gap-2"><Alert /> {error}</span>
          <button onClick={() => setError(null)} aria-label="Dismiss"><X /></button>
        </p>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6 min-w-0">
          <section className="card p-5 sm:p-8">
            <ReviewSummary answers={sub.answers} />
          </section>

          <section className="card p-5 sm:p-8" aria-labelledby="files-h">
            <h2 id="files-h" className="text-lg font-semibold tracking-tight">Uploaded files <span className="font-normal text-muted">({assets.length})</span></h2>
            {assets.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No files were uploaded with this brief.</p>
            ) : (
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {assets.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 rounded-2xl border border-line p-3">
                    <button type="button" onClick={() => open(a)} className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-wash" aria-label={`Preview ${a.file_name}`}>
                      {thumbs[a.storage_path] ? (
                        <img src={thumbs[a.storage_path]} alt="" className="size-full object-cover" />
                      ) : (
                        <FileIcon className="text-muted" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{a.file_name}</p>
                      <p className="text-xs text-muted">
                        {a.kind === 'inspiration' ? 'Inspiration' : 'Brand asset'}
                        {a.size_bytes ? ` · ${formatBytes(a.size_bytes)}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1 print:hidden">
                      <button className="grid size-9 place-items-center rounded-full hover:bg-wash" onClick={() => open(a)} aria-label={`Open ${a.file_name}`}><Eye /></button>
                      <button className="grid size-9 place-items-center rounded-full hover:bg-wash" onClick={() => dl(a)} aria-label={`Download ${a.file_name}`}><Download /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="card p-5 print:hidden" aria-labelledby="status-h">
            <h2 id="status-h" className="text-sm font-medium text-muted">Project status</h2>
            <div className="mt-3 flex items-center gap-3">
              <StatusBadge status={sub.status} label={statusLabel(sub.status)} />
              {statusBusy && <span className="spinner text-muted" />}
            </div>
            <label htmlFor="status" className="sr-only">Change status</label>
            <select id="status" className="input mt-4 h-11" value={sub.status} disabled={statusBusy} onChange={(e) => changeStatus(e.target.value)}>
              {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
            {history.length > 0 && (
              <ol className="mt-5 space-y-2 border-t border-line pt-4 text-[13px]">
                {history.slice(0, 8).map((h) => (
                  <li key={h.id} className="flex justify-between gap-3">
                    <span>{statusLabel(h.to_status)}</span>
                    <span className="shrink-0 text-muted">{dt(h.changed_at)}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="card p-5" aria-labelledby="client-h">
            <h2 id="client-h" className="text-sm font-medium text-muted">Client</h2>
            <dl className="mt-3 space-y-3 text-sm">
              <div><dt className="text-muted">Name</dt><dd className="font-medium">{c.full_name}</dd></div>
              <div><dt className="text-muted">Company</dt><dd>{c.company_name}</dd></div>
              <div><dt className="text-muted">Email</dt><dd><a className="underline underline-offset-4" href={`mailto:${c.email}?subject=${encodeURIComponent(`Your project brief ${sub.reference}`)}`}>{c.email}</a></dd></div>
              <div><dt className="text-muted">Phone</dt><dd><a className="underline underline-offset-4" href={`tel:${c.phone}`}>{c.phone}</a></dd></div>
              {c.whatsapp && <div><dt className="text-muted">WhatsApp</dt><dd>{c.whatsapp}</dd></div>}
              <div><dt className="text-muted">Location</dt><dd>{[c.city, c.country].filter(Boolean).join(', ')}</dd></div>
              <div><dt className="text-muted">Industry</dt><dd>{c.industry}</dd></div>
            </dl>
            <div className="mt-4 flex gap-2 print:hidden">
              <a className="btn-secondary btn-sm flex-1" href={`mailto:${c.email}`}>Email</a>
              {wa && <a className="btn-secondary btn-sm flex-1" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">WhatsApp</a>}
            </div>
          </section>

          <section className="card p-5" aria-labelledby="notes-h">
            <h2 id="notes-h" className="text-sm font-medium text-muted">Internal notes</h2>
            <p className="mt-1 text-xs text-muted">Only visible to the Baiden Creatives team.</p>
            <form onSubmit={addNote} className="mt-4 print:hidden">
              <label htmlFor="note" className="sr-only">New note</label>
              <textarea id="note" className="input min-h-24 text-sm" placeholder="Add a note…" value={note} maxLength={10000} onChange={(e) => setNote(e.target.value)} />
              <button className="btn-primary btn-sm mt-2 w-full" disabled={noteBusy || !note.trim()}>
                {noteBusy ? <span className="spinner" /> : 'Add note'}
              </button>
            </form>
            <ul className="mt-4 space-y-3">
              {notes.map((n) => (
                <li key={n.id} className="rounded-2xl bg-wash p-3.5 text-sm">
                  <p className="whitespace-pre-wrap">{n.body}</p>
                  <div className="mt-2 flex items-center justify-between text-xs text-muted">
                    <span>{n.author_email ?? 'Team'} · {dt(n.created_at)}</span>
                    {n.author_id === session?.user.id && (
                      <button className="hover:text-danger print:hidden" onClick={() => deleteNote(n)}>Delete</button>
                    )}
                  </div>
                </li>
              ))}
              {notes.length === 0 && <li className="text-sm text-muted">No notes yet.</li>}
            </ul>
          </section>
        </aside>
      </div>

      {preview && (
        <div role="dialog" aria-modal="true" aria-label={preview.asset.file_name} className="fixed inset-0 z-50 flex flex-col bg-black/85 p-4 sm:p-8" onClick={() => setPreview(null)}>
          <div className="mb-3 flex items-center justify-between gap-3 text-white" onClick={(e) => e.stopPropagation()}>
            <p className="truncate text-sm">{preview.asset.file_name}</p>
            <div className="flex gap-2">
              <button className="btn btn-sm bg-white/10 text-white hover:bg-white/20" onClick={() => dl(preview.asset)}><Download /> Download</button>
              <button className="btn btn-sm bg-white/10 text-white hover:bg-white/20" onClick={() => setPreview(null)} aria-label="Close preview" autoFocus><X /></button>
            </div>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center" onClick={(e) => e.stopPropagation()}>
            {preview.asset.mime_type === 'application/pdf' ? (
              <iframe src={preview.url} title={preview.asset.file_name} className="size-full rounded-2xl bg-white" />
            ) : (
              <img src={preview.url} alt={preview.asset.file_name} className="max-h-full max-w-full rounded-2xl object-contain" />
            )}
          </div>
        </div>
      )}
    </AdminLayout>
  )
}
