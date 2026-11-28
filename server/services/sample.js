// Clearly labelled SAMPLE data used only in demo mode (no Google API key configured).
// These are fictional businesses. They are stored with is_sample = true, excluded from
// analytics by default, and WhatsApp links are disabled for them.

const S = (name, category, area, city, phone, website, rating, rating_count) => ({
  google_place_id: `sample-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  name: `${name} (Sample)`,
  category,
  address: `${area}, ${city}, Ghana`,
  phone,
  website,
  google_maps_url: null,
  rating,
  rating_count,
  source: 'google',
  is_sample: true,
})

export const SAMPLE_PLACES = [
  S('Golden Ladle Kitchen', 'Restaurant', 'East Legon', 'Accra', '+233 20 000 0101', null, 4.4, 212),
  S('Palm Court Grill', 'Restaurant', 'East Legon', 'Accra', '+233 24 000 0102', 'https://example.com', 4.1, 98),
  S('Spice Route Eatery', 'Restaurant', 'Osu', 'Accra', '+233 55 000 0103', null, 3.9, 41),
  S('Coastline Seafood House', 'Restaurant', 'Labadi', 'Accra', null, null, 4.6, 380),
  S('Harbour View Hotel', 'Hotel', 'Airport Residential', 'Accra', '+233 30 000 0104', 'https://example.org', 4.3, 520),
  S('Savannah Rest Lodge', 'Hotel', 'Adenta', 'Accra', '+233 26 000 0105', null, 3.8, 27),
  S('Crown & Curls Salon', 'Hair salon', 'Madina', 'Accra', '+233 54 000 0106', null, 4.7, 66),
  S('Silk Edge Beauty Studio', 'Beauty salon', 'Madina', 'Accra', '+233 27 000 0107', null, 4.2, 19),
  S('Bedrock Builders', 'Construction company', 'Community 1', 'Tema', '+233 24 000 0108', null, 4.0, 12),
  S('Ironline Construction', 'Construction company', 'Community 25', 'Tema', '+233 50 000 0109', 'https://example.net', 4.5, 33),
  S('Wellspring Pharmacy', 'Pharmacy', 'Adum', 'Kumasi', '+233 20 000 0110', null, 4.1, 58),
  S('CarePoint Chemists', 'Pharmacy', 'Asokwa', 'Kumasi', '+233 32 000 0111', null, 3.6, 22),
  S('Bright Path Academy', 'School', 'Dansoman', 'Accra', '+233 24 000 0112', null, 4.4, 75),
  S('Northstar Montessori', 'School', 'Tamale Central', 'Tamale', '+233 57 000 0113', 'https://example.com/school', 4.8, 14),
]

const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !['and', 'the', 'in', 'near', 'ghana'].includes(w))

/** Keyword search over the sample set so filters and searches behave realistically in demo mode. */
export function searchSamples(textQuery) {
  const q = words(textQuery)
  if (!q.length) return SAMPLE_PLACES
  const scored = SAMPLE_PLACES.map((p) => {
    const hay = `${p.name} ${p.category} ${p.address}`.toLowerCase()
    const hits = q.filter((w) => hay.includes(w) || hay.includes(w.replace(/s$/, ''))).length
    return { p, hits }
  })
  const best = Math.max(...scored.map((s) => s.hits))
  return best === 0 ? [] : scored.filter((s) => s.hits === best).map((s) => s.p)
}
