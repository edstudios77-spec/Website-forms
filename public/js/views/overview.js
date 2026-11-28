// Overview dashboard.
import { get } from '../api.js'
import { navigate, state } from '../app.js'
import { openLead } from '../lead.js'
import { $, fmtDate, fmtNum, html, icon, raw, sampleBadge, statusBadge, websiteBadge } from '../ui.js'

export default async function overviewView(root) {
  const [a, recent, queue] = await Promise.all([
    get('/analytics'),
    get('/leads', { pageSize: 8, sort: 'newest', sample: 'include' }),
    get('/outreach/queue'),
  ])
  const s = state.status
  const t = a.totals
  root.innerHTML = html`
    <div class="page-head"><div><h1>Overview</h1><p>Find Ghanaian businesses that need a website, organise them, and reach out on WhatsApp.</p></div></div>
    ${s && (!s.google.configured || !s.gemini.configured)
      ? html`<div class="banner ${s.google.configured ? '' : 'warn'}" style="margin-bottom:16px"><div>${!s.google.configured ? html`<strong>Demo mode:</strong> Google searches return labelled sample data until <span class="mono">GOOGLE_MAPS_API_KEY</span> is set. ` : ''}${!s.gemini.configured ? 'Gemini is not configured, so AI features use the rules-based engine. ' : ''}<a href="/settings" data-link>Open settings</a></div></div>`
      : ''}
    <form class="card card-pad row" id="quick" style="flex-wrap:nowrap;margin-bottom:16px">
      <input class="input" name="q" placeholder="Search Google Maps, e.g. Pharmacies in Kumasi" />
      <button class="btn btn-primary" type="submit">${raw(icon('search'))} Search</button>
    </form>
    <div class="grid grid-4">
      ${[
        ['Businesses discovered', t.total, '/leads'],
        ['No website found', t.no_website, '/leads?website_status=no_website_found'],
        ['Contacted', t.contacted, '/pipeline'],
        ['Clients acquired', t.clients, '/analytics'],
      ].map(([l, v, href]) => html`<a class="card stat" href="${href}" data-link style="text-decoration:none"><div class="label">${l}</div><div class="value">${fmtNum(v)}</div></a>`)}
    </div>
    <div class="grid grid-2" style="margin-top:16px">
      <div class="card"><div class="card-head"><h2>Recently added</h2><a class="btn btn-sm" href="/leads" data-link>All leads</a></div>
        ${recent.rows.length
          ? html`<div class="table-wrap"><table><tbody>${recent.rows.map(
              (l) => html`<tr class="clickable" data-id="${l.id}"><td><div class="cell-name">${l.name} ${sampleBadge(l)}</div><div class="cell-sub">${[l.category, l.city].filter(Boolean).join(' · ')}</div></td><td>${websiteBadge(l)}</td><td class="small muted nowrap">${fmtDate(l.discovered_at)}</td></tr>`,
            )}</tbody></table></div>`
          : html`<div class="empty"><strong>No leads yet</strong>Start with a Google Maps search or a Jiji import.</div>`}
      </div>
      <div class="stack">
        <div class="card"><div class="card-head"><h2>Follow-ups due</h2><a class="btn btn-sm" href="/outreach" data-link>Outreach</a></div>
          ${queue.due.length
            ? html`<div class="table-wrap"><table><tbody>${queue.due.slice(0, 6).map((l) => html`<tr class="clickable" data-id="${l.id}"><td class="cell-name">${l.name}</td><td>${statusBadge(l.crm_status)}</td><td class="small muted nowrap">${fmtDate(l.next_follow_up)}</td></tr>`)}</tbody></table></div>`
            : html`<div class="empty small">Nothing due.</div>`}
        </div>
        <div class="card card-pad stack">
          <h2>Ready for outreach</h2>
          <p class="small muted">${fmtNum(queue.ready.length)} new lead(s) with phone numbers, ${fmtNum(t.whatsapp_ready)} WhatsApp-ready in total.</p>
          <div class="row"><a class="btn btn-sm btn-wa" href="/outreach" data-link>${raw(icon('wa'))} Start outreach</a><a class="btn btn-sm" href="/ai" data-link>${raw(icon('spark'))} Opportunity Finder</a><a class="btn btn-sm" href="/website-checker" data-link>${raw(icon('globe'))} Check websites</a></div>
        </div>
      </div>
    </div>`

  $('#quick', root).addEventListener('submit', (e) => {
    e.preventDefault()
    const q = e.target.q.value.trim()
    if (q) navigate(`/google?q=${encodeURIComponent(q)}`)
  })
  root.addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-id]')
    if (tr) openLead(tr.dataset.id, { onChange: () => navigate('/', { replace: true }) })
  })
}
