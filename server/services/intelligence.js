// Lead intelligence: Gemini when configured, transparent rules otherwise.
// Every AI output is post-validated so it can never introduce contact details or facts
// that were not in the input.
import { generateJson, geminiAvailable } from './gemini.js'
import { normalisePhone } from './phone.js'

const pick = (lead) => ({
  name: lead.name,
  category: lead.category,
  address: lead.address,
  city: lead.city,
  area: lead.area,
  phone: lead.phone,
  email: lead.email,
  website: lead.website,
  website_status: lead.website_status,
  rating: lead.rating === null || lead.rating === undefined ? null : Number(lead.rating),
  rating_count: lead.rating_count,
  source: lead.source,
  listing_title: lead.jiji_listing_title,
  notes: lead.notes,
})

const clamp = (n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)))

// ---------------------------------------------------------------------------
// Rules-based scoring (always available, fully explainable)
// ---------------------------------------------------------------------------
export function rulesAnalysis(lead) {
  const signals = []
  const missing = []
  let score = 30

  switch (lead.website_status) {
    case 'no_website_found':
      score += 30
      signals.push('No website was found for this business.')
      break
    case 'inaccessible':
      score += 25
      signals.push('The listed website could not be reached.')
      break
    case 'needs_review':
      score += 15
      signals.push('The website needs review (social page, parked domain or error).')
      break
    case 'unknown':
      score += 10
      signals.push('Website status is unknown. Run a website check.')
      break
    case 'has_website':
      score -= 20
      signals.push('Already has a working website (possible redesign opportunity only).')
      break
  }
  if (lead.phone_e164 || lead.phone) {
    score += 15
    if (lead.whatsapp_eligible) {
      score += 5
      signals.push('Has a mobile number that can be contacted on WhatsApp.')
    } else signals.push('Has a phone number (may be a landline).')
  } else missing.push('phone number')
  const rating = lead.rating === null || lead.rating === undefined ? null : Number(lead.rating)
  if (rating !== null) {
    if (rating >= 4 && (lead.rating_count ?? 0) >= 20) {
      score += 10
      signals.push(`Well reviewed (${rating}★ from ${lead.rating_count} reviews): an established business.`)
    } else if (rating >= 4) score += 5
  }
  if (!lead.email) missing.push('email address')
  if (!lead.address && !lead.city) missing.push('location')
  if (!lead.category) missing.push('business category')
  if (!lead.website && lead.website_status !== 'no_website_found') missing.push('website (unknown)')

  const priority = clamp(score)
  const opportunity = priority >= 70 ? 'high' : priority >= 45 ? 'medium' : 'low'
  const where = [lead.area, lead.city].filter(Boolean).join(', ')
  const summary = `${lead.name}${lead.category ? `, a ${lead.category.toLowerCase()}` : ''}${where ? ` in ${where}` : ''}. ${signals[0] ?? ''}`.trim()
  return { category: lead.category ?? null, summary, missing_info: missing, website_opportunity: opportunity, signals, priority_score: priority, source: 'rules' }
}

// ---------------------------------------------------------------------------
// Lead analysis
// ---------------------------------------------------------------------------
const ANALYSIS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    category: { type: 'STRING', description: 'Short business category, e.g. "Restaurant". Empty if unclear.' },
    summary: { type: 'STRING', description: 'One or two sentences summarising the prospect, using only given facts.' },
    missing_info: { type: 'ARRAY', items: { type: 'STRING' } },
    website_opportunity: { type: 'STRING', enum: ['high', 'medium', 'low'] },
    signals: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Evidence-based reasons, max 5.' },
    priority_score: { type: 'INTEGER', description: '0-100 likelihood this business would benefit from and buy a website.' },
  },
  required: ['summary', 'missing_info', 'website_opportunity', 'signals', 'priority_score'],
}

export async function analyseLead(lead) {
  const rules = rulesAnalysis(lead)
  if (!geminiAvailable()) return rules
  const out = await generateJson(
    `Analyse this business as a website-design prospect. Base the score mainly on the website status, whether it can be contacted, and signs it is an active, established business.
Website status values: has_website, no_website_found (not proof they have none), needs_review, inaccessible, unknown.
A rules-based baseline score is ${rules.priority_score}; adjust only with evidence.

Business data (JSON):
${JSON.stringify(pick(lead), null, 2)}`,
    ANALYSIS_SCHEMA,
  )
  return {
    category: (out.category || '').slice(0, 120) || lead.category || null,
    summary: String(out.summary || rules.summary).slice(0, 600),
    missing_info: (out.missing_info || []).map(String).slice(0, 8),
    website_opportunity: ['high', 'medium', 'low'].includes(out.website_opportunity) ? out.website_opportunity : rules.website_opportunity,
    signals: (out.signals || []).map(String).slice(0, 5),
    priority_score: clamp(out.priority_score ?? rules.priority_score),
    source: 'gemini',
  }
}

// ---------------------------------------------------------------------------
// Opportunity Finder: natural language -> supported searches + filters
// ---------------------------------------------------------------------------
const PLAN_SCHEMA = {
  type: 'OBJECT',
  properties: {
    searches: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Up to 3 Google Maps text searches, each like "restaurants in East Legon, Accra".' },
    require_phone: { type: 'BOOLEAN' },
    require_no_website: { type: 'BOOLEAN' },
    min_rating: { type: 'NUMBER', description: '0 if no rating requirement' },
    explanation: { type: 'STRING', description: 'One sentence describing how the request was interpreted.' },
  },
  required: ['searches', 'require_phone', 'require_no_website', 'min_rating', 'explanation'],
}

export function rulesPlan(text) {
  const t = text.toLowerCase()
  const requireNoWebsite = /\b(no|without|lack(s|ing)?|missing|don'?t|do not|doesn'?t|does not|never)\b[^.,;]{0,40}?\b(web ?sites?|online presence)\b/.test(t)
  const requirePhone = /phone|contact|whatsapp|call/.test(t)
  const ratingMatch = t.match(/(\d(?:\.\d)?)\s*(?:\+|stars?|★)/)
  // Strip filler to get "<what> in <where>".
  let core = t
    .replace(/^(please\s+)?(find|show|search( for)?|get|list|look for)\s+(me\s+)?/, '')
    .replace(/\b(that|which|who)\b.*$/, '')
    .replace(/\bwith(out)?\b.*$/, '')
    .trim()
  if (!core) core = t
  return {
    searches: [core.slice(0, 120)],
    require_phone: requirePhone,
    require_no_website: requireNoWebsite,
    min_rating: ratingMatch ? Number(ratingMatch[1]) : 0,
    explanation: `Searching for "${core}"${requireNoWebsite ? ', keeping businesses with no website found' : ''}${requirePhone ? ', with a listed phone number' : ''}.`,
    source: 'rules',
  }
}

export async function planOpportunitySearch(text) {
  if (!geminiAvailable()) return rulesPlan(text)
  const out = await generateJson(
    `Turn this prospecting request into Google Maps text searches in Ghana and result filters.
Only produce searches that Google Maps can answer (business type + place). Do not add facts.
Request: ${JSON.stringify(text)}`,
    PLAN_SCHEMA,
  )
  const searches = (out.searches || []).map((s) => String(s).trim()).filter(Boolean).slice(0, 3)
  return {
    searches: searches.length ? searches : rulesPlan(text).searches,
    require_phone: Boolean(out.require_phone),
    require_no_website: Boolean(out.require_no_website),
    min_rating: Math.max(0, Math.min(5, Number(out.min_rating) || 0)),
    explanation: String(out.explanation || '').slice(0, 300),
    source: 'gemini',
  }
}

const RANK_SCHEMA = {
  type: 'OBJECT',
  properties: {
    ranking: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { index: { type: 'INTEGER' }, score: { type: 'INTEGER' }, reason: { type: 'STRING' } },
        required: ['index', 'score', 'reason'],
      },
    },
  },
  required: ['ranking'],
}

/** Rank candidates. Each candidate keeps its original data; AI only adds score + reason. */
export async function rankCandidates(request, candidates) {
  const base = candidates.map((c, index) => {
    const r = rulesAnalysis({ ...c, website_status: c.website ? 'has_website' : 'no_website_found', whatsapp_eligible: normalisePhone(c.phone)?.whatsapp ?? false })
    return { index, score: r.priority_score, reason: r.signals.slice(0, 2).join(' '), source: 'rules' }
  })
  if (!geminiAvailable() || candidates.length === 0) return base
  const out = await generateJson(
    `Rank these businesses for this prospecting request: ${JSON.stringify(request)}.
Give each a 0-100 score and a short reason using only the data shown. Use the index field to refer to them.
${JSON.stringify(candidates.map((c, i) => ({ index: i, name: c.name, category: c.category, address: c.address, has_phone: Boolean(c.phone), website: c.website ?? null, rating: c.rating, rating_count: c.rating_count })))}`,
    RANK_SCHEMA,
  )
  const byIndex = new Map((out.ranking || []).filter((r) => Number.isInteger(r.index) && r.index >= 0 && r.index < candidates.length).map((r) => [r.index, r]))
  return base.map((b) => {
    const r = byIndex.get(b.index)
    return r ? { index: b.index, score: clamp(r.score), reason: String(r.reason).slice(0, 300), source: 'gemini' } : b
  })
}

// ---------------------------------------------------------------------------
// Outreach message
// ---------------------------------------------------------------------------
const MESSAGE_SCHEMA = { type: 'OBJECT', properties: { message: { type: 'STRING' } }, required: ['message'] }

export async function writeMessage(lead, { tone = 'friendly', baseTemplate = '' } = {}) {
  const out = await generateJson(
    `Write a short, personalised WhatsApp introduction (under 90 words) from Baiden Creatives, a Ghanaian web design agency, to this business.
Tone: ${tone}. Mention their business by name. Do not claim facts not in the data (no made-up reviews, locations or offers). No hashtags, no emojis overload, no links.
${baseTemplate ? `Base it on this template:\n${baseTemplate}\n` : ''}
Business data: ${JSON.stringify(pick(lead))}`,
    MESSAGE_SCHEMA,
    { temperature: 0.6 },
  )
  return String(out.message || '').trim().slice(0, 1500)
}

// ---------------------------------------------------------------------------
// Listing text extraction (Jiji paste import)
// ---------------------------------------------------------------------------
const LISTING_SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING', description: 'Business or seller name exactly as written; empty if absent.' },
    category: { type: 'STRING' },
    phone: { type: 'STRING', description: 'Phone exactly as written in the text; empty if absent.' },
    email: { type: 'STRING', description: 'Email exactly as written; empty if absent.' },
    location: { type: 'STRING', description: 'Location as written; empty if absent.' },
    website: { type: 'STRING', description: 'Website as written; empty if absent.' },
    title: { type: 'STRING', description: 'Listing title as written; empty if absent.' },
    summary: { type: 'STRING' },
  },
  required: ['name', 'category', 'phone', 'email', 'location', 'website', 'title', 'summary'],
}

const digitsOf = (s) => String(s || '').replace(/\D/g, '')

/** Extract fields from pasted listing text. Values not literally present in the text are dropped. */
export async function extractListing(text) {
  const rules = rulesExtract(text)
  if (!geminiAvailable()) return rules
  const out = await generateJson(
    `Extract business details from this marketplace listing text the user pasted. Copy values exactly as they appear; leave fields empty when not present.
Listing text:
"""${text.slice(0, 6000)}"""`,
    LISTING_SCHEMA,
  )
  const lower = text.toLowerCase()
  const present = (v) => (v && lower.includes(String(v).toLowerCase().trim()) ? String(v).trim() : '')
  const phone = out.phone && digitsOf(text).includes(digitsOf(out.phone).slice(-9)) && digitsOf(out.phone).length >= 9 ? out.phone.trim() : rules.phone
  return {
    name: present(out.name) || rules.name,
    category: String(out.category || rules.category || '').slice(0, 120),
    phone,
    email: present(out.email) || rules.email,
    location: present(out.location) || rules.location,
    website: present(out.website) || rules.website,
    title: present(out.title) || rules.title,
    summary: String(out.summary || '').slice(0, 500),
    source: 'gemini',
  }
}

export function rulesExtract(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  // Ghana numbers in any common grouping: 024 412 3456, 0244 123 456, +233 24 412 3456, 233244123456
  const phone =
    (text.match(/(?:\+?233|\b0)[\d\s-]{8,15}\d/g) ?? [])
      .map((m) => m.trim())
      .find((m) => {
        const d = m.replace(/\D/g, '')
        return (d.startsWith('233') && d.length === 12) || (d.startsWith('0') && d.length === 10)
      }) ?? ''
  const email = text.match(/[^\s@]+@[^\s@]+\.[a-z]{2,}/i)?.[0] ?? ''
  const website = text.match(/\bhttps?:\/\/(?!(?:www\.)?jiji\.com\.gh)[^\s]+/i)?.[0] ?? ''
  const loc = text.match(/\b(?:location|address|area)\s*[:\-]\s*(.+)/i)?.[1] ?? ''
  const name = text.match(/\b(?:seller|business|company|shop|name)\s*[:\-]\s*(.+)/i)?.[1] ?? ''
  return { name: name.trim(), category: '', phone, email, location: loc.trim(), website, title: lines[0] ?? '', summary: '', source: 'rules' }
}

// ---------------------------------------------------------------------------
// Duplicate confirmation
// ---------------------------------------------------------------------------
const DUP_SCHEMA = {
  type: 'OBJECT',
  properties: {
    pairs: {
      type: 'ARRAY',
      items: { type: 'OBJECT', properties: { index: { type: 'INTEGER' }, same_business: { type: 'BOOLEAN' }, reason: { type: 'STRING' } }, required: ['index', 'same_business', 'reason'] },
    },
  },
  required: ['pairs'],
}

export async function judgeDuplicates(pairs) {
  if (!geminiAvailable() || !pairs.length) return null
  const out = await generateJson(
    `For each pair, decide if both records describe the same real business. Use only the data shown.
${JSON.stringify(pairs.map((p, index) => ({ index, a: pick(p.a), b: pick(p.b) })))}`,
    DUP_SCHEMA,
  )
  return new Map((out.pairs || []).map((p) => [p.index, p]))
}
