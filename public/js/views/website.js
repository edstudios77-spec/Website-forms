// Website Checker: verify listed websites and record verification.
import { get, patch, post } from '../api.js'
import { openLead } from '../lead.js'
import { $, WEBSITE, busy, fmtDateTime, host, html, icon, options, raw, sampleBadge, toast, toastError, websiteBadge, websiteLabel } from '../ui.js'

export default async function websiteView(root) {
  let filter = 'unchecked'
  const selected = new Set()

  root.innerHTML = html`
    <div class="page-head"><div><h1>Website Checker</h1><p>Checks whether listed websites load. A missing website on a listing is <strong>not</strong> treated as proof a business has no website. Statuses stay unverified until you confirm them.</p></div></div>
    <div class="grid grid-4" id="summary"></div>
    <div class="grid grid-2" style="margin-top:16px">
      <form class="card card-pad stack" id="quick">
        <h2>Quick check</h2>
        <p class="small muted">Check any address without adding it as a lead.</p>
        <div class="row" style="flex-wrap:nowrap"><input class="input" name="url" placeholder="example.com.gh" required /><button class="btn btn-primary" type="submit">Check</button></div>
        <div id="quick-result"></div>
      </form>
      <div class="card card-pad stack">
        <h2>How statuses work</h2>
        <dl class="kv small">
          <dt>${raw(websiteLabel('has_website'))}</dt><dd>The site loaded successfully when checked.</dd>
          <dt>${raw(websiteLabel('no_website_found'))}</dt><dd>No website was listed by the source. Low confidence until you verify it.</dd>
          <dt>${raw(websiteLabel('needs_review'))}</dt><dd>Social media page, parked domain, or the site blocked the check.</dd>
          <dt>${raw(websiteLabel('inaccessible'))}</dt><dd>Domain did not resolve, timed out, or returned an error.</dd>
          <dt>${raw(websiteLabel('unknown'))}</dt><dd>Not enough information yet.</dd>
        </dl>
      </div>
    </div>
    <div class="card" style="margin-top:16px">
      <div class="toolbar">
        <select class="select" id="flt">${options([['unchecked', 'Websites not yet checked'], ['no_website_found', 'No website found (unverified)'], ['needs_review', 'Needs review'], ['inaccessible', 'Inaccessible'], ['unknown', 'Unknown'], ['has_website', 'Has website'], ['all', 'All leads']], filter)}</select>
        <div class="row" style="margin-left:auto"><button class="btn btn-sm" id="check-sel" disabled>${raw(icon('globe'))} Check selected</button><button class="btn btn-sm btn-primary" id="check-all">Check all listed</button></div>
      </div>
      <div id="list"></div>
    </div>`

  async function loadSummary() {
    const { summary } = await get('/website/summary')
    const n = (s) => summary.find((x) => x.website_status === s)?.n ?? 0
    const unchecked = summary.reduce((a, x) => a + x.unchecked, 0)
    $('#summary', root).innerHTML = html`
      <div class="card stat"><div class="label">Has website</div><div class="value">${n('has_website')}</div></div>
      <div class="card stat"><div class="label">No website found</div><div class="value">${n('no_website_found')}</div><div class="hint">${summary.find((x) => x.website_status === 'no_website_found')?.verified ?? 0} verified</div></div>
      <div class="card stat"><div class="label">Needs review / inaccessible</div><div class="value">${n('needs_review') + n('inaccessible')}</div></div>
      <div class="card stat"><div class="label">Listed but unchecked</div><div class="value">${unchecked}</div></div>`
  }

  let rows = []
  async function loadList() {
    $('#list', root).innerHTML = '<div class="loading"><span class="spinner"></span></div>'
    const q = filter === 'all' || filter === 'unchecked' ? {} : { website_status: filter }
    const r = await get('/leads', { ...q, pageSize: 200, sort: 'updated' })
    rows = filter === 'unchecked' ? r.rows.filter((l) => l.website && !l.website_checked_at) : r.rows
    selected.clear()
    paint()
  }

  function paint() {
    $('#check-sel', root).disabled = !selected.size
    $('#list', root).innerHTML = rows.length
      ? html`<div class="table-wrap"><table class="responsive"><thead><tr><th class="check-col"><input type="checkbox" id="all" aria-label="Select all"/></th><th>Business</th><th>Website</th><th>Status</th><th>Last check</th><th>Verify</th></tr></thead><tbody>${rows.map(
          (l) => html`<tr data-id="${l.id}">
            <td class="check-col"><input type="checkbox" data-sel="${l.id}" ${raw(selected.has(l.id) ? 'checked' : '')}/></td>
            <td><button class="btn btn-ghost btn-sm" style="padding:0;height:auto" data-open="${l.id}"><span class="cell-name">${l.name}</span></button> ${sampleBadge(l)}<div class="cell-sub">${[l.category, l.city].filter(Boolean).join(' · ')}</div></td>
            <td data-label="Website">${l.website ? html`<a href="${l.website}" target="_blank" rel="noopener" class="small">${host(l.website)}</a>` : html`<span class="faint small">None recorded</span>`}</td>
            <td data-label="Status">${websiteBadge(l)}<div class="cell-sub" style="max-width:320px">${l.website_note ?? ''}</div></td>
            <td data-label="Last check" class="small muted nowrap">${l.website_checked_at ? fmtDateTime(l.website_checked_at) : 'Never'}${l.website_http_status ? ` · HTTP ${l.website_http_status}` : ''}</td>
            <td><div class="row" style="flex-wrap:nowrap"><button class="btn btn-sm" data-check="${l.id}">Check</button><select class="select" data-verify="${l.id}" style="width:auto;height:30px"><option value="">Verify as…</option>${options(WEBSITE.filter(([v]) => v !== 'unknown'), '')}</select></div></td>
          </tr>`,
        )}</tbody></table></div>`
      : html`<div class="empty"><strong>Nothing here</strong>${filter === 'unchecked' ? 'Every listed website has been checked.' : 'No leads with this status.'}</div>`
  }

  async function check(ids, btn) {
    await busy(btn, async () => {
      try {
        for (let i = 0; i < ids.length; i += 10) await post('/website/check', { ids: ids.slice(i, i + 10) })
        toast(`Checked ${ids.length} lead(s)`)
        await Promise.all([loadSummary(), loadList()])
      } catch (e) {
        toastError(e)
      }
    })
  }

  root.addEventListener('change', async (e) => {
    if (e.target.id === 'flt') {
      filter = e.target.value
      return loadList()
    }
    if (e.target.id === 'all') {
      rows.forEach((r) => (e.target.checked ? selected.add(r.id) : selected.delete(r.id)))
      return paint()
    }
    if (e.target.dataset.sel) {
      e.target.checked ? selected.add(e.target.dataset.sel) : selected.delete(e.target.dataset.sel)
      $('#check-sel', root).disabled = !selected.size
      return
    }
    if (e.target.dataset.verify && e.target.value) {
      try {
        await patch(`/leads/${e.target.dataset.verify}`, { website_status: e.target.value, website_verified: true })
        toast('Verified')
        await Promise.all([loadSummary(), loadList()])
      } catch (err) {
        toastError(err)
      }
    }
  })
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.dataset.check) return check([b.dataset.check], b)
    if (b.dataset.open) return openLead(b.dataset.open, { onChange: () => Promise.all([loadSummary(), loadList()]) })
    if (b.id === 'check-sel') return check([...selected], b)
    if (b.id === 'check-all') {
      const ids = rows.map((r) => r.id)
      if (!ids.length) return toast('No leads in this list', 'error')
      return check(ids, b)
    }
  })
  $('#quick', root).addEventListener('submit', async (e) => {
    e.preventDefault()
    await busy(e.target.querySelector('button'), async () => {
      try {
        const { result } = await post('/website/check-url', { url: e.target.url.value })
        $('#quick-result', root).innerHTML = html`<div class="banner ${result.status === 'has_website' ? '' : result.status === 'inaccessible' ? 'bad' : 'warn'}"><div><strong>${websiteLabel(result.status)}</strong> (${result.confidence} confidence${result.http_status ? `, HTTP ${result.http_status}` : ''}). ${result.note}</div></div>`
      } catch (err) {
        toastError(err)
      }
    })
  })

  await Promise.all([loadSummary(), loadList()])
}
