import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AdminLayout, StatusBadge } from './AdminLayout'
import { Alert, ArrowLeft, Download, Eye, FileIcon, X } from '../../components/Icons'
import { ReviewSummary } from '../../form/Review'
import { STATUSES, STEPS, displayValue, isVisible, statusLabel, type Answers } from '../../form/schema'
import { api } from '../../lib/api'
import { useAdminApi, useAuth } from '../../lib/auth'
import { download, toCsv } from '../../lib/export'
import { formatBytes } from '../../lib/upload'

type Client = { full_name: string; company_name: string; email: string; phone: string; whatsapp: string | null; country: string; city: string | null; industry: string }
type Submission = { id: string; reference: string; project_name: string; status: string; answers: Answers; created_at: string; updated_at: string; client: Client }
type FileRow = { id: string; file_name: string; mime_type: string; size_bytes: number; kind: string; created_at: string }
type Note = { id: string; body: string; author_id: string | null; author_email: string | null; created_at: string }
type History = { id: number; from_status: string | null; to_status: string; changed_at: string; changed_by: string | null }
type Detail = { submission: Submission; files: FileRow[]; notes: Note[]; history: History[] }

const dt = (s: string) => new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const fileUrl = (id: string, dl = false) => `/api/admin/file?id=${id}${dl ? '&download=1' : ''}`
const PREVIEWABLE = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'])

export default function SubmissionDetail() {
  const { id } = useParams()
  const { admin } = useAuth()
  const call = useAdminApi()
  const [data, setData] = useState<Detail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [statusBusy, setStatusBusy] = useState(false)
  const [note, setNote] = useState('')
  const [noteBusy, setNoteBusy] = useState(false)
  const [preview, setPreview] = useState<FileRow | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await call(() => api<Detail>(`/api/admin/submission?id=${encodeURIComponent(id ?? '')}`)))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [id, call])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!preview) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPreview(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [preview])

  const changeStatus = async (status: string) => {
    if (!data || status === data.submission.status) return
    setStatusBusy(true)
    setError(null)
    try {
      await call(() => api('/api/admin/submission', { method: 'PATCH', json: { id: data.submission.id, status } }))
      await load()
    } catch (e) {
      setError(`Could not update status: ${(e as Error).message}`)
    } finally {
      setStatusBusy(false)
    }
  }

  const addNote = async (e: FormEvent) => {
    e.preventDefault()
    if (!note.trim() || !data) return
    setNoteBusy(true)
    try {
      await call(() => api('/api/admin/notes', { json: { submissionId: data.submission.id, body: note.trim() } }))
      setNote('')
      await load()
    } catch (err) {
      setError(`Could not save note: ${(err as Error).message}`)
    } finally {
      setNoteBusy(false)
    }
  }

  const deleteNote = async (n: Note) => {
    if (!confirm('Delete this note?')) return
    try {
      await call(() => api(`/api/admin/notes?id=${n.id}`, { method: 'DELETE' }))
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const open = (f: FileRow) => {
    if (PREVIEWABLE.has(f.mime_type)) setPreview(f)
    else window.location.href = fileUrl(f.id, true)
  }

  const exportJson = () => {
    if (!data) return
    const { submission: s, files, notes } = data
    const out = {
      reference: s.reference,
      status: statusLabel(s.status),
      submitted_at: s.created_at,
      client: s.client,
      answers: s.answers,
      files: files.map(({ file_name, mime_type, size_bytes, kind }) => ({ file_name, mime_type, size_bytes, kind })),
      notes: notes.map(({ body, author_email, created_at }) => ({ body, author_email, created_at })),
    }
    download(`${s.reference}.json`, JSON.stringify(out, null, 2), 'application/json')
  }

  const exportCsv = () => {
    if (!data) return
    const s = data.submission
    const rows: Record<string, unknown>[] = [
      { Section: 'Details', Question: 'Reference', Answer: s.reference },
      { Section: 'Details', Question: 'Status', Answer: statusLabel(s.status) },
      { Section: 'Details', Question: 'Submitted', Answer: s.created_at },
    ]
    for (const step of STEPS)
      for (const f of step.fields) {
        if (!isVisible(f, s.answers)) continue
        rows.push({ Section: step.title, Question: f.label, Answer: displayValue(f, s.answers[step.id]) ?? '' })
      }
    download(`${s.reference}.csv`, toCsv(rows, ['Section', 'Question', 'Answer']), 'text/csv')
  }

  if (loading)
    return (
      <AdminLayout>
        <div className="grid h-64 place-items-center text-muted"><span className="spinner size-6" aria-label="Loading" /></div>
      </AdminLayout>
    )

  if (!data)
    return (
      <AdminLayout>
        <Link to="/admin" className="btn-ghost -ml-3"><ArrowLeft /> All briefs</Link>
        <p className="mt-6 flex items-center gap-2 rounded-md bg-red-50 px-4 py-3 text-sm text-danger"><Alert /> {error}</p>
      </AdminLayout>
    )

  const { submission: sub, files, notes, history } = data
  const c = sub.client
  const wa = (c.whatsapp || c.phone).replace(/[^\d]/g, '')

  return (
    <AdminLayout>
      <Link to="/admin" className="btn-ghost -ml-3 print:hidden"><ArrowLeft /> All briefs</Link>

      <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm text-muted">{sub.reference}</p>
          <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">{sub.project_name}</h1>
          <p className="mt-1 text-muted">{c.full_name} · {c.company_name} · Submitted {dt(sub.created_at)}</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <button className="btn-secondary btn-sm" onClick={exportCsv}><Download /> CSV</button>
          <button className="btn-secondary btn-sm" onClick={exportJson}><Download /> JSON</button>
          <button className="btn-secondary btn-sm" onClick={() => window.print()}>Print / PDF</button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-6 flex items-center justify-between gap-2 rounded-md bg-red-50 px-4 py-3 text-sm text-danger">
          <span className="flex items-center gap-2"><Alert /> {error}</span>
          <button onClick={() => setError(null)} aria-label="Dismiss"><X /></button>
        </p>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <section className="card p-5 sm:p-8">
            <ReviewSummary answers={sub.answers} />
          </section>

          <section className="card p-5 sm:p-8" aria-labelledby="files-h">
            <h2 id="files-h" className="text-base font-semibold">Uploaded files <span className="font-normal text-muted">({files.length})</span></h2>
            {files.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No files were uploaded with this brief.</p>
            ) : (
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {files.map((f) => (
                  <li key={f.id} className="flex items-center gap-3 rounded-md border border-line p-3">
                    <button type="button" onClick={() => open(f)} className="grid size-14 shrink-0 place-items-center overflow-hidden rounded bg-wash" aria-label={`Preview ${f.file_name}`}>
                      {f.mime_type.startsWith('image/') && PREVIEWABLE.has(f.mime_type) ? (
                        <img src={fileUrl(f.id)} alt="" loading="lazy" className="size-full object-cover" />
                      ) : (
                        <FileIcon className="text-muted" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{f.file_name}</p>
                      <p className="text-xs text-muted">{f.kind === 'inspiration' ? 'Inspiration' : 'Brand asset'} · {formatBytes(f.size_bytes)}</p>
                    </div>
                    <div className="flex shrink-0 gap-1 print:hidden">
                      <button className="grid size-9 place-items-center rounded hover:bg-wash" onClick={() => open(f)} aria-label={`Open ${f.file_name}`}><Eye /></button>
                      <a className="grid size-9 place-items-center rounded hover:bg-wash" href={fileUrl(f.id, true)} aria-label={`Download ${f.file_name}`}><Download /></a>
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
            <select id="status" className="input mt-4" value={sub.status} disabled={statusBusy} onChange={(e) => changeStatus(e.target.value)}>
              {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
            {history.length > 0 && (
              <ol className="mt-5 space-y-2 border-t border-line pt-4 text-[13px]">
                {history.slice(0, 10).map((h) => (
                  <li key={h.id} className="flex justify-between gap-3">
                    <span>{statusLabel(h.to_status)}</span>
                    <span className="shrink-0 text-right text-muted">{dt(h.changed_at)}</span>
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
            <p className="mt-1 text-xs text-muted">Only visible to Baiden Creatives staff.</p>
            <form onSubmit={addNote} className="mt-4 print:hidden">
              <label htmlFor="note" className="sr-only">New note</label>
              <textarea id="note" className="input text-sm" placeholder="Add a note" value={note} maxLength={10000} onChange={(e) => setNote(e.target.value)} />
              <button className="btn-primary btn-sm mt-2 w-full" disabled={noteBusy || !note.trim()}>
                {noteBusy ? <span className="spinner" /> : 'Add note'}
              </button>
            </form>
            <ul className="mt-4 space-y-3">
              {notes.map((n) => (
                <li key={n.id} className="rounded-md bg-wash p-3 text-sm">
                  <p className="whitespace-pre-wrap">{n.body}</p>
                  <div className="mt-2 flex items-center justify-between text-xs text-muted">
                    <span>{n.author_email ?? 'Former staff'} · {dt(n.created_at)}</span>
                    {n.author_id === admin?.id && (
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
        <div role="dialog" aria-modal="true" aria-label={preview.file_name} className="fixed inset-0 z-50 flex flex-col bg-black/85 p-4 sm:p-8" onClick={() => setPreview(null)}>
          <div className="mb-3 flex items-center justify-between gap-3 text-white" onClick={(e) => e.stopPropagation()}>
            <p className="truncate text-sm">{preview.file_name}</p>
            <div className="flex gap-2">
              <a className="btn btn-sm bg-white/10 text-white hover:bg-white/20" href={fileUrl(preview.id, true)}><Download /> Download</a>
              <button className="btn btn-sm bg-white/10 text-white hover:bg-white/20" onClick={() => setPreview(null)} aria-label="Close preview" autoFocus><X /></button>
            </div>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center" onClick={(e) => e.stopPropagation()}>
            {preview.mime_type === 'application/pdf' ? (
              <iframe src={fileUrl(preview.id)} title={preview.file_name} className="size-full rounded-md bg-white" />
            ) : (
              <img src={fileUrl(preview.id)} alt={preview.file_name} className="max-h-full max-w-full rounded-md object-contain" />
            )}
          </div>
        </div>
      )}
    </AdminLayout>
  )
}
