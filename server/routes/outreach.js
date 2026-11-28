import { Router } from 'express'
import { db } from '../db.js'
import { HttpError, ah, v } from '../http.js'
import { logActivity, present } from '../services/leads.js'

const r = Router()

// Templates ------------------------------------------------------------------------
r.get('/templates', ah(async (_req, res) => {
  const { rows } = await db.query('select * from outreach_templates order by is_default desc, created_at')
  res.json({ templates: rows })
}))

r.post('/templates', ah(async (req, res) => {
  const name = v.str(req.body?.name, 'Template name', { required: true, max: 120 })
  const body = v.str(req.body?.body, 'Message', { required: true, max: 2000 })
  const { rows } = await db.query('insert into outreach_templates (name, body) values ($1, $2) returning *', [name, body])
  res.status(201).json({ template: rows[0] })
}))

r.patch('/templates/:id', ah(async (req, res) => {
  const id = v.uuid(req.params.id)
  const name = v.str(req.body?.name, 'Template name', { max: 120 })
  const body = v.str(req.body?.body, 'Message', { max: 2000 })
  const makeDefault = v.bool(req.body?.is_default)
  const { rows } = await db.tx(async (c) => {
    if (makeDefault) await c.query('update outreach_templates set is_default = false')
    return c.query(
      `update outreach_templates set name = coalesce($2, name), body = coalesce($3, body),
              is_default = case when $4 then true else is_default end, updated_at = now()
        where id = $1 returning *`,
      [id, name, body, makeDefault],
    )
  })
  if (!rows[0]) throw new HttpError(404, 'Template not found.')
  res.json({ template: rows[0] })
}))

r.delete('/templates/:id', ah(async (req, res) => {
  const { rows } = await db.query('select count(*)::int as n from outreach_templates')
  if (rows[0].n <= 1) throw new HttpError(400, 'Keep at least one template.')
  const d = await db.query('delete from outreach_templates where id = $1', [v.uuid(req.params.id)])
  if (!d.rowCount) throw new HttpError(404, 'Template not found.')
  res.json({ ok: true })
}))

// Queue ----------------------------------------------------------------------------
// Leads ready for outreach and follow-ups that are due.
r.get('/queue', ah(async (req, res) => {
  const sample = req.query.sample === 'include' ? '' : 'and not is_sample'
  const [ready, due] = await Promise.all([
    db.query(
      `select * from leads where phone_e164 is not null and crm_status = 'new' ${sample}
        order by saved desc, priority_score desc nulls last, discovered_at desc limit 100`,
    ),
    db.query(
      `select * from leads where next_follow_up is not null and next_follow_up <= current_date + 1
          and crm_status not in ('client_acquired','not_interested') ${sample}
        order by next_follow_up limit 100`,
    ),
  ])
  res.json({ ready: ready.rows.map(present), due: due.rows.map(present) })
}))

// Logging -------------------------------------------------------------------------
// Called only after the user clicks "Open WhatsApp" / "Mark as sent". Nothing is sent automatically.
r.post('/log', ah(async (req, res) => {
  const id = v.uuid(req.body?.leadId, 'leadId')
  const message = v.str(req.body?.message, 'Message', { required: true, max: 2000 })
  const followUp = req.body?.next_follow_up ? String(req.body.next_follow_up) : null
  if (followUp && !/^\d{4}-\d{2}-\d{2}$/.test(followUp)) throw new HttpError(400, 'Follow-up date must be YYYY-MM-DD.')
  const { rows } = await db.query(
    `update leads set last_contacted_at = now(),
            crm_status = case when crm_status = 'new' then 'contacted' else crm_status end,
            next_follow_up = coalesce($2::date, next_follow_up), updated_at = now()
      where id = $1 returning *`,
    [id, followUp],
  )
  if (!rows[0]) throw new HttpError(404, 'Lead not found.')
  await logActivity(id, 'whatsapp', message, { meta: { channel: 'whatsapp' }, userId: req.user.id })
  if (followUp) await logActivity(id, 'follow_up', `Follow-up scheduled for ${followUp}.`, { userId: req.user.id })
  res.json({ lead: present(rows[0]) })
}))

export default r
