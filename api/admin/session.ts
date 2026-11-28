import { createSession, destroySession, hashPassword, requireAdmin, verifyPassword } from '../../server/auth.js'
import { db } from '../../server/db.js'
import { HttpError, clientIp, json, readJson, route } from '../../server/http.js'

const MAX_FAILURES = 8 // per login name or IP, per 15 minutes
const MIN_PASSWORD = 8
let dummyHash: Promise<string> | null = null

type AdminRow = { id: string; email: string | null; username: string | null; full_name: string | null; password_hash: string }
const publicAdmin = (a: AdminRow) => ({ id: a.id, email: a.email, username: a.username, full_name: a.full_name })

// GET    /api/admin/session  -> current admin (401 if signed out)
// POST   /api/admin/session  { login, password } -> sign in with email or username
// PATCH  /api/admin/session  { currentPassword, username?, email?, newPassword? } -> update own account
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
    const body = await readJson<{ login?: string; email?: string; password?: string }>(req, 10_000)
    const login = String(body.login ?? body.email ?? '').trim().toLowerCase().slice(0, 254)
    const password = String(body.password ?? '')
    const ip = clientIp(req)

    const { rows: fails } = await db().query<{ n: number }>(
      `select count(*)::int as n from login_attempts
        where created_at > now() - interval '15 minutes' and (email = $1 or ip = $2)`,
      [login, ip],
    )
    if (fails[0].n >= MAX_FAILURES) throw new HttpError(429, 'Too many sign-in attempts. Please wait 15 minutes and try again.')

    const { rows } = await db().query<AdminRow>(
      `select id, email, username, full_name, password_hash from admins
        where (email = $1 or lower(username) = $1) and is_active
        limit 1`,
      [login],
    )
    const admin = rows[0]
    // Always run a hash comparison so response time doesn't reveal whether the account exists.
    const ok = admin
      ? await verifyPassword(password, admin.password_hash)
      : (await verifyPassword(password, await (dummyHash ??= hashPassword('dummy-password'))), false)

    if (!admin || !ok) {
      await db().query('insert into login_attempts (email, ip) values ($1, $2)', [login, ip])
      await db().query("delete from login_attempts where created_at < now() - interval '1 day'")
      throw new HttpError(401, 'Incorrect username, email or password.')
    }

    const cookie = await createSession(req, admin.id)
    await db().query('update admins set last_login_at = now() where id = $1', [admin.id])
    json(res, 200, { admin: publicAdmin(admin) }, { 'Set-Cookie': cookie })
  },

  PATCH: async (req, res) => {
    const me = await requireAdmin(req)
    const body = await readJson<{ currentPassword?: string; username?: string; email?: string; newPassword?: string }>(req, 10_000)
    const { rows } = await db().query<AdminRow>('select id, email, username, full_name, password_hash from admins where id = $1', [me.id])
    if (!rows[0] || !(await verifyPassword(String(body.currentPassword ?? ''), rows[0].password_hash)))
      throw new HttpError(400, 'Your current password is incorrect.')

    const username = body.username === undefined ? rows[0].username : String(body.username).trim() || null
    const email = body.email === undefined ? rows[0].email : String(body.email).trim().toLowerCase() || null
    if (!username && !email) throw new HttpError(400, 'Keep at least a username or an email address.')
    if (username && !/^[a-zA-Z0-9._-]{3,40}$/.test(username))
      throw new HttpError(400, 'Usernames use 3–40 letters, numbers, dots, dashes or underscores.')
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, 'Please enter a valid email address.')
    const newPassword = body.newPassword ? String(body.newPassword) : null
    if (newPassword && newPassword.length < MIN_PASSWORD) throw new HttpError(400, `The new password must be at least ${MIN_PASSWORD} characters.`)

    try {
      const upd = await db().query<AdminRow>(
        `update admins set username = $2, email = $3, password_hash = coalesce($4, password_hash)
          where id = $1 returning id, email, username, full_name, password_hash`,
        [me.id, username, email, newPassword ? await hashPassword(newPassword) : null],
      )
      json(res, 200, { admin: publicAdmin(upd.rows[0]) })
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new HttpError(409, 'That username or email is already used by another account.')
      throw e
    }
  },

  DELETE: async (req, res) => {
    if (req.headers['x-requested-with'] !== 'fetch') throw new HttpError(403, 'Forbidden.')
    const cookie = await destroySession(req)
    json(res, 200, { ok: true }, { 'Set-Cookie': cookie })
  },
})
