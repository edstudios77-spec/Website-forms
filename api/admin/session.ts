import { createSession, destroySession, hashPassword, requireAdmin, verifyPassword } from '../../server/auth.js'
import { db } from '../../server/db.js'
import { HttpError, clientIp, json, readJson, route } from '../../server/http.js'

const MAX_FAILURES = 8 // per email or IP, per 15 minutes
let dummyHash: Promise<string> | null = null

// GET    /api/admin/session  -> current admin (401 if signed out)
// POST   /api/admin/session  { email, password } -> sign in
// DELETE /api/admin/session  -> sign out
export default route({
  GET: async (req, res) => {
    try {
      const admin = await requireAdmin(req)
      json(res, 200, { admin })
    } catch (e) {
      if (!(e instanceof HttpError) || e.status !== 401) throw e
      // Tell the sign-in page whether the first administrator still needs to be created.
      const { rows } = await db().query<{ n: number }>('select count(*)::int as n from admins')
      json(res, 401, { error: e.message, needsSetup: rows[0].n === 0 })
    }
  },

  POST: async (req, res) => {
    if (req.headers['x-requested-with'] !== 'fetch') throw new HttpError(403, 'Forbidden.')
    const { email = '', password = '' } = await readJson<{ email?: string; password?: string }>(req, 10_000)
    const addr = String(email).trim().toLowerCase().slice(0, 254)
    const ip = clientIp(req)

    const { rows: fails } = await db().query<{ n: number }>(
      `select count(*)::int as n from login_attempts
        where created_at > now() - interval '15 minutes' and (email = $1 or ip = $2)`,
      [addr, ip],
    )
    if (fails[0].n >= MAX_FAILURES) throw new HttpError(429, 'Too many sign-in attempts. Please wait 15 minutes and try again.')

    const { rows } = await db().query<{ id: string; email: string; full_name: string | null; password_hash: string }>(
      'select id, email, full_name, password_hash from admins where email = $1 and is_active',
      [addr],
    )
    const admin = rows[0]
    // Always run a hash comparison so response time doesn't reveal whether the email exists.
    const ok = admin
      ? await verifyPassword(String(password), admin.password_hash)
      : (await verifyPassword(String(password), await (dummyHash ??= hashPassword('dummy-password'))), false)

    if (!admin || !ok) {
      await db().query('insert into login_attempts (email, ip) values ($1, $2)', [addr, ip])
      await db().query("delete from login_attempts where created_at < now() - interval '1 day'")
      throw new HttpError(401, 'Incorrect email or password.')
    }

    const cookie = await createSession(req, admin.id)
    await db().query('update admins set last_login_at = now() where id = $1', [admin.id])
    json(res, 200, { admin: { id: admin.id, email: admin.email, full_name: admin.full_name } }, { 'Set-Cookie': cookie })
  },

  DELETE: async (req, res) => {
    if (req.headers['x-requested-with'] !== 'fetch') throw new HttpError(403, 'Forbidden.')
    const cookie = await destroySession(req)
    json(res, 200, { ok: true }, { 'Set-Cookie': cookie })
  },
})
