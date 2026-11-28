import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { endSession, currentUser, hashPassword, requireUser, startSession, verifyPassword } from '../auth.js'
import { db } from '../db.js'
import { HttpError, ah, v } from '../http.js'

const r = Router()
const loginLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many sign-in attempts. Try again in 15 minutes.' } })
let dummy

r.get('/me', ah(async (req, res) => {
  const user = await currentUser(req)
  if (!user) throw new HttpError(401, 'Please sign in.')
  res.json({ user })
}))

r.post('/login', loginLimiter, ah(async (req, res) => {
  if (req.get('x-requested-with') !== 'fetch') throw new HttpError(403, 'Forbidden.')
  const login = v.str(req.body?.username, 'Username', { required: true, max: 120 }).toLowerCase()
  const password = String(req.body?.password ?? '')
  const ip = req.ip

  const { rows: fails } = await db.query(
    `select count(*)::int as n from auth_attempts where created_at > now() - interval '15 minutes' and (login = $1 or ip = $2)`,
    [login, ip],
  )
  if (fails[0].n >= 8) throw new HttpError(429, 'Too many failed attempts. Try again in 15 minutes.')

  const { rows } = await db.query('select id, username, display_name, password_hash from users where lower(username) = $1', [login])
  const user = rows[0]
  const ok = user ? await verifyPassword(password, user.password_hash) : (await verifyPassword(password, (dummy ??= await hashPassword('x'))), false)
  if (!ok) {
    await db.query('insert into auth_attempts (login, ip) values ($1, $2)', [login, ip])
    await db.query("delete from auth_attempts where created_at < now() - interval '1 day'")
    throw new HttpError(401, 'Incorrect username or password.')
  }
  await startSession(res, user.id)
  await db.query('update users set last_login_at = now() where id = $1', [user.id])
  res.json({ user: { id: user.id, username: user.username, display_name: user.display_name } })
}))

r.post('/logout', ah(async (req, res) => {
  await endSession(req, res)
  res.json({ ok: true })
}))

r.patch('/account', requireUser, ah(async (req, res) => {
  const current = String(req.body?.currentPassword ?? '')
  const username = v.str(req.body?.username, 'Username', { min: 3, max: 40 })
  const newPassword = req.body?.newPassword ? String(req.body.newPassword) : null
  if (username && !/^[a-zA-Z0-9._-]+$/.test(username)) throw new HttpError(400, 'Usernames use letters, numbers, dots, dashes or underscores.')
  if (newPassword && newPassword.length < 8) throw new HttpError(400, 'The new password must be at least 8 characters.')
  const { rows } = await db.query('select password_hash from users where id = $1', [req.user.id])
  if (!(await verifyPassword(current, rows[0].password_hash))) throw new HttpError(400, 'Your current password is incorrect.')
  try {
    const upd = await db.query(
      `update users set username = coalesce($2, username), display_name = coalesce($2, display_name),
              password_hash = coalesce($3, password_hash) where id = $1 returning id, username, display_name`,
      [req.user.id, username, newPassword ? await hashPassword(newPassword) : null],
    )
    res.json({ user: upd.rows[0] })
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'That username is already taken.')
    throw e
  }
}))

export default r
