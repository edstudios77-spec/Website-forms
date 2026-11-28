import { strToU8, zipSync, type Zippable } from 'fflate'
import { STEPS, displayValue, isVisible, statusLabel, type Answers } from '../form/schema'
import { api } from './api'
import { toCsv } from './export'

export type FullFile = { id: string; file_name: string; mime_type: string; size_bytes: number; kind: string }
export type FullBrief = {
  id: string
  reference: string
  project_name: string
  status: string
  created_at: string
  client_name: string
  company_name: string
  email: string
  phone: string
  whatsapp: string | null
  country: string
  city: string | null
  industry: string
  budget: string | null
  answers: Answers
  files: FullFile[]
}

type Page = { rows: FullBrief[]; total: number; pageSize: number }

/** Fetch every brief (with full answers) matching the given filter query string. */
export async function fetchAllBriefs(filterQuery: string, onProgress?: (done: number, total: number) => void) {
  const out: FullBrief[] = []
  for (let page = 1; ; page++) {
    const qs = new URLSearchParams(filterQuery)
    qs.set('full', '1')
    qs.set('page', String(page))
    const r = await api<Page>(`/api/admin/submissions?${qs}`)
    out.push(...r.rows)
    onProgress?.(out.length, r.total)
    if (out.length >= r.total || r.rows.length === 0) return out
  }
}

const flat = (v: string | string[] | null, sep = '; ') => (v === null ? '' : Array.isArray(v) ? v.join(sep) : v)
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** One row per brief, one column per question: opens directly in Excel or Google Sheets. */
export function answersCsv(briefs: FullBrief[]) {
  const columns = ['Reference', 'Submitted', 'Status']
  const fields = STEPS.flatMap((s) => s.fields.filter((f) => f.type !== 'files').map((f) => ({ s, f, col: `${s.title}: ${f.label}` })))
  columns.push(...fields.map((x) => x.col), 'Uploaded files')

  const rows = briefs.map((b) => {
    const row: Record<string, unknown> = {
      Reference: b.reference,
      Submitted: when(b.created_at),
      Status: statusLabel(b.status),
    }
    for (const { s, f, col } of fields) row[col] = flat(displayValue(f, b.answers[s.id]), f.type === 'feature-details' ? ' | ' : '; ')
    row['Uploaded files'] = b.files.map((x) => x.file_name).join('; ')
    return row
  })
  return toCsv(rows, columns)
}

/** A plain-text answer sheet for one brief, grouped by section. */
export function briefText(b: FullBrief) {
  const lines = [
    `TRUSTWORTHY: PROJECT BRIEF`,
    ``,
    `Reference:  ${b.reference}`,
    `Project:    ${b.project_name}`,
    `Client:     ${b.client_name}, ${b.company_name}`,
    `Submitted:  ${when(b.created_at)}`,
    `Status:     ${statusLabel(b.status)}`,
  ]
  for (const step of STEPS) {
    lines.push('', '', step.title.toUpperCase(), '-'.repeat(step.title.length))
    for (const f of step.fields) {
      if (f.type === 'files' || !isVisible(f, b.answers)) continue
      const v = displayValue(f, b.answers[step.id])
      lines.push('', f.label)
      if (v === null) lines.push('  (not answered)')
      else if (Array.isArray(v)) for (const item of v) lines.push(`  - ${item}`)
      else for (const l of v.split('\n')) lines.push(`  ${l}`)
    }
  }
  if (b.files.length) {
    lines.push('', '', 'UPLOADED FILES', '--------------')
    for (const f of b.files) lines.push(`  - files/${f.file_name} (${f.kind === 'inspiration' ? 'inspiration' : 'brand asset'})`)
  }
  return lines.join('\r\n') + '\r\n'
}

const safe = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'untitled'

/**
 * Build one ZIP with everything: a spreadsheet of all answers, and a folder per
 * brief containing a readable answer sheet and every uploaded file.
 */
export async function buildZip(briefs: FullBrief[], onProgress?: (label: string) => void) {
  const bom = '﻿'
  const files: Zippable = {
    'All answers.csv': strToU8(bom + answersCsv(briefs)),
  }
  const totalFiles = briefs.reduce((n, b) => n + b.files.length, 0)
  let done = 0

  for (const b of briefs) {
    const folder = safe(`${b.reference} - ${b.project_name}`)
    files[`${folder}/Answers.txt`] = strToU8(briefText(b))
    const used = new Set<string>()
    for (const f of b.files) {
      onProgress?.(`Adding files (${++done} of ${totalFiles})`)
      let name = safe(f.file_name)
      for (let i = 2; used.has(name.toLowerCase()); i++) name = safe(f.file_name).replace(/(\.[^.]*)?$/, ` (${i})$1`)
      used.add(name.toLowerCase())
      const res = await fetch(`/api/admin/file?id=${f.id}&download=1`, { credentials: 'same-origin' })
      if (!res.ok) throw new Error(`Could not download ${f.file_name}.`)
      // Images and PDFs are already compressed; store them as-is.
      files[`${folder}/files/${name}`] = [new Uint8Array(await res.arrayBuffer()), { level: 0 }]
    }
  }
  onProgress?.('Creating ZIP file')
  const zipped = zipSync(files, { level: 6 })
  return new Blob([zipped.buffer as ArrayBuffer], { type: 'application/zip' })
}
