// Analytics and Reports.
import { get } from '../api.js'
import { $, CRM, SOURCE_LABEL, crmLabel, fmtNum, html, icon, options, raw, websiteLabel } from '../ui.js'

export default async function analyticsView(root) {
  let scope = ''
  root.innerHTML = html`
    <div class="page-head"><div><h1>Analytics & Reports</h1><p>How discovery and outreach are performing.</p></div>
      <div class="row"><select class="select" id="scope" style="width:auto">${options([['', 'Real businesses only'], ['include', 'Real + sample data'], ['only', 'Sample data only']], '')}</select></div></div>
    <div id="out"><div class="loading"><span class="spinner"></span></div></div>`

  const bars = (rows, label = (k) => k) => {
    const max = Math.max(1, ...rows.map((r) => r.n))
    return rows.length
      ? html`<div class="bars">${rows.map((r) => html`<div class="bar-row"><span class="truncate" title="${label(r.key)}">${label(r.key)}</span><div class="bar-track"><div class="bar-fill" style="width:${(r.n / max) * 100}%"></div></div><span class="n">${fmtNum(r.n)}</span></div>`)}</div>`
      : html`<div class="empty small">No data yet.</div>`
  }

  async function load() {
    const a = await get('/analytics', { sample: scope })
    const t = a.totals
    const statusRows = CRM.map(([k]) => ({ key: k, n: a.by_status.find((x) => x.key === k)?.n ?? 0 }))
    const maxDay = Math.max(1, ...a.timeline.map((d) => d.discovered))
    const exportLink = (q, label) => html`<a class="btn btn-sm" href="/api/leads/export.csv?${new URLSearchParams({ ...q, ...(scope ? { sample: scope } : {}) }).toString()}">${raw(icon('download'))} ${label}</a>`
    $('#out', root).innerHTML = html`
      ${a.scope !== 'real' ? html`<div class="banner warn" style="margin-bottom:16px">These figures ${a.scope === 'only' ? 'only cover' : 'include'} fictional sample data.</div>` : a.sample_count ? html`<div class="banner" style="margin-bottom:16px">${a.sample_count} sample record(s) are excluded from these figures.</div>` : ''}
      <div class="grid grid-4">
        ${[
          ['Total discovered', t.total, `${fmtNum(t.saved)} saved`],
          ['No website found', t.no_website, 'Unverified until confirmed'],
          ['Has website', t.has_website, `${fmtNum(t.inaccessible)} inaccessible`],
          ['Awaiting verification', t.awaiting_verification, 'Website status not confirmed'],
          ['Contacted', t.contacted, `${fmtNum(t.messages_sent)} WhatsApp messages logged`],
          ['Interested', t.interested, `${fmtNum(t.whatsapp_ready)} WhatsApp-ready leads`],
          ['Meetings scheduled', t.meetings, ''],
          ['Clients acquired', t.clients, `${t.conversion_rate}% of contacted leads`],
        ].map(([l, v, h]) => html`<div class="card stat"><div class="label">${l}</div><div class="value">${fmtNum(v)}</div><div class="hint">${h}</div></div>`)}
      </div>
      <div class="card" style="margin-top:16px"><div class="card-head"><div><h2>Conversion rate</h2><p>Clients acquired ÷ leads contacted</p></div><div class="value" style="font-size:24px;font-weight:600">${t.conversion_rate}%</div></div>${bars(statusRows, crmLabel)}</div>
      <div class="grid grid-2" style="margin-top:16px">
        <div class="card"><div class="card-head"><h2>Discovered in the last 30 days</h2></div>
          <div class="spark">${a.timeline.map((d) => html`<div style="height:${(d.discovered / maxDay) * 100}%" title="${d.day}: ${d.discovered}"></div>`)}</div>
          <div class="row between small muted" style="padding:0 18px 14px"><span>${a.timeline[0]?.day}</span><span>Today</span></div></div>
        <div class="card"><div class="card-head"><h2>Website status</h2></div>${bars(a.by_website, websiteLabel)}</div>
        <div class="card"><div class="card-head"><h2>Discovery source</h2></div>${bars(a.by_source, (k) => SOURCE_LABEL[k] ?? k)}</div>
        <div class="card"><div class="card-head"><h2>Top categories</h2></div>${bars(a.top_categories)}</div>
        <div class="card"><div class="card-head"><h2>Top cities</h2></div>${bars(a.top_cities)}</div>
        <div class="card card-pad stack"><h2>Export reports (CSV)</h2><p class="small muted">Spreadsheet files you can open in Excel or Google Sheets.</p>
          <div class="row">${exportLink({}, 'All leads')}${exportLink({ website_status: 'no_website_found' }, 'No website found')}${exportLink({ status: 'interested' }, 'Interested')}${exportLink({ status: 'client_acquired' }, 'Clients')}${exportLink({ saved: '1' }, 'Saved leads')}</div></div>
      </div>`
  }

  root.addEventListener('change', (e) => {
    if (e.target.id === 'scope') {
      scope = e.target.value
      load()
    }
  })
  await load()
}
