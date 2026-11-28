import pg from 'pg'
import { config } from './config.js'
import { HttpError } from './http.js'
import { DEFAULT_TEMPLATE, SCHEMA_SQL } from './schema.js'

const g = globalThis

function createPool() {
  const url = config.databaseUrl
  if (!url) throw new HttpError(503, 'The database is not configured. Set DATABASE_URL.')
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || /host=\//.test(url)
  const mode = config.databaseSsl
  const ssl = local || mode === 'disable' ? false : mode === 'no-verify' ? { rejectUnauthorized: false } : true
  // pg treats sslmode=require as verify-full; we pass ssl explicitly and drop sslmode to avoid the warning.
  let connectionString = url
  try {
    const u = new URL(url)
    u.searchParams.delete('sslmode')
    u.searchParams.delete('channel_binding')
    connectionString = u.toString()
  } catch {
    /* keyword/value form: leave as is */
  }
  const pool = new pg.Pool({ connectionString, ssl, max: 4, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 })
  pool.on('error', (e) => console.error('pg pool error', e))
  return pool
}

async function migrate(pool) {
  const c = await pool.connect()
  try {
    await c.query('begin')
    await c.query('select pg_advisory_xact_lock(827140)')
    await c.query(SCHEMA_SQL)
    const { rows } = await c.query('select count(*)::int as n from outreach_templates')
    if (rows[0].n === 0)
      await c.query('insert into outreach_templates (name, body, is_default) values ($1, $2, true)', [
        DEFAULT_TEMPLATE.name,
        DEFAULT_TEMPLATE.body,
      ])
    // First user from environment variables, if none exists yet.
    const { username, passwordHash } = config.auth
    if (username && passwordHash.startsWith('scrypt$')) {
      const u = await c.query('select count(*)::int as n from users')
      if (u.rows[0].n === 0)
        await c.query('insert into users (username, display_name, password_hash) values ($1, $1, $2)', [username, passwordHash])
    }
    await c.query('commit')
  } catch (e) {
    await c.query('rollback').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}

async function ready() {
  const pool = (g.__phqPool ??= createPool())
  g.__phqReady ??= migrate(pool).catch((e) => {
    g.__phqReady = undefined
    throw e
  })
  await g.__phqReady
  return pool
}

export const db = {
  query: async (text, params) => (await ready()).query(text, params),
  async tx(fn) {
    const c = await (await ready()).connect()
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
  },
  async ping() {
    const t = Date.now()
    await db.query('select 1')
    return Date.now() - t
  },
}

/** Increment and check a daily usage counter. Throws 429 once the limit is reached. */
export async function useQuota(service, limit) {
  const { rows } = await db.query(
    `insert into api_usage (day, service, count) values (current_date, $1, 1)
     on conflict (day, service) do update set count = api_usage.count + 1
     returning count`,
    [service],
  )
  if (rows[0].count > limit) throw new HttpError(429, `Daily ${service} limit of ${limit} requests reached. It resets tomorrow.`)
}
