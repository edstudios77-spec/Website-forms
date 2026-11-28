// Create an administrator, or reset an existing administrator's password.
// Usage: DATABASE_URL=postgres://... npm run admin:create -- <email or username> "Full Name"
// You will be asked for the password (or set ADMIN_PASSWORD to skip the prompt).
import { randomBytes, scrypt } from 'node:crypto'
import { createInterface } from 'node:readline/promises'
import pg from 'pg'
import { sslFor } from './ssl.mjs'

const [login, ...nameParts] = process.argv.slice(2)
const isEmail = /@/.test(login ?? '')
const fullName = nameParts.join(' ') || null
const url = process.env.DATABASE_URL || process.env.POSTGRES_URL

const valid = isEmail ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login) : /^[a-zA-Z0-9._-]{3,40}$/.test(login ?? '')
if (!url || !login || !valid) {
  console.error('Usage: DATABASE_URL=... npm run admin:create -- <email or username> "<full name>"')
  process.exit(1)
}

async function askPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const pw = await rl.question('Password (at least 8 characters): ')
  rl.close()
  return pw
}

const password = await askPassword()
if (password.length < 8) {
  console.error('Password must be at least 8 characters.')
  process.exit(1)
}

// Same format as server/auth.ts: scrypt$N$salt$hash
const N = 16384
const salt = randomBytes(16)
const key = await new Promise((resolve, reject) =>
  scrypt(password, salt, 64, { N, r: 8, p: 1 }, (e, k) => (e ? reject(e) : resolve(k))),
)
const hash = `scrypt$${N}$${salt.toString('base64')}$${key.toString('base64')}`

const client = new pg.Client({ connectionString: url, ssl: sslFor(url) })
await client.connect()
try {
  // The migration adds the username column; make sure it exists.
  await client.query('alter table admins add column if not exists username text')
  await client.query('alter table admins alter column email drop not null')
  const key = isEmail ? 'email' : 'username'
  const value = isEmail ? login.toLowerCase() : login
  const existing = await client.query(`select id from admins where ${isEmail ? 'email = $1' : 'lower(username) = lower($1)'}`, [value])
  let created = false
  if (existing.rows[0]) {
    await client.query('update admins set password_hash = $2, full_name = coalesce($3, full_name), is_active = true where id = $1', [existing.rows[0].id, hash, fullName])
    await client.query('delete from admin_sessions where admin_id = $1', [existing.rows[0].id])
  } else {
    await client.query(`insert into admins (${key}, full_name, password_hash) values ($1, $2, $3)`, [value, fullName ?? value, hash])
    created = true
  }
  const rows = [{ created }]
  console.log(rows[0].created ? `Admin ${login} created.` : `Password for ${login} updated.`)
} finally {
  await client.end()
}
