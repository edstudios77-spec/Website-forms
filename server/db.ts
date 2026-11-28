import pg from 'pg'
import { HttpError } from './http.js'
import { SCHEMA_SQL } from './schema.js'

type G = typeof globalThis & { __twPool?: pg.Pool; __twReady?: Promise<void> }
const g = globalThis as G

function createPool() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL
  if (!url) throw new HttpError(503, 'The database is not connected yet.')
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || /host=\//.test(url)
  // DATABASE_SSL: "disable" | "no-verify" | unset (verify certificates)
  const mode = process.env.DATABASE_SSL
  const ssl = local || mode === 'disable' ? false : mode === 'no-verify' ? { rejectUnauthorized: false } : true
  const pool = new pg.Pool({ connectionString: url, ssl, max: 3, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 })
  pool.on('error', (e) => console.error('pg pool error', e))
  return pool
}

/** Create the tables if they don't exist yet. Runs once per server instance. */
async function migrate(pool: pg.Pool) {
  const c = await pool.connect()
  try {
    await c.query('begin')
    await c.query('select pg_advisory_xact_lock(727140)') // one migration at a time
    await c.query(SCHEMA_SQL)
    await seedAdmin(c)
    await c.query('commit')
  } catch (e) {
    await c.query('rollback').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}

/**
 * Create the first administrator from ADMIN_USERNAME / ADMIN_EMAIL and
 * ADMIN_PASSWORD_HASH (an scrypt hash, see scripts/hash-password.mjs) when no
 * administrator exists yet.
 */
async function seedAdmin(c: pg.PoolClient) {
  const username = process.env.ADMIN_USERNAME?.trim() || null
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase() || null
  const hash = process.env.ADMIN_PASSWORD_HASH?.trim()
  if ((!username && !email) || !hash?.startsWith('scrypt$')) return
  const { rows } = await c.query<{ n: number }>('select count(*)::int as n from admins')
  if (rows[0].n > 0) return
  await c.query('insert into admins (username, email, full_name, password_hash) values ($1, $2, $3, $4)', [
    username,
    email,
    username ?? email,
    hash,
  ])
}

async function ready() {
  const pool = (g.__twPool ??= createPool())
  g.__twReady ??= migrate(pool).catch((e) => {
    g.__twReady = undefined // retry on the next request
    throw e
  })
  await g.__twReady
  return pool
}

type Row = pg.QueryResultRow
export const db = () => ({
  query: async <T extends Row = Row>(text: string, params?: unknown[]) => (await ready()).query<T>(text, params),
  connect: async () => (await ready()).connect(),
})

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await db().connect()
  try {
    await c.query('begin')
    const r = await fn(c)
    await c.query('commit')
    return r
  } catch (e) {
    await c.query('rollback').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}
