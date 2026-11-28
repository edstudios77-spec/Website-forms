// Create a user or reset a password. Usage: npm run user:create -- <username> "<password>"
import { hashPassword } from '../server/auth.js'
import { db } from '../server/db.js'

const [username, password] = process.argv.slice(2)
if (!username || !password || password.length < 8) {
  console.error('Usage: npm run user:create -- <username> "<password (8+ characters)>"')
  process.exit(1)
}
const hash = await hashPassword(password)
const { rows } = await db.query(
  `insert into users (username, display_name, password_hash) values ($1, $1, $2)
   on conflict ((lower(username))) do update set password_hash = excluded.password_hash
   returning (xmax = 0) as created`,
  [username, hash],
)
console.log(rows[0].created ? `User ${username} created.` : `Password for ${username} updated.`)
process.exit(0)
