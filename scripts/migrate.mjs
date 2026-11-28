// Apply db/schema.sql to the database in DATABASE_URL.
// Usage: DATABASE_URL=postgres://... npm run db:migrate
import { readFile } from 'node:fs/promises'
import pg from 'pg'
import { sslFor } from './ssl.mjs'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('Set DATABASE_URL first.')
  process.exit(1)
}

const sql = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')
const client = new pg.Client({ connectionString: url, ssl: sslFor(url) })
await client.connect()
try {
  await client.query(sql)
  console.log('Database schema is up to date.')
} finally {
  await client.end()
}
