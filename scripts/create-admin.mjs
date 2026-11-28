// Create an administrator, or reset an existing administrator's password.
// Usage: DATABASE_URL=postgres://... npm run admin:create -- you@example.com "Full Name"
// You will be asked for the password (or set ADMIN_PASSWORD to skip the prompt).
import { randomBytes, scrypt } from 'node:crypto'
import { createInterface } from 'node:readline/promises'
import pg from 'pg'
import { sslFor } from './ssl.mjs'

const [email, ...nameParts] = process.argv.slice(2)
const fullName = nameParts.join(' ') || null
const url = process.env.DATABASE_URL

if (!url || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Usage: DATABASE_URL=... npm run admin:create -- <email> "<full name>"')
  process.exit(1)
}

async function askPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const pw = await rl.question('Password (at least 10 characters): ')
  rl.close()
  return pw
}

const password = await askPassword()
if (password.length < 10) {
  console.error('Password must be at least 10 characters.')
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
  const { rows } = await client.query(
    `insert into admins (email, full_name, password_hash) values ($1, $2, $3)
     on conflict (email) do update
       set password_hash = excluded.password_hash,
           full_name = coalesce(excluded.full_name, admins.full_name),
           is_active = true
     returning (xmax = 0) as created`,
    [email.toLowerCase(), fullName, hash],
  )
  // Sign out existing sessions when a password is reset.
  if (!rows[0].created) await client.query('delete from admin_sessions where admin_id = (select id from admins where email = $1)', [email.toLowerCase()])
  console.log(rows[0].created ? `Admin ${email} created.` : `Password for ${email} updated.`)
} finally {
  await client.end()
}
