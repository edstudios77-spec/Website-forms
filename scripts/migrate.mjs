// Apply the schema in server/schema.ts to the database in DATABASE_URL.
// The app also does this automatically on first connection; this script is optional.
// Usage: DATABASE_URL=postgres://... npm run db:migrate
import { readFile } from 'node:fs/promises'
import pg from 'pg'
import { sslFor } from './ssl.mjs'

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL
if (!url) {
  console.error('Set DATABASE_URL first.')
  process.exit(1)
}

const source = await readFile(new URL('../server/schema.ts', import.meta.url), 'utf8')
const sql = source.slice(source.indexOf('`') + 1, source.lastIndexOf('`'))
const client = new pg.Client({ connectionString: url, ssl: sslFor(url) })
await client.connect()
try {
  await client.query(sql)
  console.log('Database schema is up to date.')
} finally {
  await client.end()
}
