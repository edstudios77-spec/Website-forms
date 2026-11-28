import { createHash, randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto'
import { config } from './config.js'
import { db } from './db.js'
import { HttpError, ah } from './http.js'

const COOKIE = 'phq_session'
const SESSION_DAYS = 14
const N = 16384

const scrypt = (pw, salt, len, n) =>
  new Promise((resolve, reject) => _scrypt(pw, salt, len, { N: n, r: 8, p: 1 }, (e, k) => (e ? reject(e) : resolve(k))))

export async function hashPassword(pw) {
  const salt = randomBytes(16)
  const key = await scrypt(pw, salt, 64, N)
  return `scrypt$${N}$${salt.toString('base64')}$${key.toString('base64')}`
}

export async function verifyPassword(pw, stored) {
  const [alg, n, salt, hash] = String(stored).split('$')
  if (alg !== 'scrypt' || !salt || !hash) return false
  const expected = Buffer.from(hash, 'base64')
  const key = await scrypt(String(pw), Buffer.from(salt, 'base64'), expected.length, Number(n))
  return timingSafeEqual(key, expected)
}

const sha256 = (s) => createHash('sha256').update(s).digest('hex')

export function readCookie(req, name = COOKIE) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...rest] = part.trim().split('=')
    if (k === name) return decodeURIComponent(rest.join('='))
  }
  return null
}

const cookieAttrs = (maxAge) =>
  `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${config.production ? '; Secure' : ''}`

export async function startSession(res, userId) {
  const token = randomBytes(32).toString('base64url')
  await db.query('insert into user_sessions (token_hash, user_id, expires_at) values ($1, $2, $3)', [
    sha256(token),
    userId,
    new Date(Date.now() + SESSION_DAYS * 864e5),
  ])
  await db.query('delete from user_sessions where expires_at < now()')
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; ${cookieAttrs(SESSION_DAYS * 86400)}`)
}

export async function endSession(req, res) {
  const token = readCookie(req)
  if (token) await db.query('delete from user_sessions where token_hash = $1', [sha256(token)])
  res.setHeader('Set-Cookie', `${COOKIE}=; ${cookieAttrs(0)}`)
}

export async function currentUser(req) {
  const token = readCookie(req)
  if (!token) return null
  const { rows } = await db.query(
    `select u.id, u.username, u.display_name from user_sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now()`,
    [sha256(token)],
  )
  return rows[0] ?? null
}

/**
 * Require a signed-in user for every API route it guards. State-changing requests
 * must also carry the X-Requested-With header (a CSRF guard alongside SameSite cookies).
 */
export const requireUser = ah(async (req, _res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('x-requested-with') !== 'fetch')
    throw new HttpError(403, 'Forbidden.')
  const user = await currentUser(req)
  if (!user) throw new HttpError(401, 'Please sign in.')
  req.user = user
  next()
})
