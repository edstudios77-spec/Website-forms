// Print an scrypt hash for APP_PASSWORD_HASH. Usage: npm run hash-password -- "your password"
import { hashPassword } from '../server/auth.js'

const pw = process.argv[2]
if (!pw) {
  console.error('Usage: npm run hash-password -- "<password>"')
  process.exit(1)
}
console.log(await hashPassword(pw))
