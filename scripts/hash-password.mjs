// Print an scrypt hash for ADMIN_PASSWORD_HASH (same format as server/auth.ts).
// Usage: node scripts/hash-password.mjs "the password"
import { randomBytes, scrypt } from 'node:crypto'

const password = process.argv[2]
if (!password) {
  console.error('Usage: node scripts/hash-password.mjs "<password>"')
  process.exit(1)
}
const N = 16384
const salt = randomBytes(16)
const key = await new Promise((resolve, reject) =>
  scrypt(password, salt, 64, { N, r: 8, p: 1 }, (e, k) => (e ? reject(e) : resolve(k))),
)
console.log(`scrypt$${N}$${salt.toString('base64')}$${key.toString('base64')}`)
