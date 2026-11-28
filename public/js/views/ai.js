// AI Lead Intelligence: Opportunity Finder, lead analysis and duplicate detection.
import { get, post } from '../api.js'
import { openLead } from '../lead.js'
import { state } from '../app.js'
import { $, busy, confirmDialog, html, icon, raw, sampleBadge, scoreBadge, toast, toastError, websiteBadge } from '../ui.js'

const EXAMPLES = [
  'Find restaurants in East Legon that do not appear to have websites and have publicly listed phone numbers.',
  'Hair salons in Madina without a website',
  'Well-rated hotels in Accra with phone numbers',
  'Construction companies in Tema that have no website',
]

export default async function aiView(root, { query }) {
  const s = state.status
  const engine = s?.gemini.configured ? `Gemini (${s.gemini.model})` : 'Rules-based engine (Gemini not configured)'
  root.innerHTML = html`
    <div class="page-head"><div><h1>AI Lead Intelligence</h1><p>Find, score and clean up prospects. The AI only works with data from your searches and leads. It never invents phone numbers, locations, ratings or websites.</p></div>
      <span class="badge ${s?.gemini.configured ? 'good' : ''}">${engine}</span></div>
    ${!s?.google.configured ? html`<div class="banner warn" style="margin-bottom:16px">Google Places is in demo mode, so Opportunity Finder searches the labelled sample data.</div>` : ''}
    <div class="tabs" role="tablist">
      <button role="tab" aria-selected="true" data-tab="finder">Opportunity Finder</button>
      <button role="tab" aria-selected="false" data-tab="analyse">Lead scoring</button>
      <button role="tab" aria-selected="false" data-tab="dupes">Duplicate detection</button>
    </div>

    <section data-panel="finder" class="stack">
      <form class="card card-pad stack" id="finder">
        <label class="field"><span>Describe the prospects you want</span><textarea class="textarea" name="request" style="min-height:80px" required placeholder="Find restaurants in East Legon that do not appear to have websites and have publicly listed phone numbers.">${query.get('request') ?? ''}</textarea></label>
        <div class="row between"><div class="chips">${EXAMPLES.map((x) => html`<button type="button" class="chip" data-example="${x}">${x.length > 60 ? `${x.slice(0, 58)}…` : x}</button>`)}</div><button class="btn btn-primary" type="submit">${raw(icon('spark'))} Find opportunities</button></div>
      </form>
      <div id="finder-out"></div>
    </section>

    <section data-panel="analyse" hidden class="stack">
      <div class="card card-pad row between">
        <div><h2>Score leads</h2><p class="small muted">Classifies each lead, notes missing information, rates the website opportunity and sets a 0–100 priority.</p></div>
        <div class="row"><button class="btn" id="analyse-new">Analyse unscored leads</button><button class="btn" id="analyse-all">Re-analyse top 50</button></div>
      </div>
      <div class="card"><div class="card-head"><h2>Highest priority prospects</h2><a class="btn btn-sm" href="/leads?sort=priority" data-link>Open in leads</a></div><div id="top"></div></div>
    </section>

    <section data-panel="dupes" hidden class="stack">
      <div class="card card-pad row between">
        <div><h2>Possible duplicates</h2><p class="small muted">Pairs that share a phone number or have very similar names in the same city.${s?.gemini.configured ? ' Gemini can double-check each pair.' : ''}</p></div>
        <div class="row"><button class="btn" id="dupes-scan">Scan</button>${s?.gemini.configured ? html`<button class="btn" id="dupes-ai">${raw(icon('spark'))} Scan with Gemini</button>` : ''}</div>
      </div>
      <div id="dupes"></div>
    </section>`

  const tab = (name) => {
    root.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.tab === name)))
    root.querySelectorAll('[data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== name))
    if (name === 'analyse') loadTop()
    if (name === 'dupes') scanDupes(false)
  }
  root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => tab(b.dataset.tab)))

  // Opportunity Finder ------------------------------------------------------------
  let found = []
  const finder = $('#finder', root)
  finder.addEventListener('submit', async (e) => {
    e.preventDefault()
    const request = finder.request.value.trim()
    if (request.length < 5) return toast('Describe what you are looking for', 'error')
    await busy(finder.querySelector('[type=submit]'), async () => {
      try {
        const r = await post('/ai/opportunity', { request })
        found = r.results
        paintFinder(r)
      } catch (err) {
        toastError(err)
      }
    })
  })

  function paintFinder(r) {
    const p = r.plan
    $('#finder-out', root).innerHTML = html`
      <div class="card">
        <div class="card-head"><div><h2>${found.length} ranked prospect${found.length === 1 ? '' : 's'}</h2>
          <p>${p.explanation} Searched: ${p.searches.map((x) => `“${x}”`).join(', ')}. ${r.found} businesses found before filters.${r.demo ? ' Sample data.' : ''} Plan by ${p.source === 'gemini' ? 'Gemini' : 'rules'}.</p></div>
          <button class="btn btn-sm btn-primary" id="save-found" ${raw(found.some((x) => !x.lead_id) ? '' : 'disabled')}>${raw(icon('star'))} Save all</button></div>
        ${found.length
          ? html`<div class="table-wrap"><table class="responsive"><thead><tr><th>Score</th><th>Business</th><th>Phone</th><th>Website</th><th>Why</th><th></th></tr></thead><tbody>${found.map(
              (x, i) => html`<tr><td>${scoreBadge(x.score)}</td>
                <td><div class="cell-name">${x.name}</div><div class="cell-sub">${[x.category, x.address].filter(Boolean).join(' · ')}${x.rating ? ` · ${x.rating}★` : ''}</div></td>
                <td data-label="Phone" class="nowrap">${x.phone ?? '-'}</td>
                <td data-label="Website">${x.website ? html`<span class="badge good">Listed</span>` : html`<span class="badge dark" title="Not proof they have none">None listed</span>`}</td>
                <td data-label="Why" class="small" style="max-width:360px">${x.reason}</td>
                <td class="nowrap">${x.lead_id ? html`<button class="btn btn-sm" data-open="${x.lead_id}">In leads</button>` : html`<button class="btn btn-sm" data-save-one="${i}">${raw(icon('star'))} Save</button>`}${x.google_maps_url ? html` <a class="btn btn-sm btn-icon" href="${x.google_maps_url}" target="_blank" rel="noopener" title="Google Maps">${raw(icon('map'))}</a>` : ''}</td></tr>`,
            )}</tbody></table></div><div class="attribution">${r.demo ? 'Sample data, not real businesses.' : 'Business data from Google Maps. Scores are estimates.'}</div>`
          : html`<div class="empty"><strong>No matches</strong>Try a broader request.</div>`}
      </div>`
  }

  async function saveFound(indexes, btn) {
    const items = indexes.map((i) => found[i]).filter((x) => !x.lead_id)
    if (!items.length) return
    await busy(btn, async () => {
      try {
        const r = await post('/discovery/google/save', { results: items, saved: true })
        r.items.forEach((it) => {
          const x = found.find((f) => f.google_place_id === it.lead.google_place_id)
          if (x) x.lead_id = it.id
        })
        // Store the finder score so it is visible in leads.
        toast(`Saved ${r.saved} prospect(s)`)
        $('#finder-out', root).querySelectorAll('[data-save-one]').forEach((b) => {
          const x = found[Number(b.dataset.saveOne)]
          if (x.lead_id) b.outerHTML = html`<button class="btn btn-sm" data-open="${x.lead_id}">In leads</button>`.toString()
        })
        const all = $('#save-found', root)
        if (all) all.disabled = !found.some((x) => !x.lead_id)
      } catch (e) {
        toastError(e)
      }
    })
  }

  // Lead scoring ------------------------------------------------------------------
  async function loadTop() {
    $('#top', root).innerHTML = '<div class="loading"><span class="spinner"></span></div>'
    const { rows } = await get('/leads', { sort: 'priority', pageSize: 25 })
    const scored = rows.filter((l) => l.priority_score !== null)
    $('#top', root).innerHTML = scored.length
      ? html`<div class="table-wrap"><table class="responsive"><thead><tr><th>Score</th><th>Business</th><th>Website</th><th>Summary</th></tr></thead><tbody>${scored.map(
          (l) => html`<tr class="clickable" data-lead="${l.id}"><td>${scoreBadge(l.priority_score)}</td><td><div class="cell-name">${l.name} ${sampleBadge(l)}</div><div class="cell-sub">${[l.category, l.city].filter(Boolean).join(' · ')}</div></td><td data-label="Website">${websiteBadge(l)}</td><td data-label="Summary" class="small" style="max-width:420px">${l.ai_summary ?? ''}<div class="faint">${l.ai_signals?.website_opportunity ? `${l.ai_signals.website_opportunity} opportunity · ` : ''}${l.ai_source === 'gemini' ? 'Gemini' : 'Rules'}</div></td></tr>`,
        )}</tbody></table></div>`
      : html`<div class="empty"><strong>No scored leads yet</strong>Click “Analyse unscored leads”.</div>`
  }

  async function analyse(mode, btn) {
    await busy(btn, async () => {
      try {
        const { rows } = await get('/leads', { sort: mode === 'new' ? 'newest' : 'priority', pageSize: mode === 'new' ? 200 : 50 })
        const ids = (mode === 'new' ? rows.filter((l) => l.priority_score === null) : rows).map((l) => l.id).slice(0, 50)
        if (!ids.length) return toast('All leads are already scored')
        for (let i = 0; i < ids.length; i += 10) await post('/ai/analyze', { ids: ids.slice(i, i + 10) })
        toast(`Analysed ${ids.length} lead(s)`)
        loadTop()
      } catch (e) {
        toastError(e)
      }
    })
  }

  // Duplicates ----------------------------------------------------------------------
  async function scanDupes(ai, btn) {
    const run = async () => {
      try {
        const { pairs } = await get('/leads/duplicates', ai ? { ai: '1' } : {})
        const card = (l) => html`<div class="stack" style="gap:2px"><strong>${l.name}</strong><span class="small muted">${[l.phone, l.city, l.source].filter(Boolean).join(' · ')}</span>${l.jiji_url ? html`<span class="small faint">Jiji listing</span>` : ''}</div>`
        $('#dupes', root).innerHTML = pairs.length
          ? html`<div class="card"><div class="table-wrap"><table class="responsive"><thead><tr><th>Lead A</th><th>Lead B</th><th>Why</th><th></th></tr></thead><tbody>${pairs.map(
              (p) => html`<tr><td>${card(p.a)}</td><td>${card(p.b)}</td><td class="small">${p.reason}${p.ai ? html`<div><span class="badge ${p.ai.same_business ? 'warn' : 'good'}">${p.ai.same_business ? 'Gemini: same business' : 'Gemini: different'}</span> ${p.ai.reason}</div>` : ''}</td>
                <td class="nowrap"><button class="btn btn-sm" data-merge="${p.a.id}|${p.b.id}">Keep A, merge B</button> <button class="btn btn-sm" data-merge="${p.b.id}|${p.a.id}">Keep B, merge A</button></td></tr>`,
            )}</tbody></table></div></div>`
          : html`<div class="card"><div class="empty"><strong>No likely duplicates found</strong>New leads are also matched automatically by Google place, Jiji link, phone number and name + city.</div></div>`
      } catch (e) {
        toastError(e)
      }
    }
    btn ? busy(btn, run) : run()
  }

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button, tr[data-lead]')
    if (!b) return
    if (b.dataset.example) {
      finder.request.value = b.dataset.example
      return finder.requestSubmit()
    }
    if (b.dataset.open) return openLead(b.dataset.open)
    if (b.dataset.lead) return openLead(b.dataset.lead, { onChange: loadTop })
    if (b.dataset.saveOne) return saveFound([Number(b.dataset.saveOne)], b)
    if (b.id === 'save-found') return saveFound(found.map((_, i) => i), b)
    if (b.id === 'analyse-new') return analyse('new', b)
    if (b.id === 'analyse-all') return analyse('all', b)
    if (b.id === 'dupes-scan') return scanDupes(false, b)
    if (b.id === 'dupes-ai') return scanDupes(true, b)
    if (b.dataset.merge) {
      const [keepId, removeId] = b.dataset.merge.split('|')
      if (!(await confirmDialog('Merge these leads? Notes and history move to the kept lead, and the other is deleted.', { confirmText: 'Merge' }))) return
      try {
        await post('/leads/merge', { keepId, removeId })
        toast('Leads merged')
        scanDupes(false)
      } catch (err) {
        toastError(err)
      }
    }
  })

  if (query.get('tab')) tab(query.get('tab'))
}
