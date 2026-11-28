// Google Maps Discovery (Places API (New) Text Search, via the backend).
import { get, post } from '../api.js'
import { openLead } from '../lead.js'
import { state } from '../app.js'
import { $, busy, fmtDateTime, host, html, icon, raw, toast, toastError } from '../ui.js'

const EXAMPLES = ['Restaurants in East Legon', 'Hotels in Accra', 'Hair salons in Madina', 'Construction companies in Tema', 'Pharmacies in Kumasi', 'Schools in Ghana']

export default async function googleView(root, { query }) {
  const status = state.status
  let results = []
  let lastQuery = ''
  let nextPageToken = null
  let demo = false
  const selected = new Set()
  const filters = { text: '', phone: false, noWebsite: false, whatsapp: false, minRating: '', hideAdded: false }

  root.innerHTML = html`
    <div class="page-head">
      <div><h1>Google Maps Discovery</h1><p>Search businesses on Google Maps by category, name and location. Save the ones you want into your leads.</p></div>
    </div>
    ${status && !status.google.configured
      ? html`<div class="banner warn" style="margin-bottom:16px"><div><strong>Demo mode.</strong> No Google Places API key is configured, so searches run over a small set of clearly labelled, fictional sample businesses. Add <span class="mono">GOOGLE_MAPS_API_KEY</span> to search real businesses.</div></div>`
      : ''}
    <form class="card card-pad stack" id="search-form">
      <label class="field"><span>Search</span><input class="input" name="textQuery" placeholder="e.g. Restaurants in East Legon" value="${query.get('q') ?? ''}" /></label>
      <details>
        <summary class="small muted" style="cursor:pointer">Or build a search from fields</summary>
        <div class="form-grid" style="margin-top:12px">
          <label class="field"><span>Business category</span><input class="input" name="category" placeholder="Restaurant" /></label>
          <label class="field"><span>Business name</span><input class="input" name="name" placeholder="Optional" /></label>
          <label class="field"><span>Keywords</span><input class="input" name="keyword" placeholder="e.g. catering" /></label>
          <label class="field"><span>Neighbourhood</span><input class="input" name="area" placeholder="East Legon" /></label>
          <label class="field"><span>City / location</span><input class="input" name="city" placeholder="Accra" /></label>
        </div>
      </details>
      <div class="row between">
        <div class="chips">${EXAMPLES.map((x) => html`<button type="button" class="chip" data-example="${x}">${x}</button>`)}</div>
        <button class="btn btn-primary" type="submit">${raw(icon('search'))} Search</button>
      </div>
    </form>
    <div class="card" style="margin-top:16px" id="results-card" hidden>
      <div class="card-head"><div><h2 id="results-title"></h2><p id="results-sub"></p></div><div class="row" id="bulk"></div></div>
      <div class="toolbar">
        <input class="input grow" id="flt-text" type="search" placeholder="Filter results" />
        <label class="check small"><input type="checkbox" id="flt-phone" /> Has phone</label>
        <label class="check small"><input type="checkbox" id="flt-whatsapp" /> WhatsApp-ready</label>
        <label class="check small"><input type="checkbox" id="flt-noweb" /> No website listed</label>
        <label class="check small"><input type="checkbox" id="flt-hide" /> Hide already added</label>
        <select class="select" id="flt-rating" style="max-width:150px"><option value="">Any rating</option><option value="3.5">3.5★ and up</option><option value="4">4★ and up</option><option value="4.5">4.5★ and up</option></select>
      </div>
      <div id="results"></div>
      <div class="row between" style="padding:0 12px 12px"><span></span><button class="btn btn-sm" id="more" hidden>Load more results</button></div>
      <div class="attribution" id="attribution"></div>
    </div>
    <div class="card" style="margin-top:16px"><div class="card-head"><h2>Recent searches</h2></div><div id="history"></div></div>`

  const visible = () =>
    results.filter(
      (x) =>
        (!filters.text || `${x.name} ${x.category ?? ''} ${x.address ?? ''}`.toLowerCase().includes(filters.text)) &&
        (!filters.phone || x.phone) &&
        (!filters.whatsapp || x.whatsapp_eligible) &&
        (!filters.noWebsite || !x.website) &&
        (!filters.hideAdded || !x.lead_id) &&
        (!filters.minRating || (x.rating ?? 0) >= Number(filters.minRating)),
    )

  function paint() {
    const list = visible()
    $('#results-card', root).hidden = false
    $('#results-title', root).textContent = `${results.length} result${results.length === 1 ? '' : 's'}${list.length !== results.length ? ` · ${list.length} shown` : ''}`
    $('#results-sub', root).textContent = `“${lastQuery}”${demo ? ' · Sample data' : ''}`
    $('#attribution', root).innerHTML = demo ? 'Sample data for demonstration. Not real businesses.' : 'Results from Google Maps. Business data © Google.'
    $('#more', root).hidden = !nextPageToken
    $('#results', root).innerHTML = list.length
      ? html`<div class="table-wrap"><table class="responsive"><thead><tr>
          <th class="check-col"><input type="checkbox" id="all" aria-label="Select all"/></th><th>Business</th><th>Phone</th><th>Website</th><th>Rating</th><th></th>
        </tr></thead><tbody>${list.map(
          (x) => html`<tr>
            <td class="check-col"><input type="checkbox" data-sel="${x.google_place_id}" ${raw(selected.has(x.google_place_id) ? 'checked' : '')} aria-label="Select ${x.name}"/></td>
            <td><div class="cell-name">${x.name} ${x.is_sample ? html`<span class="badge warn">Sample</span>` : ''}</div><div class="cell-sub">${[x.category, x.address].filter(Boolean).join(' · ')}</div></td>
            <td data-label="Phone" class="nowrap">${x.phone ?? html`<span class="faint">Not listed</span>`}${x.phone && !x.whatsapp_eligible ? html` <span class="badge" title="Looks like a landline">Landline?</span>` : ''}</td>
            <td data-label="Website">${x.website ? html`<a href="${x.website}" target="_blank" rel="noopener" class="small">${host(x.website)}</a>` : html`<span class="badge dark" title="Not proof they have no website">None listed</span>`}</td>
            <td data-label="Rating" class="nowrap">${x.rating ? `${x.rating}★ (${x.rating_count ?? 0})` : html`<span class="faint">-</span>`}</td>
            <td class="nowrap"><div class="row" style="flex-wrap:nowrap">
              ${x.google_maps_url ? html`<a class="btn btn-sm btn-icon" href="${x.google_maps_url}" target="_blank" rel="noopener" title="Open in Google Maps">${raw(icon('map'))}</a>` : ''}
              ${x.lead_id
                ? html`<button class="btn btn-sm" data-open="${x.lead_id}">${x.saved ? '★ Saved' : 'In leads'}</button>`
                : html`<button class="btn btn-sm" data-add="${x.google_place_id}">Add</button><button class="btn btn-sm" data-save="${x.google_place_id}" title="Add and save">${raw(icon('star'))}</button>`}
            </div></td></tr>`,
        )}</tbody></table></div>`
      : html`<div class="empty"><strong>No results${results.length ? ' match these filters' : ''}</strong>${demo && !results.length ? 'Demo mode only has sample restaurants, hotels, salons, construction firms, pharmacies and schools.' : 'Try a broader search or different area.'}</div>`
    paintBulk()
  }

  function paintBulk() {
    const n = selected.size
    $('#bulk', root).innerHTML = n
      ? html`<span class="small muted">${n} selected</span><button class="btn btn-sm" id="add-sel">Add selected</button><button class="btn btn-sm btn-primary" id="save-sel">${raw(icon('star'))} Save selected</button>`
      : html`<button class="btn btn-sm" id="add-all" ${raw(visible().filter((x) => !x.lead_id).length ? '' : 'disabled')}>Add all shown</button>`
  }

  async function search(body, { append = false } = {}) {
    const btn = $('#search-form button[type=submit]', root)
    await busy(append ? $('#more', root) : btn, async () => {
      try {
        const r = await post('/discovery/google/search', body)
        lastQuery = r.query
        demo = r.demo
        nextPageToken = r.nextPageToken
        results = append ? [...results, ...r.results.filter((x) => !results.some((y) => y.google_place_id === x.google_place_id))] : r.results
        if (!append) selected.clear()
        paint()
        if (!append) loadHistory()
      } catch (e) {
        toastError(e)
      }
    })
  }

  async function save(ids, saved) {
    const items = results.filter((x) => ids.includes(x.google_place_id))
    if (!items.length) return
    try {
      const r = await post('/discovery/google/save', { results: items, saved })
      for (const it of r.items) {
        const x = results.find((y) => y.google_place_id === it.lead.google_place_id) ?? results.find((y) => y.name === it.lead.name)
        if (x) Object.assign(x, { lead_id: it.id, saved: it.lead.saved })
      }
      toast(`${saved ? 'Saved' : 'Added'} ${r.saved} business${r.saved === 1 ? '' : 'es'}${r.duplicates ? ` (${r.duplicates} already in leads, merged)` : ''}`)
      selected.clear()
      paint()
    } catch (e) {
      toastError(e)
    }
  }

  async function loadHistory() {
    try {
      const { history } = await get('/discovery/history')
      $('#history', root).innerHTML = history.length
        ? html`<div class="table-wrap"><table><tbody>${history.map(
            (h) => html`<tr class="clickable" data-q="${h.source === 'google' ? h.query : ''}"><td>${h.query}</td><td class="small muted">${h.source === 'opportunity' ? 'Opportunity Finder' : 'Google'}${h.demo ? ' · demo' : ''}</td><td class="small muted nowrap">${h.result_count} result${h.result_count === 1 ? '' : 's'}</td><td class="small muted nowrap">${fmtDateTime(h.created_at)}</td></tr>`,
          )}</tbody></table></div>`
        : html`<div class="empty">No searches yet.</div>`
    } catch {
      /* ignore */
    }
  }

  $('#search-form', root).addEventListener('submit', (e) => {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.target).entries())
    if (!Object.values(data).some((v) => v.trim())) return toast('Enter something to search for', 'error')
    search(data)
  })
  root.addEventListener('click', (e) => {
    const t = e.target.closest('button, tr[data-q]')
    if (!t) return
    if (t.dataset.example) {
      $('input[name=textQuery]', root).value = t.dataset.example
      return search({ textQuery: t.dataset.example })
    }
    if (t.dataset.q) {
      $('input[name=textQuery]', root).value = t.dataset.q
      return search({ textQuery: t.dataset.q })
    }
    if (t.dataset.add) return busy(t, () => save([t.dataset.add], false))
    if (t.dataset.save) return busy(t, () => save([t.dataset.save], true))
    if (t.dataset.open) return openLead(t.dataset.open)
    if (t.id === 'add-sel') return busy(t, () => save([...selected], false))
    if (t.id === 'save-sel') return busy(t, () => save([...selected], true))
    if (t.id === 'add-all') return busy(t, () => save(visible().filter((x) => !x.lead_id).map((x) => x.google_place_id), false))
    if (t.id === 'more') return search({ textQuery: lastQuery, pageToken: nextPageToken }, { append: true })
  })
  root.addEventListener('change', (e) => {
    const id = e.target.id
    if (id === 'all') {
      visible().forEach((x) => (e.target.checked ? selected.add(x.google_place_id) : selected.delete(x.google_place_id)))
      return paint()
    }
    if (e.target.dataset.sel) {
      e.target.checked ? selected.add(e.target.dataset.sel) : selected.delete(e.target.dataset.sel)
      return paintBulk()
    }
    const map = { 'flt-phone': 'phone', 'flt-noweb': 'noWebsite', 'flt-whatsapp': 'whatsapp', 'flt-hide': 'hideAdded' }
    if (map[id]) filters[map[id]] = e.target.checked
    if (id === 'flt-rating') filters.minRating = e.target.value
    if (map[id] || id === 'flt-rating') paint()
  })
  root.addEventListener('input', (e) => {
    if (e.target.id === 'flt-text') {
      filters.text = e.target.value.trim().toLowerCase()
      paint()
    }
  })

  loadHistory()
  if (query.get('q')) search({ textQuery: query.get('q') })
}
