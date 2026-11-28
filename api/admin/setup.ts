import { createHash, timingSafeEqual } from 'node:crypto'
import { createSession, hashPassword } from '../../server/auth.js'
import { db, tx } from '../../server/db.js'
import { HttpError, clientIp, json, readJson, route } from '../../server/http.js'

const sameSecret = (a: string, b: string) =>
  timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())

// POST /api/admin/setup  { code, email, name, password }
// Creates the first administrator. Only works while no administrator exists,
// and only with the SETUP_CODE configured in the environment.
export default route({
  POST: async (req, res) => {
    if (req.headers['x-requested-with'] !== 'fetch') throw new HttpError(403, 'Forbidden.')
    const expected = process.env.SETUP_CODE ?? ''
    if (expected.length < 12) throw new HttpError(403, 'First-time setup is not enabled on this server.')

    const body = await readJson<{ code?: string; email?: string; name?: string; password?: string }>(req, 10_000)
    const email = String(body.email ?? '').trim().toLowerCase()
    const name = String(body.name ?? '').trim().slice(0, 120) || null
    const password = String(body.password ?? '')
    const ip = clientIp(req)

    const { rows: fails } = await db().query<{ n: number }>(
      `select count(*)::int as n from login_attempts where email = 'setup' and ip = $1 and created_at > now() - interval '15 minutes'`,
      [ip],
    )
    if (fails[0].n >= 8) throw new HttpError(429, 'Too many attempts. Please wait 15 minutes and try again.')
    if (!sameSecret(String(body.code ?? '').trim(), expected)) {
      await db().query(`insert into login_attempts (email, ip) values ('setup', $1)`, [ip])
      throw new HttpError(401, 'The setup code is incorrect.')
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, 'Please enter a valid email address.')
    if (password.length < 10) throw new HttpError(400, 'The password must be at least 10 characters.')

    const hash = await hashPassword(password)
    const admin = await tx(async (c) => {
      await c.query('select pg_advisory_xact_lock(727141)')
      const { rows } = await c.query<{ n: number }>('select count(*)::int as n from admins')
      if (rows[0].n > 0) throw new HttpError(409, 'Setup has already been completed. Please sign in.')
      const ins = await c.query<{ id: string; email: string; full_name: string | null }>(
        'insert into admins (email, full_name, password_hash) values ($1, $2, $3) returning id, email, full_name',
        [email, name, hash],
      )
      return ins.rows[0]
    })

    const cookie = await createSession(req, admin.id)
    json(res, 201, { admin }, { 'Set-Cookie': cookie })
  },
})
