// All Business Leads / Saved Leads.
import { get, post } from '../api.js'
import { openLead } from '../lead.js'
import {
  $, CRM, SOURCE_LABEL, WEBSITE, busy, confirmDialog, debounce, fmtDate, html, icon, modal, options, raw,
  sampleBadge, scoreBadge, statusBadge, toast, toastError, websiteBadge,
} from '../ui.js'

const PAGE = 50

export default async function leadsView(root, { saved = false, query }) {
  const f = {
    q: query.get('q') ?? '',
    source: query.get('source') ?? '',
    status: query.get('status') ?? '',
    website_status: query.get('website_status') ?? '',
    category: query.get('category') ?? '',
    city: query.get('city') ?? '',
    sample: query.get('sample') ?? '',
    sort: query.get('sort') ?? 'newest',
    saved: saved ? '1' : '',
    page: 1,
  }
  const selected = new Set()
  let rows = []
  let total = 0
  const facets = await get('/leads/facets').catch(() => ({ categories: [], cities: [] }))

  root.innerHTML = html`
    <div class="page-head">
      <div>
        <h1>${saved ? 'Saved Leads' : 'All Business Leads'}</h1>
        <p>${saved ? 'Your shortlist of prospects to work on first.' : 'Every business you have added from Google Maps, Jiji, CSV imports and manual entry.'}</p>
      </div>
      <div class="row">
        <button class="btn" id="export">${raw(icon('download'))} Export CSV</button>
        <button class="btn btn-primary" id="add">${raw(icon('plus'))} Add lead</button>
      </div>
    </div>
    <div class="card">
      <div class="toolbar">
        <input class="input grow" id="f-q" type="search" placeholder="Search name, category, area, phone, notes" value="${f.q}" />
        <select class="select" id="f-source">${options(Object.entries(SOURCE_LABEL), f.source, { empty: 'All sources' })}</select>
        <select class="select" id="f-status">${options(CRM, f.status, { empty: 'All statuses' })}</select>
        <select class="select" id="f-website">${options(WEBSITE, f.website_status, { empty: 'Any website status' })}</select>
        <input class="input" id="f-category" list="dl-cat" placeholder="Category" value="${f.category}" />
        <input class="input" id="f-city" list="dl-city" placeholder="City or area" value="${f.city}" />
        <select class="select" id="f-sample">${options([['', 'Real data only'], ['include', 'Include sample data'], ['only', 'Sample data only']], f.sample)}</select>
        <select class="select" id="f-sort">${options([['newest', 'Newest first'], ['priority', 'Highest priority'], ['name', 'Name A-Z'], ['rating', 'Top rated'], ['updated', 'Recently updated']], f.sort)}</select>
        <datalist id="dl-cat">${facets.categories.map((c) => html`<option value="${c.value}">`)}</datalist>
        <datalist id="dl-city">${facets.cities.map((c) => html`<option value="${c.value}">`)}</datalist>
      </div>
      <div id="table"></div>
      <div id="selbar"></div>
      <div class="pager" id="pager"></div>
    </div>`

  const load = async () => {
    $('#table', root).innerHTML = '<div class="loading"><span class="spinner"></span></div>'
    try {
      const r = await get('/leads', { ...f, pageSize: PAGE })
      rows = r.rows
      total = r.total
      paint()
    } catch (e) {
      $('#table', root).innerHTML = html`<div class="banner bad" style="margin:12px">${e.message}</div>`
    }
  }

  function paint() {
    const hasFilters = ['q', 'source', 'status', 'website_status', 'category', 'city'].some((k) => f[k]) || f.sample
    $('#table', root).innerHTML = rows.length
      ? html`<div class="table-wrap"><table class="responsive">
          <thead><tr>
            <th class="check-col"><input type="checkbox" id="all" aria-label="Select all" ${raw(rows.every((r) => selected.has(r.id)) ? 'checked' : '')}/></th>
            <th>Business</th><th>Phone</th><th>Website</th><th>Status</th><th>Source</th><th>Priority</th><th>Added</th><th></th>
          </tr></thead>
          <tbody>${rows.map(
            (l) => html`<tr class="clickable" data-id="${l.id}">
              <td class="check-col"><input type="checkbox" data-sel="${l.id}" aria-label="Select ${l.name}" ${raw(selected.has(l.id) ? 'checked' : '')}/></td>
              <td><div class="cell-name">${l.saved ? raw('★ ') : ''}${l.name} ${sampleBadge(l)}</div><div class="cell-sub">${[l.category, l.area, l.city].filter(Boolean).join(' · ')}</div></td>
              <td data-label="Phone" class="nowrap">${l.phone ?? html`<span class="faint">-</span>`}</td>
              <td data-label="Website">${websiteBadge(l)}</td>
              <td data-label="Status">${statusBadge(l.crm_status)}</td>
              <td data-label="Source"><span class="small">${SOURCE_LABEL[l.source]}</span></td>
              <td data-label="Priority">${scoreBadge(l.priority_score)}</td>
              <td data-label="Added" class="nowrap small muted">${fmtDate(l.discovered_at)}</td>
              <td class="nowrap">${l.whatsapp_url ? html`<a class="btn btn-wa btn-sm" href="/outreach?lead=${l.id}" data-link title="WhatsApp">${raw(icon('wa'))}</a>` : ''}</td>
            </tr>`,
          )}</tbody></table></div>`
      : html`<div class="empty"><strong>${hasFilters ? 'No leads match these filters' : saved ? 'No saved leads yet' : 'No leads yet'}</strong>${hasFilters ? 'Try clearing a filter.' : raw(saved ? 'Save leads with the ★ button on any lead.' : 'Search <a href="/google" data-link>Google Maps</a> or import from <a href="/jiji" data-link>Jiji</a> to add businesses.')}</div>`

    const pages = Math.max(1, Math.ceil(total / PAGE))
    $('#pager', root).innerHTML = html`<span>${total.toLocaleString()} lead${total === 1 ? '' : 's'}</span>
      <div class="row"><button class="btn btn-sm" id="prev" ${raw(f.page <= 1 ? 'disabled' : '')}>Previous</button><span>Page ${f.page} of ${pages}</span><button class="btn btn-sm" id="next" ${raw(f.page >= pages ? 'disabled' : '')}>Next</button></div>`
    paintSelection()
  }

  function paintSelection() {
    const n = selected.size
    $('#selbar', root).innerHTML = n
      ? html`<div class="selectionbar"><strong>${n} selected</strong>
          <button class="btn btn-sm" data-bulk="save">${raw(icon('star'))} Save</button>
          <button class="btn btn-sm" data-bulk="unsave">Unsave</button>
          <select class="select" data-bulk-status>${options(CRM, '', { empty: 'Set status…' })}</select>
          <button class="btn btn-sm" data-bulk="check">${raw(icon('globe'))} Check websites</button>
          <button class="btn btn-sm" data-bulk="analyze">${raw(icon('spark'))} AI analyse</button>
          <button class="btn btn-sm btn-danger" data-bulk="delete">Delete</button>
          <button class="btn btn-sm btn-ghost" style="color:#fff" data-bulk="clear">Clear</button></div>`
      : ''
  }

  const refresh = () => load()
  const setFilter = (k, v) => {
    f[k] = v
    f.page = 1
    selected.clear()
    const url = new URLSearchParams(Object.entries(f).filter(([key, val]) => val && !['page', 'saved'].includes(key) && !(key === 'sort' && val === 'newest')))
    history.replaceState({}, '', `${location.pathname}${url.toString() ? `?${url}` : ''}`)
    load()
  }

  root.addEventListener('input', debounce((e) => {
    const map = { 'f-q': 'q', 'f-category': 'category', 'f-city': 'city' }
    if (map[e.target.id]) setFilter(map[e.target.id], e.target.value.trim())
  }, 300))
  root.addEventListener('change', (e) => {
    const map = { 'f-source': 'source', 'f-status': 'status', 'f-website': 'website_status', 'f-sample': 'sample', 'f-sort': 'sort' }
    if (map[e.target.id]) return setFilter(map[e.target.id], e.target.value)
    if (e.target.id === 'all') {
      rows.forEach((r) => (e.target.checked ? selected.add(r.id) : selected.delete(r.id)))
      return paint()
    }
    if (e.target.dataset.sel) {
      e.target.checked ? selected.add(e.target.dataset.sel) : selected.delete(e.target.dataset.sel)
      return paintSelection()
    }
    if (e.target.matches('[data-bulk-status]') && e.target.value) bulk('status', e.target.value)
  })
  root.addEventListener('click', async (e) => {
    if (e.target.closest('input, a, select')) return
    const b = e.target.closest('[data-bulk]')
    if (b) return bulk(b.dataset.bulk, null, b)
    if (e.target.closest('#prev')) return (f.page--, load())
    if (e.target.closest('#next')) return (f.page++, load())
    const tr = e.target.closest('tr[data-id]')
    if (tr) openLead(tr.dataset.id, { onChange: refresh })
  })

  async function bulk(action, status, btn) {
    const ids = [...selected]
    if (action === 'clear') {
      selected.clear()
      return paint()
    }
    try {
      if (action === 'delete') {
        if (!(await confirmDialog(`Delete ${ids.length} lead(s) and their history?`, { confirmText: 'Delete', danger: true }))) return
      }
      if (action === 'check' || action === 'analyze') {
        await busy(btn, async () => {
          for (let i = 0; i < ids.length; i += 10)
            await post(action === 'check' ? '/website/check' : '/ai/analyze', { ids: ids.slice(i, i + 10) })
        })
        toast(action === 'check' ? `Checked ${ids.length} website(s)` : `Analysed ${ids.length} lead(s)`)
      } else {
        const r = await post('/leads/bulk', { ids, action, status })
        toast(`Updated ${r.affected} lead(s)`)
      }
      if (action === 'delete') selected.clear()
      load()
    } catch (e) {
      toastError(e)
    }
  }

  $('#export', root).onclick = () => {
    const params = new URLSearchParams(Object.entries(f).filter(([k, v]) => v && !['page', 'sort'].includes(k)))
    window.location.href = `/api/leads/export.csv?${params}`
  }

  $('#add', root).onclick = () => {
    const m = modal({
      title: 'Add a lead',
      body: html`<form class="form-grid" id="add-form">
        <label class="field span-all"><span>Business name *</span><input class="input" name="name" required /></label>
        <label class="field"><span>Category</span><input class="input" name="category" /></label>
        <label class="field"><span>Phone</span><input class="input" name="phone" inputmode="tel" placeholder="024 123 4567" /></label>
        <label class="field"><span>Email</span><input class="input" type="email" name="email" /></label>
        <label class="field"><span>Website</span><input class="input" name="website" placeholder="https://" /></label>
        <label class="field"><span>Area</span><input class="input" name="area" /></label>
        <label class="field"><span>City</span><input class="input" name="city" /></label>
        <label class="field span-all"><span>Address</span><input class="input" name="address" /></label>
        <label class="field span-all"><span>Notes</span><textarea class="textarea" name="notes"></textarea></label>
        <label class="check span-all"><input type="checkbox" name="saved" ${raw(saved ? 'checked' : '')}/> Save to shortlist</label>
      </form>`,
      footer: html`<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="add-submit">Add lead</button>`,
    })
    $('#add-submit', m.el).onclick = async (e) => {
      const form = $('#add-form', m.el)
      if (!form.reportValidity()) return
      const data = Object.fromEntries(new FormData(form).entries())
      data.saved = Boolean(data.saved)
      await busy(e.currentTarget, async () => {
        try {
          const r = await post('/leads', data)
          toast(r.duplicate ? `Already in your leads (matched by ${r.matchedBy}); details merged.` : 'Lead added')
          m.close()
          load()
        } catch (err) {
          toastError(err)
        }
      })
    }
  }

  await load()
}
