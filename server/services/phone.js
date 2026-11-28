// Ghanaian phone number handling for WhatsApp click-to-chat links.

// Mobile network prefixes (after the leading 0 / country code 233).
const GH_MOBILE_PREFIXES = new Set(['20', '23', '24', '25', '26', '27', '28', '29', '50', '53', '54', '55', '56', '57', '59'])

/**
 * Normalise a phone number to international digits (no "+").
 * Ghana: 0241234567, 241234567, +233 24 123 4567, 00233241234567 -> 233241234567.
 * Other countries are accepted when written with a + or 00 prefix.
 * Returns { e164, whatsapp, kind } or null when the number cannot be understood.
 */
export function normalisePhone(raw) {
  if (!raw) return null
  const text = String(raw).trim()
  let digits = text.replace(/[^\d+]/g, '')
  const international = digits.startsWith('+') || digits.startsWith('00')
  digits = digits.replace(/^\+/, '').replace(/^00/, '').replace(/\D/g, '')
  if (!digits) return null

  let e164
  if (digits.startsWith('233')) {
    e164 = digits.length === 12 ? digits : null
  } else if (!international && digits.length === 10 && digits.startsWith('0')) {
    e164 = `233${digits.slice(1)}`
  } else if (!international && digits.length === 9) {
    e164 = `233${digits}`
  } else if (international && digits.length >= 8 && digits.length <= 15) {
    e164 = digits
  } else {
    e164 = null
  }
  if (!e164) return null

  if (e164.startsWith('233')) {
    const prefix = e164.slice(3, 5)
    const mobile = GH_MOBILE_PREFIXES.has(prefix)
    return { e164, whatsapp: mobile, kind: mobile ? 'mobile' : 'landline' }
  }
  return { e164, whatsapp: true, kind: 'international' }
}

export const whatsappLink = (e164, text) =>
  `https://wa.me/${e164}${text ? `?text=${encodeURIComponent(text)}` : ''}`

export const formatGhana = (e164) =>
  e164?.startsWith('233') && e164.length === 12
    ? `+233 ${e164.slice(3, 5)} ${e164.slice(5, 8)} ${e164.slice(8)}`
    : e164
      ? `+${e164}`
      : null
