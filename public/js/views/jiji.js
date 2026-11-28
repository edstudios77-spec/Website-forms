// Jiji Discovery: user-supplied listings only (link + details, pasted text, or CSV).
import { get, post } from '../api.js'
import { openLead } from '../lead.js'
import { state } from '../app.js'
import { $, busy, fmtDate, html, icon, raw, sampleBadge, statusBadge, toast, toastError, websiteBadge } from '../ui.js'

const CATEGORIES = ['Fashion & clothing', 'Beauty & salon', 'Electronics', 'Phones & accessories', 'Furniture & home', 'Vehicles & auto services', 'Property & real estate', 'Food & catering', 'Building & construction', 'Health & pharmacy', 'Events & entertainment', 'Education & training', 'Repairs & services', 'Agriculture', 'Other']

export default async function jijiView(root) {
  const gemini = state.status?.gemini.configured
  root.innerHTML = html`
    <div class="page-head">
      <div><h1>Jiji Discovery</h1><p>Organise businesses you find on Jiji Ghana. Prospecting HQ never scrapes Jiji: you add listings you are viewing and are permitted to use, and the original link is kept with every lead.</p></div>
    </div>
    <div class="banner info" style="margin-bottom:16px"><div><strong>Access:</strong> Jiji does not offer a public API, and no authorised Jiji feed is connected. Gemini does not have access to Jiji either. Use the import options below. If Jiji grants you an authorised export, import it as CSV.</div></div>
    <div class="tabs" role="tablist">
      <button role="tab" aria-selected="true" data-tab="listing">Import a listing</button>
      <button role="tab" aria-selected="false" data-tab="csv">CSV import</button>
      <button role="tab" aria-selected="false" data-tab="recent">Jiji leads</button>
    </div>

    <section data-panel="listing" class="grid grid-2">
      <div class="card card-pad stack">
        <h2>1. Paste listing details <span class="small muted">(optional)</span></h2>
        <p class="small muted">Copy the text you can see on the listing page, such as the title, seller name, location and the phone number shown to you, and paste it here. ${gemini ? 'Gemini' : 'Pattern matching'} fills in the form. Values that aren't in your text are never added.</p>
        <textarea class="textarea" id="paste" style="min-height:180px" placeholder="Paste listing text here"></textarea>
        <div class="row"><button class="btn" id="extract">${raw(icon('spark'))} Extract details</button><span class="small muted" id="extract-note"></span></div>
      </div>
      <form class="card card-pad stack" id="listing-form" novalidate>
        <h2>2. Review and import</h2>
        <div class="form-grid">
          <label class="field span-all"><span>Jiji listing URL *</span><input class="input" name="jiji_url" required placeholder="https://jiji.com.gh/..." /></label>
          <label class="field span-all"><span>Business / seller name *</span><input class="input" name="name" required /></label>
          <label class="field"><span>Category</span><input class="input" name="category" list="jiji-cats" /></label>
          <label class="field"><span>Phone (as shown to you)</span><input class="input" name="phone" inputmode="tel" /></label>
          <label class="field"><span>Location</span><input class="input" name="location" placeholder="e.g. Accra Metropolitan, Osu" /></label>
          <label class="field"><span>City</span><input class="input" name="city" /></label>
          <label class="field"><span>Email</span><input class="input" type="email" name="email" /></label>
          <label class="field"><span>Website</span><input class="input" name="website" /></label>
          <label class="field span-all"><span>Listing title</span><input class="input" name="title" /></label>
          <label class="field span-all"><span>Notes</span><textarea class="textarea" name="notes" style="min-height:70px"></textarea></label>
          <label class="check span-all"><input type="checkbox" name="saved" /> Save to shortlist</label>
          <datalist id="jiji-cats">${CATEGORIES.map((c) => html`<option value="${c}">`)}</datalist>
        </div>
        <div class="row between"><button class="btn btn-ghost" type="reset">Clear</button><button class="btn btn-primary" type="submit">Import listing</button></div>
      </form>
    </section>

    <section data-panel="csv" hidden class="card card-pad stack">
      <h2>Import from CSV</h2>
      <p class="small muted">Use this for authorised exports or your own lists. The first row must contain column names. Recognised columns: <span class="mono">name, category, phone, email, address, city, area, website, jiji_url, title, notes</span>. Rows that match existing leads are merged instead of duplicated. Up to 500 rows per file.</p>
      <div class="row"><input type="file" id="csv-file" accept=".csv,text/csv" /><button class="btn btn-sm" id="csv-template">${raw(icon('download'))} Download template</button></div>
      <textarea class="textarea" id="csv-text" style="min-height:160px" placeholder="…or paste CSV here"></textarea>
      <div class="row"><button class="btn btn-primary" id="csv-import">Import CSV</button><span id="csv-result" class="small"></span></div>
    </section>

    <section data-panel="recent" hidden class="card"><div id="recent"></div></section>`

  // Tabs
  root.querySelectorAll('[data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      root.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)))
      root.querySelectorAll('[data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== b.dataset.tab))
      if (b.dataset.tab === 'recent') loadRecent()
    }),
  )

  const form = $('#listing-form', root)
  const set = (name, value) => {
    if (value && form.elements[name] && !form.elements[name].value) form.elements[name].value = value
  }

  form.elements.jiji_url.addEventListener('change', async (e) => {
    if (!e.target.value.trim()) return
    try {
      const r = await post('/jiji/preview-url', { url: e.target.value })
      e.target.value = r.url
      set('title', r.title_hint)
      set('location', r.location_hint)
    } catch (err) {
      toastError(err)
    }
  })

  $('#extract', root).onclick = (e) =>
    busy(e.currentTarget, async () => {
      const text = $('#paste', root).value.trim()
      if (text.length < 10) return toast('Paste some listing text first', 'error')
      try {
        const { extracted: x } = await post('/jiji/extract', { text })
        set('name', x.name)
        set('category', x.category)
        set('phone', x.phone)
        set('email', x.email)
        set('location', x.location)
        set('website', x.website)
        set('title', x.title)
        if (x.summary) set('notes', x.summary)
        $('#extract-note', root).textContent = `Filled by ${x.source === 'gemini' ? 'Gemini' : 'pattern matching'}. Please review before importing.`
      } catch (err) {
        toastError(err)
      }
    })

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!form.reportValidity()) return
    const data = Object.fromEntries(new FormData(form).entries())
    data.saved = Boolean(data.saved)
    await busy(form.querySelector('[type=submit]'), async () => {
      try {
        const r = await post('/jiji/import', data)
        toast(r.duplicate ? `Matched an existing lead (${r.matchedBy}); details merged.` : 'Listing imported')
        form.reset()
        $('#paste', root).value = ''
        $('#extract-note', root).textContent = ''
        openLead(r.lead.id)
      } catch (err) {
        toastError(err)
      }
    })
  })

  // CSV
  $('#csv-file', root).addEventListener('change', async (e) => {
    const file = e.target.files[0]
    if (!file) return
    if (file.size > 2_000_000) return toast('CSV files must be under 2 MB', 'error')
    $('#csv-text', root).value = await file.text()
  })
  $('#csv-template', root).onclick = () => {
    const csv = 'name,category,phone,email,address,city,area,website,jiji_url,title,notes\r\n'
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = 'prospecting-hq-import-template.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }
  $('#csv-import', root).onclick = (e) =>
    busy(e.currentTarget, async () => {
      const csv = $('#csv-text', root).value.trim()
      if (!csv) return toast('Choose a CSV file or paste CSV text', 'error')
      try {
        const r = await post('/jiji/import-csv', { csv })
        $('#csv-result', root).innerHTML = html`<span class="badge good">${r.created} created</span> <span class="badge">${r.merged} merged</span> ${r.failed.length ? html`<span class="badge bad">${r.failed.length} failed</span> <span class="muted">${r.failed.slice(0, 3).map((f) => `row ${f.row}: ${f.error}`).join('; ')}</span>` : ''}`
        toast(`Imported ${r.created + r.merged} row(s)`)
      } catch (err) {
        toastError(err)
      }
    })

  async function loadRecent() {
    $('#recent', root).innerHTML = '<div class="loading"><span class="spinner"></span></div>'
    const { rows } = await get('/leads', { source: 'jiji', pageSize: 100, sample: 'include' })
    $('#recent', root).innerHTML = rows.length
      ? html`<div class="table-wrap"><table class="responsive"><thead><tr><th>Business</th><th>Phone</th><th>Website</th><th>Status</th><th>Listing</th><th>Added</th></tr></thead><tbody>${rows.map(
          (l) => html`<tr class="clickable" data-id="${l.id}"><td><div class="cell-name">${l.name} ${sampleBadge(l)}</div><div class="cell-sub">${[l.category, l.city].filter(Boolean).join(' · ')}</div></td>
            <td data-label="Phone">${l.phone ?? '-'}</td><td data-label="Website">${websiteBadge(l)}</td><td data-label="Status">${statusBadge(l.crm_status)}</td>
            <td data-label="Listing">${l.jiji_url ? html`<a href="${l.jiji_url}" target="_blank" rel="noopener" class="small">Open on Jiji ${raw(icon('external'))}</a>` : '-'}</td><td class="small muted nowrap">${fmtDate(l.discovered_at)}</td></tr>`,
        )}</tbody></table></div>`
      : html`<div class="empty"><strong>No Jiji leads yet</strong>Import a listing to get started.</div>`
    $('#recent', root).onclick = (e) => {
      if (e.target.closest('a')) return
      const tr = e.target.closest('tr[data-id]')
      if (tr) openLead(tr.dataset.id, { onChange: loadRecent })
    }
  }
}
