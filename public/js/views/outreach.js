// WhatsApp Outreach: compose, copy, open click-to-chat, and log. Never sends automatically.
import { del, get, patch, post } from '../api.js'
import { openLead } from '../lead.js'
import { state } from '../app.js'
import { $, addDays, busy, confirmDialog, copyText, debounce, fillTemplate, fmtDate, fmtDateTime, html, icon, modal, raw, sampleBadge, statusBadge, toast, toastError } from '../ui.js'

export default async function outreachView(root, { query }) {
  let templates = []
  let lead = null
  let list = 'ready'
  let rows = { ready: [], due: [], search: [] }

  root.innerHTML = html`
    <div class="page-head"><div><h1>WhatsApp Outreach</h1><p>Write a message, open WhatsApp with it ready to send, then log it here. Nothing is ever sent automatically.</p></div>
      <button class="btn" id="manage">Manage templates</button></div>
    <div class="grid" style="grid-template-columns:minmax(0,360px) minmax(0,1fr);align-items:start" id="layout">
      <div class="card">
        <div class="tabs" style="margin:0;padding:0 8px">
          <button data-list="ready" aria-selected="true">Ready to contact</button>
          <button data-list="due" aria-selected="false">Follow-ups due</button>
          <button data-list="search" aria-selected="false">Search</button>
        </div>
        <div style="padding:10px" id="search-box" hidden><input class="input" id="search" type="search" placeholder="Search leads with phone numbers" /></div>
        <div id="queue" style="max-height:70vh;overflow-y:auto"></div>
      </div>
      <div class="card" id="composer"><div class="empty"><strong>Select a lead</strong>Choose a business from the list to write a message.</div></div>
    </div>`
  const mq = matchMedia('(max-width: 900px)')
  const layout = () => ($('#layout', root).style.gridTemplateColumns = mq.matches ? '1fr' : 'minmax(0,360px) minmax(0,1fr)')
  layout()
  mq.addEventListener('change', layout)

  async function loadTemplates() {
    templates = (await get('/outreach/templates')).templates
  }

  async function loadQueue() {
    const r = await get('/outreach/queue')
    rows.ready = r.ready
    rows.due = r.due
    paintQueue()
  }

  function paintQueue() {
    const items = rows[list]
    $('#queue', root).innerHTML = items.length
      ? items
          .map(
            (l) => html`<button class="btn btn-ghost" data-pick="${l.id}" style="display:flex;width:100%;height:auto;justify-content:space-between;text-align:left;padding:10px 12px;border-radius:0;border-bottom:1px solid var(--line-2);${lead?.id === l.id ? 'background:var(--hover)' : ''}">
              <span style="min-width:0"><span class="cell-name truncate" style="display:block">${l.name}</span><span class="cell-sub">${[l.phone, l.city].filter(Boolean).join(' · ')}${list === 'due' && l.next_follow_up ? ` · due ${fmtDate(l.next_follow_up)}` : ''}</span></span>
              <span>${statusBadge(l.crm_status)}</span></button>`,
          )
          .join('')
      : html`<div class="empty small">${list === 'ready' ? 'No new leads with phone numbers. Add some from Google Maps or Jiji.' : list === 'due' ? 'No follow-ups due.' : 'Type to search.'}</div>`.toString()
  }

  async function pick(id) {
    try {
      lead = (await get(`/leads/${id}`)).lead
      paintComposer()
      paintQueue()
      if (mq.matches) $('#composer', root).scrollIntoView({ behavior: 'smooth' })
    } catch (e) {
      toastError(e)
    }
  }

  function paintComposer() {
    const l = lead
    const def = templates.find((t) => t.is_default) ?? templates[0]
    const canWa = l.whatsapp_eligible && l.phone_e164 && !l.is_sample
    $('#composer', root).innerHTML = html`
      <div class="card-head"><div><h2>${l.name} ${sampleBadge(l)}</h2><p>${[l.category, l.area, l.city].filter(Boolean).join(' · ')}</p></div><button class="btn btn-sm" id="details">Details</button></div>
      <div class="card-pad stack">
        <dl class="kv"><dt>Phone</dt><dd>${l.phone ?? '-'}</dd><dt>WhatsApp</dt><dd>${l.phone_e164 ? html`<span class="mono">+${l.phone_e164}</span>${l.whatsapp_eligible ? '' : ' (looks like a landline, so WhatsApp may not work)'}` : 'No usable number'}</dd>
          <dt>Status</dt><dd>${statusBadge(l.crm_status)} ${l.last_contacted_at ? html`<span class="small muted">last contacted ${fmtDateTime(l.last_contacted_at)}</span>` : ''}</dd></dl>
        ${l.is_sample ? html`<div class="banner warn">This is sample data, so WhatsApp is disabled. You can still try the composer.</div>` : ''}
        <div class="form-grid">
          <label class="field"><span>Template</span><select class="select" id="tpl">${templates.map((t) => html`<option value="${t.id}" ${raw(t.id === def?.id ? 'selected' : '')}>${t.name}</option>`)}</select></label>
          ${state.status?.gemini.configured ? html`<label class="field"><span>AI tone</span><div class="row" style="flex-wrap:nowrap"><select class="select" id="tone"><option value="friendly">Friendly</option><option value="professional">Professional</option><option value="brief">Brief</option></select><button class="btn" id="ai-write" title="Personalise with Gemini">${raw(icon('spark'))}</button></div></label>` : ''}
        </div>
        <label class="field"><span>Message</span><textarea class="textarea" id="msg" style="min-height:180px">${fillTemplate(def?.body ?? '', l)}</textarea></label>
        <div class="row between"><span class="small muted" id="count"></span><span class="small faint">Placeholders: {business_name} {category} {city} {area}</span></div>
        <div class="row">
          <button class="btn" id="copy">${raw(icon('copy'))} Copy message</button>
          <a class="btn btn-wa" id="open" target="_blank" rel="noopener" ${raw(canWa ? '' : 'aria-disabled="true" style="pointer-events:none;opacity:.45"')}>${raw(icon('wa'))} Open WhatsApp</a>
          <button class="btn btn-primary" id="sent">${raw(icon('check'))} Mark as sent</button>
        </div>
        <div class="form-grid">
          <label class="field"><span>Follow up on</span><input class="input" type="date" id="followup" value="${l.next_follow_up ? String(l.next_follow_up).slice(0, 10) : addDays(3)}" /></label>
          <label class="field span-all"><span>Follow-up note</span><textarea class="textarea" id="fnote" style="min-height:60px" placeholder="e.g. Said to call back after the weekend"></textarea></label>
        </div>
        <div class="row"><button class="btn btn-sm" id="save-note">Add follow-up note</button></div>
      </div>`
    const msg = $('#msg', root)
    const sync = () => {
      $('#count', root).textContent = `${msg.value.length} characters`
      const a = $('#open', root)
      if (canWa) a.href = `https://wa.me/${l.phone_e164}?text=${encodeURIComponent(msg.value)}`
    }
    msg.addEventListener('input', sync)
    sync()
    $('#tpl', root).onchange = (e) => {
      msg.value = fillTemplate(templates.find((t) => t.id === e.target.value)?.body ?? '', l)
      sync()
    }
    $('#details', root).onclick = () => openLead(l.id, { onChange: () => pick(l.id) })
    $('#copy', root).onclick = () => copyText(msg.value)
    $('#open', root).onclick = () => setTimeout(() => toast('After sending in WhatsApp, click “Mark as sent” to log it.'), 400)
    $('#sent', root).onclick = (e) =>
      busy(e.currentTarget, async () => {
        if (!msg.value.trim()) return toast('The message is empty', 'error')
        try {
          const r = await post('/outreach/log', { leadId: l.id, message: msg.value, next_follow_up: $('#followup', root).value || null })
          lead = r.lead
          toast('Logged as sent')
          await loadQueue()
          paintComposer()
        } catch (err) {
          toastError(err)
        }
      })
    $('#save-note', root).onclick = async () => {
      const body = $('#fnote', root).value.trim()
      const date = $('#followup', root).value
      if (!body && !date) return toast('Write a note or choose a date', 'error')
      try {
        if (body) await post(`/leads/${l.id}/notes`, { body, type: 'follow_up' })
        if (date) await patch(`/leads/${l.id}`, { next_follow_up: date })
        $('#fnote', root).value = ''
        toast('Follow-up saved')
        loadQueue()
      } catch (err) {
        toastError(err)
      }
    }
    const ai = $('#ai-write', root)
    if (ai)
      ai.onclick = (e) =>
        busy(e.currentTarget, async () => {
          try {
            const r = await post('/ai/message', { leadId: l.id, tone: $('#tone', root).value, templateId: $('#tpl', root).value })
            msg.value = r.message
            sync()
          } catch (err) {
            toastError(err)
          }
        })
  }

  function manageTemplates() {
    const paint = () =>
      templates
        .map(
          (t) => html`<form class="card card-pad stack" data-tpl="${t.id}">
            <div class="row between"><input class="input" name="name" value="${t.name}" style="max-width:260px" />${t.is_default ? html`<span class="badge dark">Default</span>` : html`<button type="button" class="btn btn-sm" data-default="${t.id}">Make default</button>`}</div>
            <textarea class="textarea" name="body">${t.body}</textarea>
            <div class="row"><button class="btn btn-sm btn-primary" type="submit">Save</button><button type="button" class="btn btn-sm btn-danger" data-del="${t.id}">Delete</button></div></form>`,
        )
        .join('')
    const m = modal({
      title: 'Message templates',
      wide: true,
      body: html`<p class="small muted">Use {business_name}, {category}, {city} and {area} as placeholders.</p><div class="stack" id="tpls">${raw(paint())}</div>
        <form class="card card-pad stack" id="new-tpl"><h3>New template</h3><input class="input" name="name" placeholder="Template name" required /><textarea class="textarea" name="body" placeholder="Message" required></textarea><div><button class="btn btn-sm btn-primary" type="submit">Add template</button></div></form>`,
      onClose: () => lead && paintComposer(),
    })
    const refresh = async () => {
      await loadTemplates()
      $('#tpls', m.el).innerHTML = paint()
    }
    m.el.addEventListener('submit', async (e) => {
      e.preventDefault()
      const f = Object.fromEntries(new FormData(e.target).entries())
      try {
        if (e.target.id === 'new-tpl') {
          await post('/outreach/templates', f)
          e.target.reset()
        } else await patch(`/outreach/templates/${e.target.dataset.tpl}`, f)
        toast('Template saved')
        refresh()
      } catch (err) {
        toastError(err)
      }
    })
    m.el.addEventListener('click', async (e) => {
      const b = e.target.closest('button')
      if (!b) return
      try {
        if (b.dataset.default) {
          await patch(`/outreach/templates/${b.dataset.default}`, { is_default: true })
          refresh()
        }
        if (b.dataset.del && (await confirmDialog('Delete this template?', { confirmText: 'Delete', danger: true }))) {
          await del(`/outreach/templates/${b.dataset.del}`)
          refresh()
        }
      } catch (err) {
        toastError(err)
      }
    })
  }

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.dataset.pick) return pick(b.dataset.pick)
    if (b.dataset.list) {
      list = b.dataset.list
      root.querySelectorAll('[data-list]').forEach((x) => x.setAttribute('aria-selected', String(x === b)))
      $('#search-box', root).hidden = list !== 'search'
      paintQueue()
      if (list === 'search') $('#search', root).focus()
    }
    if (b.id === 'manage') manageTemplates()
  })
  root.addEventListener('input', debounce(async (e) => {
    if (e.target.id !== 'search') return
    const q = e.target.value.trim()
    rows.search = q ? (await get('/leads', { q, pageSize: 50, sample: 'include' })).rows.filter((l) => l.phone) : []
    paintQueue()
  }, 300))

  await Promise.all([loadTemplates(), loadQueue()])
  if (query.get('lead')) pick(query.get('lead'))
}
