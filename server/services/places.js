// Google Places API (New): Text Search.
// https://developers.google.com/maps/documentation/places/web-service/text-search
import { config } from '../config.js'
import { useQuota } from '../db.js'
import { HttpError } from '../http.js'

const ENDPOINT = 'https://places.googleapis.com/v1/places:searchText'

// Only the fields we need. Phone, website and rating fields bill at the Enterprise SKU.
const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.nationalPhoneNumber',
  'places.internationalPhoneNumber',
  'places.websiteUri',
  'places.googleMapsUri',
  'places.rating',
  'places.userRatingCount',
  'places.primaryTypeDisplayName',
  'places.businessStatus',
  'nextPageToken',
].join(',')

/** Map a Places API result to our neutral result shape. */
function toResult(p) {
  return {
    google_place_id: p.id,
    name: p.displayName?.text ?? 'Unnamed place',
    category: p.primaryTypeDisplayName?.text ?? null,
    address: p.formattedAddress ?? null,
    phone: p.internationalPhoneNumber ?? p.nationalPhoneNumber ?? null,
    website: p.websiteUri ?? null,
    google_maps_url: p.googleMapsUri ?? null,
    rating: p.rating ?? null,
    rating_count: p.userRatingCount ?? null,
    business_status: p.businessStatus ?? null,
    source: 'google',
    is_sample: false,
  }
}

/**
 * Run a text search such as "restaurants in East Legon".
 * Returns { results, nextPageToken }.
 */
export async function searchPlaces({ textQuery, pageToken = null, pageSize = 20 }) {
  if (!config.google.key) throw new HttpError(503, 'Google Places API key is not configured.')
  await useQuota('google_places', config.google.dailyLimit)

  const body = { textQuery, regionCode: 'GH', languageCode: 'en', pageSize: Math.min(20, Math.max(1, pageSize)) }
  if (pageToken) body.pageToken = pageToken

  let res
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': config.google.key,
        'X-Goog-FieldMask': FIELD_MASK,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new HttpError(502, 'Could not reach Google Places. Please try again.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const msg = data?.error?.message || `Google Places returned an error (${res.status}).`
    throw new HttpError(res.status === 429 ? 429 : 502, `Google Places: ${msg}`)
  }
  return {
    results: (data.places ?? []).filter((p) => p.businessStatus !== 'CLOSED_PERMANENTLY').map(toResult),
    nextPageToken: data.nextPageToken ?? null,
  }
}

/** Build the text query from the structured search form. */
export function buildTextQuery({ keyword, category, name, area, city }) {
  const what = [name, category, keyword].filter(Boolean).join(' ').trim()
  const where = [area, city].filter(Boolean).join(', ').trim()
  if (!what && !where) return null
  const q = where ? `${what || 'businesses'} in ${where}` : what
  return /ghana/i.test(q) ? q : `${q}, Ghana`
}

/** Place Details (New) for one place: used to refresh cached Google content. */
export async function getPlace(placeId) {
  if (!config.google.key) throw new HttpError(503, 'Google Places API key is not configured.')
  await useQuota('google_places', config.google.dailyLimit)
  const mask = FIELD_MASK.split(',').filter((f) => f !== 'nextPageToken').map((f) => f.replace(/^places\./, '')).join(',')
  let res
  try {
    res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?regionCode=GH&languageCode=en`, {
      headers: { 'X-Goog-Api-Key': config.google.key, 'X-Goog-FieldMask': mask },
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new HttpError(502, 'Could not reach Google Places. Please try again.')
  }
  const data = await res.json().catch(() => ({}))
  if (res.status === 404) return null
  if (!res.ok) throw new HttpError(502, `Google Places: ${data?.error?.message || `error ${res.status}`}`)
  return toResult(data)
}
