// Website checker: basic accessibility check of a listed website URL.
// Guards against server-side request forgery by refusing private/internal addresses.
import { lookup } from 'node:dns/promises'
import net from 'node:net'

const SOCIAL = /(^|\.)(facebook\.com|fb\.com|instagram\.com|tiktok\.com|twitter\.com|x\.com|linkedin\.com|wa\.me|whatsapp\.com|linktr\.ee|jiji\.com\.gh|youtube\.com|google\.com|g\.page|business\.site)$/i
const PARKED = /(domain (is )?for sale|buy this domain|this domain (may be|is) for sale|parked (free|domain)|godaddy|sedo|namecheap parking|domain has expired|account suspended|website is under construction|coming soon)/i

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number)
    return (
      a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
    )
  }
  const v = ip.toLowerCase()
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:') && isPrivateIp(v.slice(7))
}

async function assertPublicHost(hostname) {
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(hostname)) throw new Error('private')
  const addrs = net.isIP(hostname) ? [{ address: hostname }] : await lookup(hostname, { all: true })
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error('private')
}

/**
 * Check a URL. Returns { status, confidence, http_status, note, final_url }.
 * status is one of has_website | needs_review | inaccessible.
 */
export async function checkWebsite(rawUrl) {
  let url
  try {
    url = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`)
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error()
  } catch {
    return { status: 'needs_review', confidence: 'high', http_status: null, note: 'The website address is not valid.', final_url: null }
  }

  if (SOCIAL.test(url.hostname))
    return {
      status: 'needs_review',
      confidence: 'high',
      http_status: null,
      note: `Listed "website" is a ${url.hostname} page, not a standalone website.`,
      final_url: url.toString(),
    }

  let current = url
  for (let hop = 0; hop < 5; hop++) {
    try {
      await assertPublicHost(current.hostname)
    } catch (e) {
      return {
        status: 'inaccessible',
        confidence: e.message === 'private' ? 'high' : 'medium',
        http_status: null,
        note: e.message === 'private' ? 'Address points to a private network and was not checked.' : 'Domain name could not be resolved (DNS lookup failed).',
        final_url: current.toString(),
      }
    }
    let res
    try {
      res = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ProspectingHQ-WebsiteCheck/1.0)', Accept: 'text/html,*/*;q=0.8' },
        signal: AbortSignal.timeout(10_000),
      })
    } catch (e) {
      const timeout = e?.name === 'TimeoutError'
      return {
        status: 'inaccessible',
        confidence: 'medium',
        http_status: null,
        note: timeout ? 'The website did not respond within 10 seconds.' : 'Could not connect to the website (connection or certificate error).',
        final_url: current.toString(),
      }
    }

    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      const next = new URL(res.headers.get('location'), current)
      if (SOCIAL.test(next.hostname))
        return { status: 'needs_review', confidence: 'high', http_status: res.status, note: `Website redirects to ${next.hostname}.`, final_url: next.toString() }
      current = next
      continue
    }

    if (res.status >= 500)
      return { status: 'inaccessible', confidence: 'medium', http_status: res.status, note: `The server returned an error (${res.status}).`, final_url: current.toString() }
    if (res.status >= 400)
      return {
        status: res.status === 403 || res.status === 429 ? 'needs_review' : 'inaccessible',
        confidence: res.status === 404 || res.status === 410 ? 'high' : 'low',
        http_status: res.status,
        note: res.status === 403 || res.status === 429 ? 'The site blocked the automated check; open it manually.' : `Page not found (${res.status}).`,
        final_url: current.toString(),
      }

    // 2xx: read up to ~200 KB to look for parked/placeholder pages.
    let text = ''
    try {
      const reader = res.body?.getReader()
      let size = 0
      while (reader && size < 200_000) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.length
        text += new TextDecoder().decode(value, { stream: true })
      }
      reader?.cancel().catch(() => {})
    } catch {
      /* partial body is fine */
    }
    if (PARKED.test(text))
      return { status: 'needs_review', confidence: 'medium', http_status: res.status, note: 'The page looks parked, expired or under construction.', final_url: current.toString() }
    const title = text.match(/<title[^>]*>([^<]{1,140})/i)?.[1]?.trim()
    return {
      status: 'has_website',
      confidence: 'high',
      http_status: res.status,
      note: title ? `Website is online: "${title}".` : 'Website is online.',
      final_url: current.toString(),
    }
  }
  return { status: 'needs_review', confidence: 'low', http_status: null, note: 'Too many redirects.', final_url: current.toString() }
}
