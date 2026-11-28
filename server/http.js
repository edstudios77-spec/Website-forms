// Small helpers shared by routes.

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message)
    this.status = status
    this.extra = extra
  }
}

/** Wrap an async route handler so thrown errors reach the error middleware. */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Validation helpers: each returns a clean value or throws a 400. */
export const v = {
  str(value, name, { min = 0, max = 500, required = false } = {}) {
    if (value === undefined || value === null || value === '') {
      if (required) throw new HttpError(400, `${name} is required.`)
      return null
    }
    if (typeof value !== 'string' && typeof value !== 'number') throw new HttpError(400, `${name} must be text.`)
    const s = String(value).trim()
    if (required && !s) throw new HttpError(400, `${name} is required.`)
    if (s.length < min) throw new HttpError(400, `${name} must be at least ${min} characters.`)
    if (s.length > max) throw new HttpError(400, `${name} must be at most ${max} characters.`)
    return s || null
  },
  oneOf(value, name, list, { required = false } = {}) {
    if (value === undefined || value === null || value === '') {
      if (required) throw new HttpError(400, `${name} is required.`)
      return null
    }
    if (!list.includes(value)) throw new HttpError(400, `${name} must be one of: ${list.join(', ')}.`)
    return value
  },
  uuid(value, name = 'id') {
    if (typeof value !== 'string' || !UUID_RE.test(value)) throw new HttpError(400, `Invalid ${name}.`)
    return value
  },
  uuids(value, name = 'ids', max = 200) {
    if (!Array.isArray(value) || value.length === 0) throw new HttpError(400, `${name} must be a non-empty list.`)
    if (value.length > max) throw new HttpError(400, `At most ${max} ${name} at once.`)
    return value.map((x) => v.uuid(x, name))
  },
  bool(value) {
    return value === true || value === 'true' || value === '1' || value === 1
  },
  int(value, name, { min = -Infinity, max = Infinity, def = null } = {}) {
    if (value === undefined || value === null || value === '') return def
    const n = Number(value)
    if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${name} must be a whole number between ${min} and ${max}.`)
    return n
  },
  url(value, name) {
    const s = v.str(value, name, { max: 2000 })
    if (!s) return null
    try {
      const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`)
      if (!['http:', 'https:'].includes(u.protocol)) throw new Error()
      return u.toString()
    } catch {
      throw new HttpError(400, `${name} must be a valid web address.`)
    }
  },
}
