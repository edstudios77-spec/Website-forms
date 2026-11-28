import { Router } from 'express'
import { config } from '../config.js'
import { db } from '../db.js'
import { HttpError, ah, v } from '../http.js'
import { present, upsertLead } from '../services/leads.js'
import { normalisePhone } from '../services/phone.js'
import { buildTextQuery, searchPlaces } from '../services/places.js'
import { searchSamples } from '../services/sample.js'

const r = Router()

/** Mark which results are already in the database so the UI can show "In leads". */
async function annotate(results) {
  const ids = results.map((x) => x.google_place_id).filter(Boolean)
  const known = ids.length
    ? (await db.query('select id, google_place_id, saved from leads where google_place_id = any($1)', [ids])).rows
    : []
  const map = new Map(known.map((k) => [k.google_place_id, k]))
  return results.map((x) => {
    const n = normalisePhone(x.phone)
    const k = map.get(x.google_place_id)
    return { ...x, whatsapp_eligible: Boolean(n?.whatsapp), lead_id: k?.id ?? null, saved: k?.saved ?? false }
  })
}

// POST /api/discovery/google/search { keyword, category, name, area, city, textQuery?, pageToken? }
r.post('/google/search', ah(async (req, res) => {
  const b = req.body ?? {}
  const textQuery =
    v.str(b.textQuery, 'Search', { max: 200 }) ||
    buildTextQuery({
      keyword: v.str(b.keyword, 'Keywords', { max: 100 }),
      category: v.str(b.category, 'Category', { max: 100 }),
      name: v.str(b.name, 'Business name', { max: 100 }),
      area: v.str(b.area, 'Neighbourhood', { max: 100 }),
      city: v.str(b.city, 'City', { max: 100 }),
    })
  if (!textQuery) throw new HttpError(400, 'Enter a category, business name, keyword or location to search.')
  const pageToken = v.str(b.pageToken, 'pageToken', { max: 2000 })

  let out
  if (config.google.key) {
    out = await searchPlaces({ textQuery, pageToken })
    out.demo = false
  } else {
    out = { results: searchSamples(textQuery), nextPageToken: null, demo: true }
  }
  if (!pageToken)
    await db.query('insert into search_history (source, query, result_count, demo, user_id) values ($1, $2, $3, $4, $5)', [
      'google',
      textQuery,
      out.results.length,
      out.demo,
      req.user.id,
    ])
  res.json({ query: textQuery, demo: out.demo, nextPageToken: out.nextPageToken, results: await annotate(out.results) })
}))

// POST /api/discovery/google/save { results: [...], saved: boolean }
// Stores the user-selected results as leads. Google content is refreshed or purged after 30 days.
r.post('/google/save', ah(async (req, res) => {
  const list = req.body?.results
  if (!Array.isArray(list) || !list.length) throw new HttpError(400, 'Select at least one business.')
  if (list.length > 60) throw new HttpError(400, 'Save at most 60 businesses at once.')
  const saved = v.bool(req.body?.saved)
  const out = []
  for (const item of list) {
    const id = v.str(item.google_place_id, 'Place ID', { required: true, max: 300 })
    const isSample = id.startsWith('sample-')
    if (isSample && config.google.key) throw new HttpError(400, 'Sample results cannot be saved while live Google search is enabled.')
    const result = await upsertLead(
      {
        name: item.name,
        category: item.category,
        phone: item.phone,
        address: item.address,
        website: item.website,
        google_place_id: id,
        google_maps_url: item.google_maps_url,
        rating: item.rating,
        rating_count: item.rating_count,
        source: 'google',
        is_sample: isSample,
      },
      { saved, userId: req.user.id },
    )
    out.push({ id: result.lead.id, duplicate: result.duplicate, matchedBy: result.matchedBy, lead: present(result.lead) })
  }
  res.json({ saved: out.length, duplicates: out.filter((x) => x.duplicate).length, items: out })
}))

r.get('/history', ah(async (_req, res) => {
  const { rows } = await db.query('select source, query, result_count, demo, created_at from search_history order by created_at desc limit 15')
  res.json({ history: rows })
}))

export default r
