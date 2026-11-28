import { createHash, randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto'
import { db } from './db.js'
import { HttpError, type Req } from './http.js'

const COOKIE = 'tw_admin'
const SESSION_DAYS = 7
const N = 16384

const scrypt = (pw: string, salt: Buffer, len: number, n: number) =>
  new Promise<Buffer>((resolve, reject) =>
    _scrypt(pw, salt, len, { N: n, r: 8, p: 1 }, (err, key) => (err ? reject(err) : resolve(key))),
  )

export async function hashPassword(pw: string) {
  const salt = randomBytes(16)
  const key = await scrypt(pw, salt, 64, N)
  return `scrypt$${N}$${salt.toString('base64')}$${key.toString('base64')}`
}

export async function verifyPassword(pw: string, stored: string) {
  const [alg, n, salt, hash] = stored.split('$')
  if (alg !== 'scrypt' || !salt || !hash) return false
  const expected = Buffer.from(hash, 'base64')
  const key = await scrypt(pw, Buffer.from(salt, 'base64'), expected.length, Number(n))
  return timingSafeEqual(key, expected)
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

function readCookie(req: Req, name: string) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return decodeURIComponent(v.join('='))
  }
  return null
}

const secure = (req: Req) =>
  req.headers['x-forwarded-proto'] === 'https' || process.env.VERCEL ? '; Secure' : ''

export async function createSession(req: Req, adminId: string) {
  const token = randomBytes(32).toString('base64url')
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5)
  await db().query(
    'insert into admin_sessions (token_hash, admin_id, expires_at, user_agent) values ($1, $2, $3, $4)',
    [sha256(token), adminId, expires, String(req.headers['user-agent'] ?? '').slice(0, 300)],
  )
  await db().query('delete from admin_sessions where expires_at < now()')
  return `${COOKIE}=${token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}${secure(req)}`
}

export async function destroySession(req: Req) {
  const token = readCookie(req, COOKIE)
  if (token) await db().query('delete from admin_sessions where token_hash = $1', [sha256(token)])
  return `${COOKIE}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${secure(req)}`
}

export type Admin = { id: string; email: string | null; username: string | null; full_name: string | null }

/** Throws 401 unless the request has a valid admin session. Writes also need the CSRF header. */
export async function requireAdmin(req: Req): Promise<Admin> {
  if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'fetch') throw new HttpError(403, 'Forbidden.')
  const token = readCookie(req, COOKIE)
  if (!token) throw new HttpError(401, 'Please sign in.')
  const { rows } = await db().query<Admin>(
    `select a.id, a.email, a.username, a.full_name
       from admin_sessions s join admins a on a.id = s.admin_id
      where s.token_hash = $1 and s.expires_at > now() and a.is_active`,
    [sha256(token)],
  )
  if (!rows[0]) throw new HttpError(401, 'Your session has expired. Please sign in again.')
  return rows[0]
}
