import { Router } from 'express'
import { db } from '../db.js'
import { ah, v } from '../http.js'
import { logActivity, present } from '../services/leads.js'
import { checkWebsite } from '../services/website.js'

const r = Router()

/** Check one lead's website and store the result. */
export async function checkLead(lead, userId) {
  let result
  if (!lead.website) {
    // No URL to check. Keep "no website found" only as unverified, low-confidence evidence.
    result = {
      status: lead.website_status === 'has_website' ? 'unknown' : lead.website_status,
      confidence: 'low',
      http_status: null,
      note:
        lead.source === 'google'
          ? 'No website on the Google listing. This is not proof the business has none; search for it or ask them.'
          : 'No website address is recorded for this business.',
    }
  } else {
    result = await checkWebsite(lead.website)
  }
  const { rows } = await db.query(
    `update leads set website_status = $2, website_confidence = $3, website_http_status = $4, website_note = $5,
            website_checked_at = now(), website_verified = false, updated_at = now()
      where id = $1 returning *`,
    [lead.id, result.status, result.confidence, result.http_status, result.note],
  )
  await logActivity(lead.id, 'website_check', `Website check: ${result.status.replace(/_/g, ' ')} (${result.confidence} confidence). ${result.note}`, {
    meta: { http_status: result.http_status, url: lead.website },
    userId,
  })
  return present(rows[0])
}

// POST /api/website/check { ids: [...] }  (up to 10 per request; the UI batches larger sets)
r.post('/check', ah(async (req, res) => {
  const ids = v.uuids(req.body?.ids, 'ids', 10)
  const { rows } = await db.query('select * from leads where id = any($1)', [ids])
  const results = await Promise.all(rows.map((l) => checkLead(l, req.user.id)))
  res.json({ results })
}))

// POST /api/website/check-url { url }  quick check without a lead
r.post('/check-url', ah(async (req, res) => {
  const url = v.url(req.body?.url, 'Website')
  if (!url) return res.status(400).json({ error: 'Enter a website address.' })
  res.json({ result: await checkWebsite(url) })
}))

// Summary counts for the checker page.
r.get('/summary', ah(async (_req, res) => {
  const { rows } = await db.query(
    `select website_status, count(*)::int as n, count(*) filter (where website_verified)::int as verified,
            count(*) filter (where website_checked_at is null and website is not null)::int as unchecked
       from leads where not is_sample group by website_status`,
  )
  res.json({ summary: rows })
}))

export default r
