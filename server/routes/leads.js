import { Router } from 'express'
import { db } from '../db.js'
import { HttpError, ah, v } from '../http.js'
import { toCsv } from '../services/csv.js'
import { judgeDuplicates } from '../services/intelligence.js'
import { CRM_STATUSES, SORTS, WEBSITE_STATUSES, leadFilters, logActivity, present, upsertLead } from '../services/leads.js'
import { normalisePhone } from '../services/phone.js'

const r = Router()

const STATUS_LABEL = {
  new: 'New', contacted: 'Contacted', awaiting_response: 'Awaiting response', replied: 'Replied', interested: 'Interested',
  meeting_scheduled: 'Meeting scheduled', proposal_sent: 'Proposal sent', client_acquired: 'Client acquired', not_interested: 'Not interested',
}

// GET /api/leads?q=&source=&status=&website_status=&category=&city=&saved=&sample=&sort=&page=&pageSize=
r.get('/', ah(async (req, res) => {
  const { where, params } = leadFilters(req.query)
  const sort = SORTS[req.query.sort] ?? SORTS.newest
  const pageSize = v.int(req.query.pageSize, 'pageSize', { min: 1, max: 200, def: 50 })
  const page = v.int(req.query.page, 'page', { min: 1, max: 100000, def: 1 })
  const [list, count] = await Promise.all([
    db.query(`select * from leads ${where} order by ${sort} limit ${pageSize} offset ${(page - 1) * pageSize}`, params),
    db.query(`select count(*)::int as n from leads ${where}`, params),
  ])
  res.json({ rows: list.rows.map(present), total: count.rows[0].n, page, pageSize })
}))

// Distinct categories and cities for filter dropdowns.
r.get('/facets', ah(async (_req, res) => {
  const [cats, cities] = await Promise.all([
    db.query(`select category as value, count(*)::int as n from leads where category is not null group by category order by n desc limit 60`),
    db.query(`select city as value, count(*)::int as n from leads where city is not null group by city order by n desc limit 60`),
  ])
  res.json({ categories: cats.rows, cities: cities.rows })
}))

// CSV export with the same filters as the list.
r.get('/export.csv', ah(async (req, res) => {
  const { where, params } = leadFilters(req.query)
  const { rows } = await db.query(`select * from leads ${where} order by discovered_at desc limit 20000`, params)
  const cols = [
    ['Business name', (x) => x.name], ['Category', (x) => x.category], ['Phone', (x) => x.phone],
    ['WhatsApp number', (x) => (x.whatsapp_eligible && x.phone_e164 ? x.phone_e164 : '')],
    ['WhatsApp link', (x) => (x.whatsapp_eligible && x.phone_e164 && !x.is_sample ? `https://wa.me/${x.phone_e164}` : '')],
    ['Email', (x) => x.email], ['Address', (x) => x.address], ['Area', (x) => x.area], ['City', (x) => x.city],
    ['Website', (x) => x.website], ['Website status', (x) => x.website_status], ['Website confidence', (x) => x.website_confidence],
    ['Website verified', (x) => (x.website_verified ? 'yes' : 'no')], ['Google Maps URL', (x) => x.google_maps_url],
    ['Jiji listing URL', (x) => x.jiji_url], ['Source', (x) => x.source], ['Rating', (x) => x.rating], ['Reviews', (x) => x.rating_count],
    ['CRM status', (x) => STATUS_LABEL[x.crm_status]], ['Saved', (x) => (x.saved ? 'yes' : 'no')], ['Priority score', (x) => x.priority_score],
    ['Sample data', (x) => (x.is_sample ? 'SAMPLE' : '')], ['Date discovered', (x) => x.discovered_at],
    ['Last contacted', (x) => x.last_contacted_at], ['Next follow-up', (x) => x.next_follow_up], ['Notes', (x) => x.notes],
  ].map(([label, get]) => ({ label, get }))
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="prospecting-hq-leads-${new Date().toISOString().slice(0, 10)}.csv"`)
  res.send(toCsv(cols, rows))
}))

// Possible duplicates: same phone, or very similar names in the same city.
r.get('/duplicates', ah(async (req, res) => {
  const { rows } = await db.query(
    `select a.id as a_id, b.id as b_id, case when a.phone_e164 is not null and a.phone_e164 = b.phone_e164 then 'Same phone number' else 'Similar name in the same city' end as reason
       from leads a join leads b on a.id < b.id
      where (a.phone_e164 is not null and a.phone_e164 = b.phone_e164)
         or (lower(coalesce(a.city,'')) = lower(coalesce(b.city,'')) and a.city is not null and
             (regexp_replace(lower(a.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(b.name), '[^a-z0-9]', '', 'g')
              or (length(a.name) > 5 and position(regexp_replace(lower(a.name), '[^a-z0-9]', '', 'g') in regexp_replace(lower(b.name), '[^a-z0-9]', '', 'g')) > 0)
              or (length(b.name) > 5 and position(regexp_replace(lower(b.name), '[^a-z0-9]', '', 'g') in regexp_replace(lower(a.name), '[^a-z0-9]', '', 'g')) > 0)))
      limit 50`,
  )
  const ids = [...new Set(rows.flatMap((x) => [x.a_id, x.b_id]))]
  const leads = ids.length ? (await db.query('select * from leads where id = any($1)', [ids])).rows : []
  const byId = new Map(leads.map((l) => [l.id, present(l)]))
  const pairs = rows.map((x) => ({ a: byId.get(x.a_id), b: byId.get(x.b_id), reason: x.reason }))
  let ai = null
  if (req.query.ai === '1' && pairs.length) ai = await judgeDuplicates(pairs.slice(0, 20))
  res.json({
    pairs: pairs.map((p, i) => ({ ...p, ai: ai?.get(i) ? { same_business: ai.get(i).same_business, reason: ai.get(i).reason } : null })),
  })
}))

// Merge two leads: keep one, move activity across, fill gaps, delete the other.
r.post('/merge', ah(async (req, res) => {
  const keepId = v.uuid(req.body?.keepId, 'keepId')
  const removeId = v.uuid(req.body?.removeId, 'removeId')
  if (keepId === removeId) throw new HttpError(400, 'Choose two different leads.')
  const merged = await db.tx(async (c) => {
    const { rows } = await c.query('select * from leads where id = any($1) for update', [[keepId, removeId]])
    const keep = rows.find((x) => x.id === keepId)
    const drop = rows.find((x) => x.id === removeId)
    if (!keep || !drop) throw new HttpError(404, 'Lead not found.')
    const fill = []
    const params = [keepId]
    for (const col of ['category', 'phone', 'phone_e164', 'whatsapp_eligible', 'email', 'address', 'city', 'area', 'website', 'google_place_id', 'google_maps_url', 'google_fetched_at', 'rating', 'rating_count', 'jiji_url', 'jiji_listing_title', 'priority_score', 'ai_summary', 'next_follow_up', 'last_contacted_at']) {
      if ((keep[col] === null || keep[col] === false) && drop[col] !== null) {
        params.push(drop[col])
        fill.push(`${col} = $${params.length}`)
      }
    }
    if (drop.notes) {
      params.push([keep.notes, drop.notes].filter(Boolean).join('\n\n'))
      fill.push(`notes = $${params.length}`)
    }
    if (drop.saved) fill.push('saved = true')
    await c.query('update lead_activity set lead_id = $1 where lead_id = $2', [keepId, removeId])
    await c.query('delete from leads where id = $1', [removeId]) // free unique place/jiji ids first
    if (fill.length) await c.query(`update leads set ${fill.join(', ')}, updated_at = now() where id = $1`, params)
    await c.query('insert into lead_activity (lead_id, type, body, user_id) values ($1, $2, $3, $4)', [keepId, 'merge', `Merged duplicate "${drop.name}" into this lead.`, req.user.id])
    return (await c.query('select * from leads where id = $1', [keepId])).rows[0]
  })
  res.json({ lead: present(merged) })
}))

// Bulk actions: save, unsave, status, delete.
r.post('/bulk', ah(async (req, res) => {
  const ids = v.uuids(req.body?.ids)
  const action = v.oneOf(req.body?.action, 'action', ['save', 'unsave', 'status', 'delete'], { required: true })
  if (action === 'delete') {
    const d = await db.query('delete from leads where id = any($1)', [ids])
    return res.json({ affected: d.rowCount })
  }
  if (action === 'status') {
    const status = v.oneOf(req.body?.status, 'status', CRM_STATUSES, { required: true })
    const { rows } = await db.query('update leads set crm_status = $2, updated_at = now() where id = any($1) and crm_status <> $2 returning id', [ids, status])
    for (const x of rows) await logActivity(x.id, 'status', `Status changed to ${STATUS_LABEL[status]}.`, { userId: req.user.id })
    return res.json({ affected: rows.length })
  }
  const u = await db.query('update leads set saved = $2, updated_at = now() where id = any($1)', [ids, action === 'save'])
  res.json({ affected: u.rowCount })
}))

// Manual lead.
r.post('/', ah(async (req, res) => {
  const b = req.body ?? {}
  const result = await upsertLead(
    {
      name: v.str(b.name, 'Business name', { required: true, max: 300 }),
      category: v.str(b.category, 'Category', { max: 120 }),
      phone: v.str(b.phone, 'Phone', { max: 60 }),
      email: v.str(b.email, 'Email', { max: 254 }),
      address: v.str(b.address, 'Address', { max: 500 }),
      city: v.str(b.city, 'City', { max: 120 }),
      area: v.str(b.area, 'Area', { max: 120 }),
      website: v.str(b.website, 'Website', { max: 2000 }),
      notes: v.str(b.notes, 'Notes', { max: 5000 }),
      source: 'manual',
    },
    { saved: v.bool(b.saved), userId: req.user.id },
  )
  res.status(result.duplicate ? 200 : 201).json({ duplicate: result.duplicate, matchedBy: result.matchedBy, lead: present(result.lead) })
}))

r.get('/:id', ah(async (req, res) => {
  const id = v.uuid(req.params.id)
  const [lead, activity] = await Promise.all([
    db.query('select * from leads where id = $1', [id]),
    db.query(
      `select a.id, a.type, a.body, a.meta, a.created_at, u.username from lead_activity a left join users u on u.id = a.user_id
        where a.lead_id = $1 order by a.created_at desc, a.id desc limit 200`,
      [id],
    ),
  ])
  if (!lead.rows[0]) throw new HttpError(404, 'Lead not found.')
  res.json({ lead: present(lead.rows[0]), activity: activity.rows })
}))

const EDITABLE = ['name', 'category', 'phone', 'email', 'address', 'city', 'area', 'website', 'notes']

r.patch('/:id', ah(async (req, res) => {
  const id = v.uuid(req.params.id)
  const b = req.body ?? {}
  const { rows: cur } = await db.query('select * from leads where id = $1', [id])
  const lead = cur[0]
  if (!lead) throw new HttpError(404, 'Lead not found.')

  const set = []
  const params = [id]
  const put = (col, val) => {
    params.push(val)
    set.push(`${col} = $${params.length}`)
  }
  const logs = []

  for (const f of EDITABLE) {
    if (!(f in b)) continue
    const max = f === 'notes' ? 5000 : f === 'website' ? 2000 : f === 'address' ? 500 : 300
    let val = v.str(b[f], f, { max, required: f === 'name' })
    if (f === 'email' && val && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) throw new HttpError(400, 'Enter a valid email address.')
    if (f === 'website' && val) val = v.url(val, 'Website')
    put(f, val)
    if (f === 'phone') {
      const n = normalisePhone(val)
      put('phone_e164', n?.e164 ?? null)
      put('whatsapp_eligible', Boolean(n?.whatsapp))
    }
    if (f === 'website' && val !== lead.website) {
      put('website_status', val ? 'has_website' : 'unknown')
      put('website_confidence', val ? 'medium' : 'low')
      put('website_verified', false)
      put('website_note', val ? 'Website entered manually; not yet checked.' : null)
    }
  }
  if ('crm_status' in b) {
    const s = v.oneOf(b.crm_status, 'Status', CRM_STATUSES, { required: true })
    if (s !== lead.crm_status) {
      put('crm_status', s)
      logs.push(['status', `Status changed from ${STATUS_LABEL[lead.crm_status]} to ${STATUS_LABEL[s]}.`])
    }
  }
  if ('saved' in b) put('saved', v.bool(b.saved))
  if ('next_follow_up' in b) {
    const d = b.next_follow_up ? String(b.next_follow_up) : null
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new HttpError(400, 'Follow-up date must be YYYY-MM-DD.')
    put('next_follow_up', d)
  }
  if ('website_status' in b) {
    const s = v.oneOf(b.website_status, 'Website status', WEBSITE_STATUSES, { required: true })
    put('website_status', s)
    put('website_verified', v.bool(b.website_verified))
    put('website_confidence', v.bool(b.website_verified) ? 'high' : 'medium')
    put('website_note', v.str(b.website_note, 'Note', { max: 500 }) ?? `Set manually to "${s.replace(/_/g, ' ')}"${v.bool(b.website_verified) ? ' and verified' : ''}.`)
    logs.push(['website_check', `Website status set manually to ${s.replace(/_/g, ' ')}${v.bool(b.website_verified) ? ' (verified)' : ''}.`])
  }
  if (!set.length) return res.json({ lead: present(lead) })

  const { rows } = await db.query(`update leads set ${set.join(', ')}, updated_at = now() where id = $1 returning *`, params)
  for (const [type, body] of logs) await logActivity(id, type, body, { userId: req.user.id })
  if (EDITABLE.some((f) => f in b)) await logActivity(id, 'edit', 'Details updated.', { userId: req.user.id })
  res.json({ lead: present(rows[0]) })
}))

r.delete('/:id', ah(async (req, res) => {
  const d = await db.query('delete from leads where id = $1', [v.uuid(req.params.id)])
  if (!d.rowCount) throw new HttpError(404, 'Lead not found.')
  res.json({ ok: true })
}))

// Activity notes (outreach history and follow-up notes).
r.post('/:id/notes', ah(async (req, res) => {
  const id = v.uuid(req.params.id)
  const body = v.str(req.body?.body, 'Note', { required: true, max: 5000 })
  const type = req.body?.type === 'follow_up' ? 'follow_up' : 'note'
  const { rowCount } = await db.query('select 1 from leads where id = $1', [id])
  if (!rowCount) throw new HttpError(404, 'Lead not found.')
  await logActivity(id, type, body, { userId: req.user.id })
  res.status(201).json({ ok: true })
}))

export default r
