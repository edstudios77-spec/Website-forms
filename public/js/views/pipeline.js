// CRM / Sales Pipeline: Kanban board with drag and drop (and a status menu on touch screens).
import { get, patch } from '../api.js'
import { openLead } from '../lead.js'
import { $, CRM, SOURCE_LABEL, debounce, fmtDate, html, options, raw, sampleBadge, scoreBadge, toast, toastError, websiteBadge } from '../ui.js'

export default async function pipelineView(root) {
  const f = { q: '', source: '', saved: '', sample: '' }
  let leads = []

  root.innerHTML = html`
    <div class="page-head"><div><h1>CRM Pipeline</h1><p>Drag a lead to move it to a new stage. On mobile, use the stage menu on each card. Every change is saved and logged.</p></div></div>
    <div class="card" style="margin-bottom:16px"><div class="toolbar" style="border:0">
      <input class="input grow" id="q" type="search" placeholder="Search leads" />
      <select class="select" id="source">${options(Object.entries(SOURCE_LABEL), '', { empty: 'All sources' })}</select>
      <label class="check small"><input type="checkbox" id="saved" /> Saved only</label>
      <label class="check small"><input type="checkbox" id="sample" /> Include sample data</label>
    </div></div>
    <div class="board" id="board"></div>`

  async function load() {
    const r = await get('/leads', { ...f, pageSize: 200, sort: 'updated' })
    leads = r.rows
    paint(r.total)
  }

  function paint(total) {
    $('#board', root).innerHTML = CRM.map(([key, label]) => {
      const items = leads.filter((l) => l.crm_status === key)
      return html`<section class="column" data-col="${key}">
        <div class="column-head"><span>${label}</span><span class="muted">${items.length}</span></div>
        <div class="column-body" data-drop="${key}">${items.map(
          (l) => html`<article class="deal" draggable="true" data-id="${l.id}">
            <div class="row between" style="flex-wrap:nowrap"><strong class="truncate">${l.name}</strong>${scoreBadge(l.priority_score)}</div>
            <div class="small muted truncate">${[l.category, l.city].filter(Boolean).join(' · ') || SOURCE_LABEL[l.source]}</div>
            <div class="row" style="margin-top:6px">${websiteBadge(l)} ${sampleBadge(l)}${l.next_follow_up ? html`<span class="badge outline">Follow up ${fmtDate(l.next_follow_up)}</span>` : ''}</div>
            <select class="select" data-move="${l.id}" aria-label="Move ${l.name}">${options(CRM, l.crm_status)}</select>
          </article>`,
        )}</div></section>`
    }).join('')
    if (total > leads.length) toast(`Showing the 200 most recently updated of ${total} leads. Use search to narrow down.`)
  }

  async function move(id, status) {
    const lead = leads.find((l) => l.id === id)
    if (!lead || lead.crm_status === status) return
    const prev = lead.crm_status
    lead.crm_status = status
    paint(0)
    try {
      await patch(`/leads/${id}`, { crm_status: status })
    } catch (e) {
      lead.crm_status = prev
      paint(0)
      toastError(e)
    }
  }

  // Drag and drop
  root.addEventListener('dragstart', (e) => {
    const card = e.target.closest('.deal')
    if (!card) return
    e.dataTransfer.setData('text/plain', card.dataset.id)
    e.dataTransfer.effectAllowed = 'move'
    card.classList.add('dragging')
  })
  root.addEventListener('dragend', (e) => e.target.closest('.deal')?.classList.remove('dragging'))
  root.addEventListener('dragover', (e) => {
    const zone = e.target.closest('[data-drop]')
    if (!zone) return
    e.preventDefault()
    root.querySelectorAll('.drop').forEach((z) => z !== zone && z.classList.remove('drop'))
    zone.classList.add('drop')
  })
  root.addEventListener('dragleave', (e) => {
    const zone = e.target.closest('[data-drop]')
    if (zone && !zone.contains(e.relatedTarget)) zone.classList.remove('drop')
  })
  root.addEventListener('drop', (e) => {
    const zone = e.target.closest('[data-drop]')
    if (!zone) return
    e.preventDefault()
    zone.classList.remove('drop')
    move(e.dataTransfer.getData('text/plain'), zone.dataset.drop)
  })

  root.addEventListener('change', (e) => {
    if (e.target.dataset.move) return move(e.target.dataset.move, e.target.value)
    if (e.target.id === 'source') f.source = e.target.value
    if (e.target.id === 'saved') f.saved = e.target.checked ? '1' : ''
    if (e.target.id === 'sample') f.sample = e.target.checked ? 'include' : ''
    if (['source', 'saved', 'sample'].includes(e.target.id)) load()
  })
  root.addEventListener('input', debounce((e) => {
    if (e.target.id === 'q') {
      f.q = e.target.value.trim()
      load()
    }
  }, 300))
  root.addEventListener('click', (e) => {
    if (e.target.closest('select')) return
    const card = e.target.closest('.deal')
    if (card) openLead(card.dataset.id, { onChange: load })
  })

  await load()
}
