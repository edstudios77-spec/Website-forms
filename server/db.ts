import pg from 'pg'
import { HttpError } from './http.js'

type G = typeof globalThis & { __bcPool?: pg.Pool }
const g = globalThis as G

function createPool() {
  const url = process.env.DATABASE_URL
  if (!url) throw new HttpError(503, 'The database is not configured yet.')
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || /host=\//.test(url)
  // DATABASE_SSL: "disable" | "no-verify" | unset (verify certificates)
  const mode = process.env.DATABASE_SSL
  const ssl = local || mode === 'disable' ? false : mode === 'no-verify' ? { rejectUnauthorized: false } : true
  const pool = new pg.Pool({ connectionString: url, ssl, max: 3, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 })
  pool.on('error', (e) => console.error('pg pool error', e))
  return pool
}

export const db = () => (g.__bcPool ??= createPool())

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
