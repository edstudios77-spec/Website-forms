// Settings and API configuration. Shows connection status only; keys stay on the server.
import { patch, post } from '../api.js'
import { navigate, refreshStatus, state } from '../app.js'
import { $, busy, confirmDialog, fmtNum, html, toast, toastError } from '../ui.js'

export default async function settingsView(root) {
  const s = await refreshStatus()
  const card = (name, ok, body, actions = '') =>
    html`<div class="card card-pad stack"><div class="row between"><h2>${name}</h2><span class="badge ${ok ? 'good' : ''}"><span class="dot ${ok ? 'on' : 'off'}"></span>${ok ? 'Connected' : 'Not connected'}</span></div>${body}${actions ? html`<div class="row">${actions}</div>` : ''}</div>`

  root.innerHTML = html`
    <div class="page-head"><div><h1>Settings & API Configuration</h1><p>API keys are stored only as server environment variables and never sent to the browser. Missing keys are fine during development: the app runs in demo mode.</p></div></div>
    <div class="grid grid-2">
      ${card(
        'Google Places API',
        s.google.configured,
        html`<p class="small muted">${s.google.configured ? 'Live searches use the Places API (New) Text Search.' : 'Not configured. Google Maps Discovery uses labelled sample data.'} Set <span class="mono">GOOGLE_MAPS_API_KEY</span>.</p>
          <p class="small">Used today: <strong>${fmtNum(s.google.used_today)}</strong> of ${fmtNum(s.google.daily_limit)} requests (<span class="mono">GOOGLE_DAILY_SEARCH_LIMIT</span>).</p>`,
        s.google.configured ? html`<button class="btn btn-sm" data-test="google">Test connection</button>` : '',
      )}
      ${card(
        'Gemini API',
        s.gemini.configured,
        html`<p class="small muted">${s.gemini.configured ? `Model: ${s.gemini.model}. Used for classification, scoring, Opportunity Finder, listing extraction and message writing.` : 'Not configured. AI features use the transparent rules-based engine instead.'} Set <span class="mono">GEMINI_API_KEY</span>.</p>
          <p class="small">Used today: <strong>${fmtNum(s.gemini.used_today)}</strong> of ${fmtNum(s.gemini.daily_limit)} requests.</p>`,
        s.gemini.configured ? html`<button class="btn btn-sm" data-test="gemini">Test connection</button>` : '',
      )}
      ${card(
        'Jiji authorised import',
        false,
        html`<p class="small muted">No authorised Jiji feed is connected. Jiji has no public API, and this app does not scrape it. Available now:</p>
          <ul class="small" style="margin:0;padding-left:18px">${s.jiji.methods.map((m) => html`<li>${m}</li>`)}</ul>`,
        html`<a class="btn btn-sm" href="/jiji" data-link>Open Jiji Discovery</a>`,
      )}
      ${card(
        'Database',
        s.database.connected,
        s.database.connected
          ? html`<p class="small muted">PostgreSQL connected (${s.database.latency_ms} ms). Set with <span class="mono">DATABASE_URL</span>.</p><p class="small">${fmtNum(s.database.leads)} leads stored, ${fmtNum(s.database.sample)} of them sample data.</p>`
          : html`<p class="small" style="color:var(--bad)">${s.database.error ?? 'Not connected.'}</p>`,
      )}
    </div>

    <div class="grid grid-2" style="margin-top:16px">
      <div class="card card-pad stack">
        <h2>Data management</h2>
        <div class="stack">
          <div class="row between"><div><strong class="small">Sample data</strong><p class="small muted">${fmtNum(s.database.sample ?? 0)} fictional demo records saved from demo-mode searches.</p></div><button class="btn btn-sm btn-danger" id="purge-samples" ${s.database.sample ? '' : 'disabled'}>Delete sample data</button></div>
          <div class="row between"><div><strong class="small">Google content older than 30 days</strong><p class="small muted">Google Maps Platform terms limit how long Places content may be cached. Place IDs are kept. ${fmtNum(s.database.google_expired ?? 0)} record(s) are due.</p></div><button class="btn btn-sm" id="retention" ${s.database.google_expired ? '' : 'disabled'}>${s.google.configured ? 'Refresh from Google' : 'Clear expired data'}</button></div>
        </div>
      </div>
      <form class="card card-pad stack" id="account">
        <h2>Your account</h2>
        <div class="form-grid">
          <label class="field"><span>Username</span><input class="input" name="username" value="${state.user?.username ?? ''}" autocapitalize="none" /></label>
          <label class="field"><span>New password</span><input class="input" type="password" name="newPassword" autocomplete="new-password" placeholder="Leave blank to keep" /></label>
          <label class="field"><span>Current password *</span><input class="input" type="password" name="currentPassword" autocomplete="current-password" required /></label>
        </div>
        <div><button class="btn btn-primary btn-sm" type="submit">Save account</button></div>
      </form>
    </div>

    <div class="card card-pad stack" style="margin-top:16px">
      <h2>Environment variables</h2>
      <p class="small muted">Set these in your hosting provider (on Vercel: Project → Settings → Environment Variables), then redeploy.</p>
      <div class="table-wrap"><table><tbody>
        ${[
          ['GOOGLE_MAPS_API_KEY', 'Google Cloud key with Places API (New) enabled. Restrict it to that API.', s.google.configured],
          ['GEMINI_API_KEY', 'Key from Google AI Studio.', s.gemini.configured],
          ['GEMINI_MODEL', `Optional. Currently ${s.gemini.model}.`, true],
          ['DATABASE_URL', 'PostgreSQL connection string.', s.database.connected],
          ['APP_USERNAME / APP_PASSWORD_HASH', 'First sign-in account, created when no user exists.', true],
          ['GOOGLE_DAILY_SEARCH_LIMIT / GEMINI_DAILY_REQUEST_LIMIT', 'Optional daily caps that protect your bill.', true],
        ].map(([k, d, ok]) => html`<tr><td class="mono small nowrap">${k}</td><td class="small muted">${d}</td><td><span class="dot ${ok ? 'on' : 'off'}"></span></td></tr>`)}
      </tbody></table></div>
    </div>`

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.dataset.test)
      return busy(b, async () => {
        try {
          const r = await post(`/settings/test/${b.dataset.test}`)
          toast(`${b.dataset.test === 'google' ? 'Google Places' : 'Gemini'} OK (${r.latency_ms} ms)`)
        } catch (err) {
          toastError(err)
        }
      })
    if (b.id === 'purge-samples') {
      if (!(await confirmDialog('Delete all sample (demo) records?', { confirmText: 'Delete', danger: true }))) return
      try {
        const r = await post('/settings/purge-samples')
        toast(`Deleted ${r.deleted} sample record(s)`)
        navigate('/settings', { replace: true })
      } catch (err) {
        toastError(err)
      }
    }
    if (b.id === 'retention')
      return busy(b, async () => {
        try {
          const r = await post('/settings/google-retention', {})
          toast(`Refreshed ${r.refreshed}, cleared ${r.cleared}`)
          navigate('/settings', { replace: true })
        } catch (err) {
          toastError(err)
        }
      })
  })
  $('#account', root).addEventListener('submit', async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    if (!f.newPassword) delete f.newPassword
    await busy(e.target.querySelector('[type=submit]'), async () => {
      try {
        const r = await patch('/auth/account', f)
        state.user = r.user
        e.target.currentPassword.value = ''
        e.target.newPassword.value = ''
        toast('Account updated')
      } catch (err) {
        toastError(err)
      }
    })
  })
}
