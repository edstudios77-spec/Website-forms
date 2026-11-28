import { Router } from 'express'
import { config } from '../config.js'
import { db } from '../db.js'
import { HttpError, ah, v } from '../http.js'
import { geminiAvailable } from '../services/gemini.js'
import { analyseLead, planOpportunitySearch, rankCandidates, writeMessage } from '../services/intelligence.js'
import { logActivity, present } from '../services/leads.js'
import { normalisePhone } from '../services/phone.js'
import { searchPlaces } from '../services/places.js'
import { searchSamples } from '../services/sample.js'

const r = Router()

r.get('/status', (_req, res) => res.json({ gemini: geminiAvailable(), model: geminiAvailable() ? config.gemini.model : null }))

// POST /api/ai/analyze { ids }  (up to 10 per request)
r.post('/analyze', ah(async (req, res) => {
  const ids = v.uuids(req.body?.ids, 'ids', 10)
  const { rows } = await db.query('select * from leads where id = any($1)', [ids])
  const out = []
  for (const lead of rows) {
    const a = await analyseLead(lead)
    const { rows: upd } = await db.query(
      `update leads set priority_score = $2, ai_summary = $3, ai_signals = $4, ai_source = $5, ai_updated_at = now(),
              category = coalesce(category, $6), updated_at = now()
        where id = $1 returning *`,
      [lead.id, a.priority_score, a.summary, JSON.stringify({ signals: a.signals, missing_info: a.missing_info, website_opportunity: a.website_opportunity }), a.source, a.category],
    )
    await logActivity(lead.id, 'ai', `${a.source === 'gemini' ? 'Gemini' : 'Rules-based'} analysis: priority ${a.priority_score}/100, ${a.website_opportunity} website opportunity.`, { userId: req.user.id })
    out.push(present(upd[0]))
  }
  res.json({ results: out, engine: geminiAvailable() ? 'gemini' : 'rules' })
}))

// POST /api/ai/opportunity { request }
// Translates a natural-language request into supported Google Maps searches, applies the
// requested filters to real results only, and ranks them.
r.post('/opportunity', ah(async (req, res) => {
  const request = v.str(req.body?.request, 'Request', { required: true, min: 5, max: 400 })
  const plan = await planOpportunitySearch(request)
  const demo = !config.google.key
  const seen = new Map()
  for (const q of plan.searches) {
    const results = demo ? searchSamples(q) : (await searchPlaces({ textQuery: /ghana/i.test(q) ? q : `${q}, Ghana` })).results
    for (const x of results) if (!seen.has(x.google_place_id)) seen.set(x.google_place_id, x)
  }
  const all = [...seen.values()]
  const filtered = all.filter(
    (x) =>
      (!plan.require_phone || Boolean(x.phone)) &&
      (!plan.require_no_website || !x.website) &&
      (!plan.min_rating || (x.rating ?? 0) >= plan.min_rating),
  )
  const ranking = await rankCandidates(request, filtered.slice(0, 40))
  const known = filtered.length
    ? (await db.query('select id, google_place_id from leads where google_place_id = any($1)', [filtered.map((x) => x.google_place_id)])).rows
    : []
  const knownMap = new Map(known.map((k) => [k.google_place_id, k.id]))
  const results = ranking
    .map((rk) => {
      const x = filtered[rk.index]
      return { ...x, score: rk.score, reason: rk.reason, ranked_by: rk.source, whatsapp_eligible: Boolean(normalisePhone(x.phone)?.whatsapp), lead_id: knownMap.get(x.google_place_id) ?? null }
    })
    .sort((a, b) => b.score - a.score)
  await db.query('insert into search_history (source, query, result_count, demo, user_id) values ($1, $2, $3, $4, $5)', ['opportunity', request, results.length, demo, req.user.id])
  res.json({ plan, demo, found: all.length, results })
}))

// POST /api/ai/message { leadId, tone, templateId? }
r.post('/message', ah(async (req, res) => {
  if (!geminiAvailable()) throw new HttpError(503, 'Gemini is not configured. Use a template instead, or add GEMINI_API_KEY.')
  const id = v.uuid(req.body?.leadId, 'leadId')
  const tone = v.oneOf(req.body?.tone || 'friendly', 'tone', ['friendly', 'professional', 'brief']) ?? 'friendly'
  const { rows } = await db.query('select * from leads where id = $1', [id])
  if (!rows[0]) throw new HttpError(404, 'Lead not found.')
  let base = ''
  if (req.body?.templateId) {
    const t = await db.query('select body from outreach_templates where id = $1', [v.uuid(req.body.templateId, 'templateId')])
    base = t.rows[0]?.body ?? ''
  }
  res.json({ message: await writeMessage(rows[0], { tone, baseTemplate: base }) })
}))

export default r
