// Lead detail drawer: view and edit every field, status, website, AI insight, notes and history.
import { del, get, patch, post } from './api.js'
import {
  CRM, SOURCE_LABEL, WEBSITE, busy, confirmDialog, fmtDate, fmtDateTime, html, icon, options, raw,
  sampleBadge, scoreBadge, statusBadge, toast, toastError, websiteBadge,
} from './ui.js'

const ACT_LABEL = { created: 'Created', status: 'Status', note: 'Note', whatsapp: 'WhatsApp message', follow_up: 'Follow-up', website_check: 'Website', ai: 'AI', edit: 'Edited', merge: 'Merged' }

export async function openLead(id, { onChange } = {}) {
  const overlay = document.createElement('div')
  overlay.className = 'overlay'
  overlay.innerHTML = '<aside class="drawer" role="dialog" aria-modal="true" aria-label="Lead details"><div class="loading"><span class="spinner"></span></div></aside>'
  document.body.append(overlay)
  const drawer = overlay.firstElementChild
  let changed = false
  const close = () => {
    overlay.remove()
    document.removeEventListener('keydown', onKey)
    if (changed) onChange?.()
  }
  const onKey = (e) => e.key === 'Escape' && !e.target.closest('input, textarea, select') && close()
  document.addEventListener('keydown', onKey)
  overlay.addEventListener('mousedown', (e) => e.target === overlay && close())
  overlay.addEventListener('click', (e) => e.target.closest('a[data-link]') && close())

  async function load() {
    try {
      const { lead, activity } = await get(`/leads/${id}`)
      paint(lead, activity)
    } catch (e) {
      drawer.innerHTML = html`<div class="drawer-body"><div class="banner bad">${e.message}</div><button class="btn" data-x>Close</button></div>`
      drawer.querySelector('[data-x]').onclick = close
    }
  }

  function paint(l, activity) {
    const signals = l.ai_signals?.signals ?? []
    const missing = l.ai_signals?.missing_info ?? []
    drawer.innerHTML = html`
      <div class="drawer-head">
        <div style="min-width:0">
          <div class="row">${statusBadge(l.crm_status)} ${websiteBadge(l)} ${sampleBadge(l)} <span class="badge outline">${SOURCE_LABEL[l.source]}</span></div>
          <h2 style="margin-top:8px;font-size:18px">${l.name}</h2>
          <p class="muted small">${[l.category, l.area, l.city].filter(Boolean).join(' · ')}</p>
        </div>
        <div class="row" style="flex-wrap:nowrap">
          <button class="btn btn-sm" data-save-toggle title="${l.saved ? 'Remove from saved' : 'Save lead'}">${raw(icon('star'))}${l.saved ? 'Saved' : 'Save'}</button>
          <button class="btn btn-ghost btn-icon" data-close aria-label="Close">${raw(icon('x'))}</button>
        </div>
      </div>
      <div class="drawer-body">
        <div class="row">
          ${l.whatsapp_url ? html`<a class="btn btn-wa btn-sm" href="/outreach?lead=${l.id}" data-link>${raw(icon('wa'))} WhatsApp</a>` : l.is_sample && l.phone ? html`<span class="badge warn">WhatsApp disabled for sample data</span>` : ''}
          ${l.phone ? html`<a class="btn btn-sm" href="tel:${l.phone_e164 ? `+${l.phone_e164}` : l.phone}">Call</a>` : ''}
          ${l.google_maps_url ? html`<a class="btn btn-sm" href="${l.google_maps_url}" target="_blank" rel="noopener">${raw(icon('external'))} Google Maps</a>` : ''}
          ${l.jiji_url ? html`<a class="btn btn-sm" href="${l.jiji_url}" target="_blank" rel="noopener">${raw(icon('external'))} Jiji listing</a>` : ''}
          ${l.website ? html`<a class="btn btn-sm" href="${l.website}" target="_blank" rel="noopener">${raw(icon('external'))} Website</a>` : ''}
        </div>

        <section class="card card-pad stack">
          <div class="row between"><h3>Pipeline</h3><span class="small muted">${l.last_contacted_at ? `Last contacted ${fmtDateTime(l.last_contacted_at)}` : 'Not contacted yet'}</span></div>
          <div class="form-grid">
            <label class="field"><span>Status</span><select class="select" data-status>${options(CRM, l.crm_status)}</select></label>
            <label class="field"><span>Next follow-up</span><input class="input" type="date" data-followup value="${l.next_follow_up ? String(l.next_follow_up).slice(0, 10) : ''}" /></label>
          </div>
        </section>

        <section class="card card-pad stack">
          <div class="row between"><h3>Website</h3>${websiteBadge(l)}</div>
          <p class="small muted">${l.website_note ?? 'No website information yet.'}${l.website_checked_at ? ` Checked ${fmtDateTime(l.website_checked_at)}.` : ''} Confidence: ${l.website_verified ? 'verified by you' : l.website_confidence}.</p>
          <div class="row">
            <button class="btn btn-sm" data-check>${raw(icon('globe'))} ${l.website ? 'Check website' : 'Re-check'}</button>
            <select class="select" data-wstatus style="width:auto;height:30px">${options(WEBSITE, l.website_status)}</select>
            <button class="btn btn-sm" data-wverify>Mark verified</button>
          </div>
        </section>

        <section class="card card-pad stack">
          <div class="row between"><h3>AI insight</h3><div class="row">${scoreBadge(l.priority_score)}<button class="btn btn-sm" data-ai>${raw(icon('spark'))} ${l.ai_updated_at ? 'Re-analyse' : 'Analyse'}</button></div></div>
          ${l.ai_summary
            ? html`<p>${l.ai_summary}</p>
                ${signals.length ? html`<ul class="small" style="margin:0;padding-left:18px">${signals.map((s) => html`<li>${s}</li>`)}</ul>` : ''}
                ${missing.length ? html`<p class="small muted">Missing: ${missing.join(', ')}</p>` : ''}
                <p class="small faint">${l.ai_source === 'gemini' ? 'Gemini' : 'Rules-based'} analysis, ${fmtDateTime(l.ai_updated_at)}. Uses only the data stored for this lead.</p>`
            : html`<p class="small muted">Not analysed yet.</p>`}
        </section>

        <form class="card card-pad stack" data-edit>
          <div class="row between"><h3>Details</h3><button class="btn btn-primary btn-sm" type="submit">Save details</button></div>
          <div class="form-grid">
            <label class="field span-all"><span>Business name</span><input class="input" name="name" value="${l.name}" required /></label>
            <label class="field"><span>Category</span><input class="input" name="category" value="${l.category ?? ''}" /></label>
            <label class="field"><span>Phone</span><input class="input" name="phone" value="${l.phone ?? ''}" inputmode="tel" /></label>
            <label class="field"><span>Email</span><input class="input" name="email" type="email" value="${l.email ?? ''}" /></label>
            <label class="field"><span>Website</span><input class="input" name="website" value="${l.website ?? ''}" placeholder="https://" /></label>
            <label class="field span-all"><span>Address</span><input class="input" name="address" value="${l.address ?? ''}" /></label>
            <label class="field"><span>Area / neighbourhood</span><input class="input" name="area" value="${l.area ?? ''}" /></label>
            <label class="field"><span>City</span><input class="input" name="city" value="${l.city ?? ''}" /></label>
            <label class="field span-all"><span>Notes</span><textarea class="textarea" name="notes">${l.notes ?? ''}</textarea></label>
          </div>
          <dl class="kv">
            <dt>WhatsApp</dt><dd>${l.phone_e164 ? (l.whatsapp_eligible ? `+${l.phone_e164}` : `+${l.phone_e164} (looks like a landline)`) : 'No usable number'}</dd>
            <dt>Rating</dt><dd>${l.rating !== null ? `${l.rating}★ (${l.rating_count ?? 0} reviews, Google)` : '-'}</dd>
            <dt>Source</dt><dd>${SOURCE_LABEL[l.source]}${l.source_note ? `: ${l.source_note}` : ''}</dd>
            <dt>Discovered</dt><dd>${fmtDate(l.discovered_at)}</dd>
            ${l.google_place_id && !l.is_sample ? html`<dt>Google place ID</dt><dd class="mono small">${l.google_place_id}</dd>` : ''}
          </dl>
        </form>

        <section class="card card-pad stack">
          <h3>Add note</h3>
          <form class="stack" data-note>
            <textarea class="textarea" name="body" placeholder="Call notes, replies, next steps" required></textarea>
            <div class="row between">
              <label class="check small"><input type="checkbox" name="follow_up" /> Follow-up note</label>
              <button class="btn btn-sm" type="submit">Add note</button>
            </div>
          </form>
        </section>

        <section class="stack">
          <h3>History</h3>
          ${activity.length
            ? html`<ul class="timeline">${activity.map(
                (a) => html`<li><div class="row between"><strong class="small">${ACT_LABEL[a.type] ?? a.type}</strong><span class="small faint">${fmtDateTime(a.created_at)}${a.username ? ` · ${a.username}` : ''}</span></div><div style="white-space:pre-wrap">${a.body ?? ''}</div></li>`,
              )}</ul>`
            : html`<p class="muted small">No activity yet.</p>`}
        </section>

        <div><button class="btn btn-danger btn-sm" data-delete>Delete lead</button></div>
      </div>`

    const q = (s) => drawer.querySelector(s)
    q('[data-close]').onclick = close
    const update = async (body, msg) => {
      try {
        await patch(`/leads/${l.id}`, body)
        changed = true
        if (msg) toast(msg)
        await load()
      } catch (e) {
        toastError(e)
      }
    }
    q('[data-save-toggle]').onclick = () => update({ saved: !l.saved }, l.saved ? 'Removed from saved' : 'Saved')
    q('[data-status]').onchange = (e) => update({ crm_status: e.target.value }, 'Status updated')
    q('[data-followup]').onchange = (e) => update({ next_follow_up: e.target.value || null }, 'Follow-up date saved')
    q('[data-wverify]').onclick = () => update({ website_status: q('[data-wstatus]').value, website_verified: true }, 'Website status verified')
    q('[data-wstatus]').onchange = (e) => update({ website_status: e.target.value, website_verified: false }, 'Website status updated')
    q('[data-check]').onclick = (e) =>
      busy(e.currentTarget, async () => {
        try {
          await post('/website/check', { ids: [l.id] })
          changed = true
          await load()
        } catch (err) {
          toastError(err)
        }
      })
    q('[data-ai]').onclick = (e) =>
      busy(e.currentTarget, async () => {
        try {
          await post('/ai/analyze', { ids: [l.id] })
          changed = true
          await load()
        } catch (err) {
          toastError(err)
        }
      })
    q('[data-edit]').onsubmit = (e) => {
      e.preventDefault()
      const f = Object.fromEntries(new FormData(e.target).entries())
      update(f, 'Details saved')
    }
    q('[data-note]').onsubmit = async (e) => {
      e.preventDefault()
      const f = new FormData(e.target)
      try {
        await post(`/leads/${l.id}/notes`, { body: f.get('body'), type: f.get('follow_up') ? 'follow_up' : 'note' })
        changed = true
        toast('Note added')
        await load()
      } catch (err) {
        toastError(err)
      }
    }
    q('[data-delete]').onclick = async () => {
      if (!(await confirmDialog(`Delete "${l.name}" and its history? This cannot be undone.`, { confirmText: 'Delete', danger: true }))) return
      try {
        await del(`/leads/${l.id}`)
        changed = true
        toast('Lead deleted')
        close()
      } catch (err) {
        toastError(err)
      }
    }
  }

  await load()
}
