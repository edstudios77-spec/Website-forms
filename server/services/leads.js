import { db } from '../db.js'
import { HttpError } from '../http.js'
import { normalisePhone } from './phone.js'

export const CRM_STATUSES = [
  'new',
  'contacted',
  'awaiting_response',
  'replied',
  'interested',
  'meeting_scheduled',
  'proposal_sent',
  'client_acquired',
  'not_interested',
]
export const WEBSITE_STATUSES = ['has_website', 'no_website_found', 'needs_review', 'inaccessible', 'unknown']
export const SOURCES = ['google', 'jiji', 'manual', 'csv']

const clean = (s, max = 500) => {
  if (s === undefined || s === null) return null
  const t = String(s).replace(/\s+/g, ' ').trim()
  return t ? t.slice(0, max) : null
}

/** Split a formatted address into area and city (best effort, Ghana-oriented). */
export function splitAddress(address) {
  if (!address) return { area: null, city: null }
  const parts = address
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p && !/^ghana$/i.test(p) && !/^[A-Z]{2}-\d{3,4}-\d{3,5}$/i.test(p)) // drop country and GhanaPost codes
  if (!parts.length) return { area: null, city: null }
  const city = parts[parts.length - 1].replace(/\b[A-Z]{2}-\d{3,4}-\d{3,5}\b/i, '').trim() || null
  const area = parts.length > 1 ? parts[parts.length - 2] : null
  return { area, city }
}

/** Initial website status from what the source reported. Never treated as verified. */
function initialWebsite(website, source) {
  if (website) return { website_status: 'has_website', website_confidence: 'medium', website_note: 'Website listed by the source; not yet checked.' }
  if (source === 'google')
    return { website_status: 'no_website_found', website_confidence: 'low', website_note: 'No website on the Google listing. Not proof the business has none.' }
  return { website_status: 'unknown', website_confidence: 'low', website_note: null }
}

/** Normalise an incoming lead candidate from any source. */
export function toCandidate(input) {
  const phone = clean(input.phone, 60)
  const norm = normalisePhone(phone)
  let website = clean(input.website, 2000)
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`
  const source = input.source
  if (!SOURCES.includes(source)) throw new HttpError(400, 'Invalid source.')
  const name = clean(input.name, 300)
  if (!name) throw new HttpError(400, 'Business name is required.')
  const addr = clean(input.address, 500)
  const split = splitAddress(addr)
  const email = clean(input.email, 254)
  return {
    name,
    category: clean(input.category, 120),
    phone,
    phone_e164: norm?.e164 ?? null,
    whatsapp_eligible: norm?.whatsapp ?? false,
    email: email && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email.toLowerCase() : null,
    address: addr,
    city: clean(input.city, 120) ?? split.city,
    area: clean(input.area, 120) ?? split.area,
    website,
    ...initialWebsite(website, source),
    source,
    google_place_id: clean(input.google_place_id, 300),
    google_maps_url: clean(input.google_maps_url, 2000),
    google_fetched_at: source === 'google' ? new Date() : null,
    rating: input.rating !== undefined && input.rating !== null && input.rating !== '' ? Math.max(0, Math.min(5, Number(input.rating))) || null : null,
    rating_count: Number.isFinite(Number(input.rating_count)) ? Number(input.rating_count) : null,
    jiji_url: clean(input.jiji_url, 2000),
    jiji_listing_title: clean(input.jiji_listing_title, 300),
    source_note: clean(input.source_note, 1000),
    is_sample: Boolean(input.is_sample),
    notes: clean(input.notes, 5000),
  }
}

const INSERT_COLS = [
  'name', 'category', 'phone', 'phone_e164', 'whatsapp_eligible', 'email', 'address', 'city', 'area', 'website',
  'website_status', 'website_confidence', 'website_note', 'source', 'google_place_id', 'google_maps_url',
  'google_fetched_at', 'rating', 'rating_count', 'jiji_url', 'jiji_listing_title', 'source_note', 'is_sample', 'notes',
]

/** Find an existing lead that is the same business. Returns { lead, matchedBy } or null. */
export async function findDuplicate(c, cand) {
  const checks = [
    ['Google place', cand.google_place_id && ['google_place_id = $1', [cand.google_place_id]]],
    ['Jiji listing', cand.jiji_url && ['jiji_url = $1', [cand.jiji_url]]],
    ['phone number', cand.phone_e164 && ['phone_e164 = $1', [cand.phone_e164]]],
    [
      'name and city',
      cand.city && ["lower(name) = lower($1) and lower(coalesce(city, '')) = lower($2)", [cand.name, cand.city]],
    ],
  ]
  for (const [label, check] of checks) {
    if (!check) continue
    const { rows } = await c.query(`select * from leads where ${check[0]} order by discovered_at limit 1`, check[1])
    if (rows[0]) return { lead: rows[0], matchedBy: label }
  }
  return null
}

/**
 * Insert a lead, or merge into an existing duplicate (filling in missing fields).
 * Returns { lead, duplicate, matchedBy }.
 */
export async function upsertLead(input, { saved = false, userId = null } = {}) {
  const cand = toCandidate(input)
  return db.tx(async (c) => {
    await c.query('select pg_advisory_xact_lock(hashtext($1))', [cand.google_place_id || cand.jiji_url || cand.phone_e164 || cand.name.toLowerCase()])
    const dup = await findDuplicate(c, cand)
    if (dup) {
      const fill = []
      const params = [dup.lead.id]
      for (const col of ['category', 'phone', 'phone_e164', 'email', 'address', 'city', 'area', 'google_place_id', 'google_maps_url', 'jiji_url', 'jiji_listing_title', 'rating', 'rating_count']) {
        if (cand[col] !== null && cand[col] !== undefined && (dup.lead[col] === null || dup.lead[col] === undefined)) {
          params.push(cand[col])
          fill.push(`${col} = $${params.length}`)
        }
      }
      if (cand.phone_e164 && !dup.lead.phone_e164) {
        params.push(cand.whatsapp_eligible)
        fill.push(`whatsapp_eligible = $${params.length}`)
      }
      if (cand.website && !dup.lead.website) {
        for (const col of ['website', 'website_status', 'website_confidence', 'website_note']) {
          params.push(cand[col])
          fill.push(`${col} = $${params.length}`)
        }
      }
      if (cand.source === 'google') fill.push('google_fetched_at = now()')
      if (saved && !dup.lead.saved) fill.push('saved = true')
      if (fill.length) {
        fill.push('updated_at = now()')
        await c.query(`update leads set ${fill.join(', ')} where id = $1`, params)
        await c.query('insert into lead_activity (lead_id, type, body, user_id) values ($1, $2, $3, $4)', [
          dup.lead.id,
          'merge',
          `Matched an existing lead by ${dup.matchedBy}; filled in missing details from ${cand.source}.`,
          userId,
        ])
      }
      const { rows } = await c.query('select * from leads where id = $1', [dup.lead.id])
      return { lead: rows[0], duplicate: true, matchedBy: dup.matchedBy }
    }

    const values = INSERT_COLS.map((k) => cand[k] ?? null)
    const { rows } = await c.query(
      `insert into leads (${INSERT_COLS.join(', ')}, saved)
       values (${INSERT_COLS.map((_, i) => `$${i + 1}`).join(', ')}, $${INSERT_COLS.length + 1})
       returning *`,
      [...values, saved],
    )
    await c.query('insert into lead_activity (lead_id, type, body, user_id) values ($1, $2, $3, $4)', [
      rows[0].id,
      'created',
      `Added from ${{ google: 'Google Maps', jiji: 'Jiji', manual: 'manual entry', csv: 'CSV import' }[cand.source]}${cand.is_sample ? ' (sample data)' : ''}.`,
      userId,
    ])
    return { lead: rows[0], duplicate: false, matchedBy: null }
  })
}

export async function logActivity(leadId, type, body, { meta = null, userId = null } = {}) {
  await db.query('insert into lead_activity (lead_id, type, body, meta, user_id) values ($1, $2, $3, $4, $5)', [
    leadId,
    type,
    body,
    meta ? JSON.stringify(meta) : null,
    userId,
  ])
}

/** Build a WHERE clause from list filters shared by the leads list, CSV export and analytics. */
export function leadFilters(q) {
  const where = []
  const params = []
  const p = (val) => {
    params.push(val)
    return `$${params.length}`
  }
  const text = String(q.q ?? '').trim().slice(0, 100)
  if (text) {
    const like = p(`%${text.replace(/[\\%_]/g, (m) => `\\${m}`)}%`)
    where.push(`(name ilike ${like} or category ilike ${like} or city ilike ${like} or area ilike ${like} or address ilike ${like} or phone ilike ${like} or notes ilike ${like})`)
  }
  if (q.source && SOURCES.includes(q.source)) where.push(`source = ${p(q.source)}`)
  if (q.status && CRM_STATUSES.includes(q.status)) where.push(`crm_status = ${p(q.status)}`)
  if (q.website_status && WEBSITE_STATUSES.includes(q.website_status)) where.push(`website_status = ${p(q.website_status)}`)
  if (q.category) where.push(`category ilike ${p(`%${String(q.category).slice(0, 100)}%`)}`)
  if (q.city) where.push(`(city ilike ${p(`%${String(q.city).slice(0, 100)}%`)} or area ilike $${params.length} or address ilike $${params.length})`)
  if (q.saved === '1' || q.saved === 'true') where.push('saved')
  if (q.whatsapp === '1') where.push('whatsapp_eligible')
  if (q.sample === 'only') where.push('is_sample')
  else if (q.sample !== 'include') where.push('not is_sample')
  return { where: where.length ? `where ${where.join(' and ')}` : '', params }
}

export const SORTS = {
  newest: 'discovered_at desc',
  oldest: 'discovered_at asc',
  name: 'lower(name) asc',
  priority: 'priority_score desc nulls last, discovered_at desc',
  rating: 'rating desc nulls last',
  updated: 'updated_at desc',
}

/** Shape a DB row for the client (adds derived fields). */
export function present(lead) {
  if (!lead) return lead
  return {
    ...lead,
    rating: lead.rating === null ? null : Number(lead.rating),
    whatsapp_url: lead.whatsapp_eligible && lead.phone_e164 && !lead.is_sample ? `https://wa.me/${lead.phone_e164}` : null,
  }
}
