// Create or update the database schema (the app also does this automatically on first use).
import { db } from '../server/db.js'

await db.ping()
console.log('Database schema is up to date.')
process.exit(0)
