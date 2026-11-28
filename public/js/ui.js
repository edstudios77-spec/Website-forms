// Shared UI helpers: escaping, formatting, toasts, modals, icons.

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

class SafeHtml {
  constructor(value) {
    this.value = String(value ?? '')
  }
  toString() {
    return this.value
  }
}
const part = (v) => (v instanceof SafeHtml ? v.value : Array.isArray(v) ? v.map(part).join('') : esc(v))

/** Tagged template that escapes interpolations. Nested html`` and raw() values are kept as HTML. */
export function html(strings, ...values) {
  return new SafeHtml(strings.reduce((out, s, i) => out + part(values[i - 1]) + s))
}
export const raw = (value) => new SafeHtml(value)

export const $ = (sel, root = document) => root.querySelector(sel)
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)]

export const debounce = (fn, ms = 300) => {
  let t
  return (...a) => {
    clearTimeout(t)
    t = setTimeout(() => fn(...a), ms)
  }
}

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '')
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')
export const fmtNum = (n) => Number(n ?? 0).toLocaleString()
export const today = () => new Date().toISOString().slice(0, 10)
export const addDays = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)

export const CRM = [
  ['new', 'New'],
  ['contacted', 'Contacted'],
  ['awaiting_response', 'Awaiting response'],
  ['replied', 'Replied'],
  ['interested', 'Interested'],
  ['meeting_scheduled', 'Meeting scheduled'],
  ['proposal_sent', 'Proposal sent'],
  ['client_acquired', 'Client acquired'],
  ['not_interested', 'Not interested'],
]
export const crmLabel = (s) => CRM.find((x) => x[0] === s)?.[1] ?? s

export const WEBSITE = [
  ['has_website', 'Has website'],
  ['no_website_found', 'No website found'],
  ['needs_review', 'Needs review'],
  ['inaccessible', 'Inaccessible'],
  ['unknown', 'Unknown'],
]
export const websiteLabel = (s) => WEBSITE.find((x) => x[0] === s)?.[1] ?? s
export const SOURCE_LABEL = { google: 'Google Maps', jiji: 'Jiji', manual: 'Manual', csv: 'CSV import' }

export function websiteBadge(lead) {
  const cls = { has_website: 'good', no_website_found: 'dark', needs_review: 'warn', inaccessible: 'bad', unknown: '' }[lead.website_status] ?? ''
  const conf = lead.website_verified ? 'verified' : `${lead.website_confidence} confidence`
  return html`<span class="badge ${cls}" title="${conf}">${websiteLabel(lead.website_status)}${lead.website_verified ? raw(' ✓') : ''}</span>`
}
export function statusBadge(s) {
  const cls = { client_acquired: 'good', interested: 'info', meeting_scheduled: 'info', proposal_sent: 'info', not_interested: 'bad', new: 'outline' }[s] ?? ''
  return html`<span class="badge ${cls}">${crmLabel(s)}</span>`
}
export const scoreBadge = (n) =>
  n === null || n === undefined ? html`<span class="faint">-</span>` : html`<span class="score ${n >= 70 ? 'high' : n >= 45 ? 'mid' : ''}">${n}</span>`
export const sampleBadge = (lead) => (lead.is_sample ? html`<span class="badge warn" title="Fictional sample data">Sample</span>` : '')

export function options(list, selected, { empty } = {}) {
  return raw(
    (empty !== undefined ? html`<option value="">${empty}</option>` : '') +
      list.map(([v, l]) => html`<option value="${v}" ${raw(v === selected ? 'selected' : '')}>${l}</option>`).join(''),
  )
}

// Toasts --------------------------------------------------------------------------
export function toast(message, kind = 'info') {
  const el = document.createElement('div')
  el.className = `toast ${kind === 'error' ? 'error' : ''}`
  el.textContent = message
  document.getElementById('toasts').append(el)
  setTimeout(() => el.remove(), kind === 'error' ? 6000 : 3500)
}
export const toastError = (e) => toast(e?.message || String(e), 'error')

// Modal -----------------------------------------------------------------------------
/** Open a modal. `render(body)` fills it; returns { close, el }. */
export function modal({ title, body = '', footer = '', wide = false, onClose } = {}) {
  const overlay = document.createElement('div')
  overlay.className = 'overlay center'
  overlay.innerHTML = html`<div class="modal" role="dialog" aria-modal="true" aria-label="${title}" style="${wide ? 'width:min(760px,100%)' : ''}">
      <div class="modal-head"><h2>${title}</h2><button class="btn btn-ghost btn-icon" data-close aria-label="Close">${raw(icon('x'))}</button></div>
      <div class="modal-body">${raw(body)}</div>
      ${raw(footer ? `<div class="modal-foot">${footer}</div>` : '')}
    </div>`
  const close = () => {
    overlay.remove()
    document.removeEventListener('keydown', onKey)
    onClose?.()
  }
  const onKey = (e) => e.key === 'Escape' && close()
  overlay.addEventListener('mousedown', (e) => e.target === overlay && close())
  overlay.addEventListener('click', (e) => e.target.closest('[data-close]') && close())
  document.addEventListener('keydown', onKey)
  document.body.append(overlay)
  overlay.querySelector('input, textarea, select, button:not([data-close])')?.focus()
  return { close, el: overlay }
}

export function confirmDialog(message, { confirmText = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false
    const m = modal({
      title: 'Please confirm',
      body: html`<p>${message}</p>`,
      footer: html`<button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${confirmText}</button>`,
      onClose: () => !done && resolve(false),
    })
    m.el.querySelector('[data-ok]').addEventListener('click', () => {
      done = true
      m.close()
      resolve(true)
    })
  })
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const t = document.createElement('textarea')
    t.value = text
    document.body.append(t)
    t.select()
    document.execCommand('copy')
    t.remove()
  }
  toast('Copied to clipboard')
}

/** Disable a button and show a spinner while an async task runs. */
export async function busy(btn, fn) {
  const label = btn?.innerHTML
  if (btn) {
    btn.disabled = true
    btn.innerHTML = `<span class="spinner"></span>`
  }
  try {
    return await fn()
  } finally {
    if (btn) {
      btn.disabled = false
      btn.innerHTML = label
    }
  }
}

export const formData = (form) => Object.fromEntries(new FormData(form).entries())

// Template placeholders for outreach messages.
export function fillTemplate(body, lead) {
  const map = {
    business_name: lead?.name?.replace(/\s*\(Sample\)$/, '') ?? 'your business',
    category: lead?.category?.toLowerCase() ?? 'business',
    city: lead?.city ?? lead?.area ?? 'your area',
    area: lead?.area ?? lead?.city ?? 'your area',
  }
  return body.replace(/\{(business_name|category|city|area)\}/g, (_, k) => map[k])
}

// Icons (inline SVG, stroke-based) ------------------------------------------------------
const P = {
  overview: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.8 7L3 21l2-6A8 8 0 1 1 21 12z"/>',
  pipeline: '<path d="M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v6h-4z"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  wa: '<path d="M3 21l1.6-4.8A8.5 8.5 0 1 1 8 19.6z"/><path d="M9 9.5c.3 1.6 1.9 3.6 3.6 4.4l1.3-1 1.8.8c-.2 1-1.1 1.8-2.2 1.6-2.8-.5-5-2.8-5.4-5.5-.1-1 .6-1.9 1.6-2.1l.8 1.8z"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
}
export const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] ?? ''}</svg>`

export const host = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
