// Jiji Ghana imports. There is no public Jiji API, so nothing here fetches or scrapes
// jiji.com.gh. The user supplies the listing link and the details they are permitted to use
// (typed, pasted, or exported from an authorised feed as CSV).
import { Router } from 'express'
import { HttpError, ah, v } from '../http.js'
import { csvObjects } from '../services/csv.js'
import { extractListing } from '../services/intelligence.js'
import { present, upsertLead } from '../services/leads.js'

const r = Router()

function jijiUrl(value, required = true) {
  const s = v.str(value, 'Jiji listing URL', { required, max: 2000 })
  if (!s) return null
  let u
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`)
  } catch {
    throw new HttpError(400, 'Enter a valid Jiji listing URL.')
  }
  if (!/(^|\.)jiji\.com\.gh$/i.test(u.hostname)) throw new HttpError(400, 'The listing URL must be on jiji.com.gh.')
  u.hash = ''
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid)/i.test(k)) u.searchParams.delete(k)
  return u.toString()
}

/** Guess a readable title from the listing URL slug (no network access). */
function titleFromUrl(url) {
  try {
    const slug = new URL(url).pathname.split('/').filter(Boolean).pop() ?? ''
    const words = slug.replace(/\.html?$/, '').replace(/-[A-Za-z0-9]{6,}$/, '').split('-').filter((w) => w && !/^\d+$/.test(w))
    const t = words.join(' ')
    return t ? t[0].toUpperCase() + t.slice(1) : null
  } catch {
    return null
  }
}

r.post('/preview-url', ah(async (req, res) => {
  const url = jijiUrl(req.body?.url)
  const parts = new URL(url).pathname.split('/').filter(Boolean)
  res.json({ url, title_hint: titleFromUrl(url), location_hint: parts.length > 1 ? parts[0].replace(/-/g, ' ') : null })
}))

// Extract details from text the user pasted from a listing they are viewing.
r.post('/extract', ah(async (req, res) => {
  const text = v.str(req.body?.text, 'Listing text', { required: true, min: 10, max: 8000 })
  res.json({ extracted: await extractListing(text) })
}))

// Import one listing as a lead.
r.post('/import', ah(async (req, res) => {
  const b = req.body ?? {}
  const url = jijiUrl(b.jiji_url)
  const result = await upsertLead(
    {
      name: v.str(b.name, 'Business name', { required: true, max: 300 }),
      category: v.str(b.category, 'Category', { max: 120 }),
      phone: v.str(b.phone, 'Phone', { max: 60 }),
      email: v.str(b.email, 'Email', { max: 254 }),
      address: v.str(b.location, 'Location', { max: 500 }),
      city: v.str(b.city, 'City', { max: 120 }),
      website: v.str(b.website, 'Website', { max: 2000 }),
      jiji_url: url,
      jiji_listing_title: v.str(b.title, 'Listing title', { max: 300 }) || titleFromUrl(url),
      notes: v.str(b.notes, 'Notes', { max: 5000 }),
      source_note: 'Imported by the user from a Jiji Ghana listing.',
      source: 'jiji',
    },
    { saved: v.bool(b.saved), userId: req.user.id },
  )
  res.json({ duplicate: result.duplicate, matchedBy: result.matchedBy, lead: present(result.lead) })
}))

// Bulk import from CSV (e.g. an authorised export). Columns: name, category, phone, email,
// address, city, area, website, jiji_url, notes.
r.post('/import-csv', ah(async (req, res) => {
  const text = v.str(req.body?.csv, 'CSV', { required: true, max: 2_000_000 })
  const rows = csvObjects(text)
  if (!rows.length) throw new HttpError(400, 'The CSV file has no rows.')
  if (rows.length > 500) throw new HttpError(400, 'Import at most 500 rows at a time.')
  const results = { created: 0, merged: 0, failed: [] }
  for (const [i, row] of rows.entries()) {
    try {
      const url = row.jiji_url || row.url || row.listing_url ? jijiUrl(row.jiji_url || row.url || row.listing_url) : null
      const r2 = await upsertLead(
        {
          name: row.name || row.business_name || row.title,
          category: row.category,
          phone: row.phone || row.phone_number,
          email: row.email,
          address: row.address || row.location,
          city: row.city,
          area: row.area || row.neighbourhood,
          website: row.website,
          jiji_url: url,
          jiji_listing_title: row.title || null,
          notes: row.notes,
          source: url ? 'jiji' : 'csv',
          source_note: url ? 'Imported from a Jiji listing via CSV.' : 'Imported via CSV.',
        },
        { userId: req.user.id },
      )
      r2.duplicate ? results.merged++ : results.created++
    } catch (e) {
      results.failed.push({ row: i + 2, error: e.message })
    }
  }
  res.json(results)
}))

export default r
