import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ADVANCED_FEATURES, FEATURE_PROMPTS, type Field, type UploadedFile, type Value } from './schema'
import { Alert, FileIcon, Upload, X } from '../components/Icons'
import { formatBytes, uploadBriefFile } from '../lib/upload'

type Props = {
  field: Field
  value: Value
  error?: string
  onChange: (v: Value) => void
  /** Read/write sibling keys in the same step (e.g. "<id>Other"). */
  sibling: (key: string) => Value
  setSibling: (key: string, v: Value) => void
  /** Needed by feature-details: the selected features. */
  selectedFeatures?: string[]
  draftId: string
  onUploadingChange?: (busy: boolean) => void
}

export function FieldControl(p: Props) {
  const { field: f, error } = p
  const id = useId()
  const errId = `${id}-err`
  const helpId = `${id}-help`
  const describedBy = [f.help && helpId, error && errId].filter(Boolean).join(' ') || undefined
  const isGroup = f.type === 'radio' || f.type === 'checkboxes' || f.type === 'feature-details'

  const Label = isGroup ? 'legend' : 'label'
  const label = (
    <Label {...(!isGroup && { htmlFor: id })} className="label">
      {f.label}
      {f.required ? <span className="ml-0.5 text-muted" aria-hidden="true"> *</span> : <span className="ml-2 text-[13px] font-normal text-muted">Optional</span>}
    </Label>
  )

  const body = (
    <>
      {label}
      <Control {...p} id={id} describedBy={describedBy} />
      {f.help && <p id={helpId} className="help">{f.help}</p>}
      {error && (
        <p id={errId} className="error" role="alert">
          <Alert className="mt-0.5 size-3.5 shrink-0" /> {error}
        </p>
      )}
    </>
  )

  const cls = f.half ? 'sm:col-span-1' : 'sm:col-span-2'
  return isGroup ? (
    <fieldset className={`${cls} min-w-0`} data-field={f.id} aria-describedby={describedBy}>{body}</fieldset>
  ) : (
    <div className={`${cls} min-w-0`} data-field={f.id}>{body}</div>
  )
}

function Control(p: Props & { id: string; describedBy?: string }) {
  const { field: f, value, onChange, id, describedBy, error } = p
  const common = {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy,
    'aria-required': f.required || undefined,
  } as const
  const s = typeof value === 'string' ? value : ''

  switch (f.type) {
    case 'text':
    case 'email':
    case 'tel':
    case 'url':
    case 'date':
      return (
        <input
          {...common}
          type={f.type}
          className="input"
          value={s}
          placeholder={f.placeholder}
          autoComplete={f.autoComplete ?? 'off'}
          maxLength={f.maxLength}
          inputMode={f.type === 'tel' ? 'tel' : f.type === 'url' ? 'url' : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      )
    case 'textarea':
      return (
        <div className="relative">
          <textarea
            {...common}
            className="input"
            value={s}
            placeholder={f.placeholder}
            maxLength={f.maxLength}
            onChange={(e) => onChange(e.target.value)}
          />
          {f.maxLength && s.length > f.maxLength * 0.8 && (
            <span className="pointer-events-none absolute right-3 bottom-2 font-mono text-[11px] text-muted">
              {s.length}/{f.maxLength}
            </span>
          )}
        </div>
      )
    case 'select':
      return (
        <select {...common} className="input" value={s} onChange={(e) => onChange(e.target.value)}>
          <option value="" disabled>Select an option</option>
          {f.options!.map((o) => <option key={o}>{o}</option>)}
        </select>
      )
    case 'radio':
      return (
        <div className={`grid gap-2 ${f.options!.length <= 3 && !f.half ? 'sm:grid-cols-3' : f.options!.length <= 4 && !f.half ? 'sm:grid-cols-4' : ''} ${f.half ? 'grid-cols-1' : 'grid-cols-1'}`} role="radiogroup">
          {f.options!.map((o) => (
            <Chip key={o} type="radio" name={id} checked={s === o} onChange={() => onChange(o)} label={o} />
          ))}
        </div>
      )
    case 'checkboxes': {
      const arr = Array.isArray(value) ? (value as string[]) : []
      const toggle = (o: string) => onChange(arr.includes(o) ? arr.filter((x) => x !== o) : [...arr, o])
      const otherChecked = f.otherOption && arr.includes(f.otherOption)
      return (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {f.options!.map((o) => (
              <Chip key={o} type="checkbox" checked={arr.includes(o)} onChange={() => toggle(o)} label={o} />
            ))}
          </div>
          {otherChecked && (
            <div className="mt-3 animate-rise">
              <label htmlFor={`${id}-other`} className="sr-only">Describe “{f.otherOption}”</label>
              <input
                id={`${id}-other`}
                className="input"
                placeholder={`Describe your “${f.otherOption}” choice`}
                value={(p.sibling(`${f.id}Other`) as string) ?? ''}
                maxLength={500}
                onChange={(e) => p.setSibling(`${f.id}Other`, e.target.value)}
              />
            </div>
          )}
        </>
      )
    }
    case 'tags':
      return <TagsInput {...common} value={Array.isArray(value) ? (value as string[]) : []} onChange={onChange} placeholder={f.placeholder} />
    case 'files':
      return (
        <FilesInput
          id={id}
          describedBy={describedBy}
          accept={f.accept}
          kind={f.fileKind ?? 'brand_asset'}
          draftId={p.draftId}
          value={Array.isArray(value) ? (value as UploadedFile[]) : []}
          onChange={onChange}
          onBusy={p.onUploadingChange}
        />
      )
    case 'feature-details': {
      const d = (value as Record<string, string>) ?? {}
      const list = (p.selectedFeatures ?? []).filter((x) => ADVANCED_FEATURES.has(x))
      return (
        <div className="space-y-4">
          {list.map((feat) => {
            const fid = `${id}-${feat.replace(/\W+/g, '-')}`
            const missing = Boolean(error) && !d[feat]?.trim()
            return (
              <div key={feat} className="card animate-rise p-4 sm:p-5">
                <label htmlFor={fid} className="block font-medium">{feat}</label>
                <p className="mb-3 text-[13px] text-muted">{FEATURE_PROMPTS[feat]}</p>
                <textarea
                  id={fid}
                  className="input min-h-24"
                  aria-invalid={missing || undefined}
                  value={d[feat] ?? ''}
                  maxLength={2000}
                  onChange={(e) => onChange({ ...d, [feat]: e.target.value })}
                />
              </div>
            )
          })}
        </div>
      )
    }
  }
}

function Chip({ type, name, checked, onChange, label }: { type: 'radio' | 'checkbox'; name?: string; checked: boolean; onChange: () => void; label: ReactNode }) {
  return (
    <label className="chip">
      <input type={type} name={name} checked={checked} onChange={onChange} className="peer sr-only" />
      <span
        aria-hidden="true"
        className={`grid size-5 shrink-0 place-items-center border transition-colors ${type === 'radio' ? 'rounded-full' : 'rounded-md'} ${checked ? 'border-white bg-white' : 'border-neutral-300'}`}
      >
        {checked && (type === 'radio' ? <span className="size-2 rounded-full bg-ink" /> : (
          <svg viewBox="0 0 24 24" className="size-3.5 text-ink" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
        ))}
      </span>
      <span className="leading-snug">{label}</span>
    </label>
  )
}

function TagsInput({ value, onChange, placeholder, ...rest }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) {
  const [draft, setDraft] = useState('')
  const add = () => {
    const parts = draft.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean)
    const next = [...value]
    for (const t of parts) if (!next.includes(t) && next.length < 30) next.push(t.slice(0, 300))
    onChange(next)
    setDraft('')
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      add()
    } else if (e.key === 'Backspace' && !draft && value.length) {
      onChange(value.slice(0, -1))
    }
  }
  return (
    <div>
      <div className="flex gap-2">
        <input
          {...rest}
          className="input"
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          onBlur={() => draft.trim() && add()}
        />
        <button type="button" className="btn-secondary shrink-0 rounded-2xl px-5" onClick={add} disabled={!draft.trim()}>
          Add
        </button>
      </div>
      {value.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {value.map((t) => (
            <li key={t} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-wash py-1.5 pr-1.5 pl-3.5 text-sm">
              <span className="truncate">{t}</span>
              <button
                type="button"
                className="grid size-6 place-items-center rounded-full hover:bg-white"
                onClick={() => onChange(value.filter((x) => x !== t))}
                aria-label={`Remove ${t}`}
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

type Pending = { key: string; name: string; error?: string }

function FilesInput({ id, describedBy, accept, kind, draftId, value, onChange, onBusy }: {
  id: string
  describedBy?: string
  accept?: string
  kind: UploadedFile['kind']
  draftId: string
  value: UploadedFile[]
  onChange: (v: UploadedFile[]) => void
  onBusy?: (busy: boolean) => void
}) {
  const [pending, setPending] = useState<Pending[]>([])
  const [drag, setDrag] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  // Keep a live reference so concurrent uploads append correctly.
  const valueRef = useRef(value)
  valueRef.current = value

  const busy = pending.some((x) => !x.error)
  useEffect(() => {
    onBusy?.(busy)
  }, [busy, onBusy])
  useEffect(() => () => onBusy?.(false), [onBusy])

  const handle = async (files: FileList | null) => {
    if (!files?.length) return
    const list = Array.from(files).slice(0, 20)
    const items = list.map((f) => ({ key: crypto.randomUUID(), name: f.name }))
    setPending((p) => [...p, ...items])
    await Promise.all(
      list.map(async (file, i) => {
        const key = items[i].key
        try {
          const up = await uploadBriefFile(draftId, file, kind)
          valueRef.current = [...valueRef.current, up]
          onChange(valueRef.current)
          setPending((p) => p.filter((x) => x.key !== key))
        } catch (e) {
          setPending((p) => p.map((x) => (x.key === key ? { ...x, error: (e as Error).message } : x)))
        }
      }),
    )
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <div>
      <label
        htmlFor={id}
        onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); handle(e.dataTransfer.files) }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-3xl border border-dashed px-6 py-10 text-center transition-colors ${drag ? 'border-ink bg-wash' : 'border-neutral-300 hover:border-ink'}`}
      >
        <span className="grid size-11 place-items-center rounded-full bg-wash"><Upload /></span>
        <span className="font-medium">Drop files here or <span className="underline underline-offset-4">browse</span></span>
        <span className="text-[13px] text-muted">Files upload securely as soon as you add them.</span>
        <input
          ref={inputRef}
          id={id}
          type="file"
          multiple
          accept={accept}
          aria-describedby={describedBy}
          className="sr-only"
          onChange={(e) => handle(e.target.files)}
        />
      </label>

      {(value.length > 0 || pending.length > 0) && (
        <ul className="mt-3 space-y-2" aria-live="polite">
          {value.map((f) => (
            <li key={f.path} className="flex items-center gap-3 rounded-2xl border border-line px-4 py-3">
              <FileIcon className="size-5 shrink-0 text-muted" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{f.name}</span>
                <span className="block text-xs text-muted">{formatBytes(f.size)} · Uploaded</span>
              </span>
              <button type="button" className="grid size-8 place-items-center rounded-full hover:bg-wash" aria-label={`Remove ${f.name}`} onClick={() => onChange(value.filter((x) => x.path !== f.path))}>
                <X />
              </button>
            </li>
          ))}
          {pending.map((f) => (
            <li key={f.key} className={`flex items-center gap-3 rounded-2xl border px-4 py-3 ${f.error ? 'border-red-200 bg-red-50/50' : 'border-line'}`}>
              {f.error ? <Alert className="size-5 shrink-0 text-danger" /> : <span className="spinner shrink-0 text-muted" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{f.name}</span>
                <span className={`block text-xs ${f.error ? 'text-danger' : 'text-muted'}`}>{f.error ?? 'Uploading…'}</span>
              </span>
              {f.error && (
                <button type="button" className="grid size-8 place-items-center rounded-full hover:bg-white" aria-label="Dismiss" onClick={() => setPending((p) => p.filter((x) => x.key !== f.key))}>
                  <X />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
