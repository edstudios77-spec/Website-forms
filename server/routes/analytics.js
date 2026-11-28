import { Router } from 'express'
import { db } from '../db.js'
import { ah } from '../http.js'

const r = Router()

// GET /api/analytics?sample=include|only
r.get('/', ah(async (req, res) => {
  const scope = req.query.sample === 'only' ? 'only' : req.query.sample === 'include' ? 'all' : 'real'
  const cond = (alias = '') => ({ only: `${alias}is_sample`, all: 'true', real: `not ${alias}is_sample` })[scope]
  const filter = `where ${cond()}`
  const [totals, status, source, website, categories, cities, timeline, contacts, sample] = await Promise.all([
    db.query(`
      select count(*)::int as total,
             count(*) filter (where website_status = 'no_website_found')::int as no_website,
             count(*) filter (where website_status = 'has_website')::int as has_website,
             count(*) filter (where not website_verified and website_status in ('unknown','needs_review','no_website_found'))::int as awaiting_verification,
             count(*) filter (where website_status = 'inaccessible')::int as inaccessible,
             count(*) filter (where crm_status <> 'new')::int as contacted,
             count(*) filter (where crm_status = 'interested')::int as interested,
             count(*) filter (where crm_status = 'meeting_scheduled')::int as meetings,
             count(*) filter (where crm_status = 'client_acquired')::int as clients,
             count(*) filter (where saved)::int as saved,
             count(*) filter (where whatsapp_eligible)::int as whatsapp_ready
        from leads ${filter}`),
    db.query(`select crm_status as key, count(*)::int as n from leads ${filter} group by 1`),
    db.query(`select source as key, count(*)::int as n from leads ${filter} group by 1`),
    db.query(`select website_status as key, count(*)::int as n from leads ${filter} group by 1`),
    db.query(`select coalesce(category, 'Uncategorised') as key, count(*)::int as n from leads ${filter} group by 1 order by n desc limit 10`),
    db.query(`select coalesce(city, 'Unknown') as key, count(*)::int as n from leads ${filter} group by 1 order by n desc limit 10`),
    db.query(`select to_char(d, 'YYYY-MM-DD') as day,
                     (select count(*)::int from leads l where l.discovered_at::date = d and ${cond('l.')}) as discovered
                from generate_series(current_date - 29, current_date, interval '1 day') d`),
    db.query(`select count(*)::int as n from lead_activity a join leads l on l.id = a.lead_id where a.type = 'whatsapp' and ${cond('l.')}`),
    db.query('select count(*)::int as n from leads where is_sample'),
  ])
  const t = totals.rows[0]
  res.json({
    totals: { ...t, messages_sent: contacts.rows[0].n, conversion_rate: t.contacted ? Math.round((t.clients / t.contacted) * 1000) / 10 : 0 },
    by_status: status.rows,
    by_source: source.rows,
    by_website: website.rows,
    top_categories: categories.rows,
    top_cities: cities.rows,
    timeline: timeline.rows,
    sample_count: sample.rows[0].n,
    scope,
  })
}))

export default r
