import type { IncomingMessage, ServerResponse } from 'node:http'

export type Req = IncomingMessage & { body?: unknown }
export type Res = ServerResponse
type Fn = (req: Req, res: Res) => Promise<void> | void

export class HttpError extends Error {
  status: number
  extra?: Record<string, unknown>
  constructor(status: number, message: string, extra?: Record<string, unknown>) {
    super(message)
    this.status = status
    this.extra = extra
  }
}

export function json(res: Res, status: number, data: unknown, headers: Record<string, string | string[]> = {}) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v)
  res.end(JSON.stringify(data))
}

/** Read the raw request body, enforcing a size limit. */
export async function readRaw(req: Req, limit: number): Promise<Buffer> {
  // Some hosts (Vercel) may have parsed the body already.
  if (req.body !== undefined && req.body !== null) {
    const b = req.body
    const buf = Buffer.isBuffer(b) ? b : Buffer.from(typeof b === 'string' ? b : JSON.stringify(b))
    if (buf.length > limit) throw new HttpError(413, 'The upload is too large.')
    return buf
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > limit) throw new HttpError(413, 'The upload is too large.')
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks)
}

export async function readJson<T = Record<string, unknown>>(req: Req, limit = 600_000): Promise<T> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body as T
  const raw = await readRaw(req, limit)
  try {
    return JSON.parse(raw.toString('utf8') || '{}') as T
  } catch {
    throw new HttpError(400, 'Invalid request.')
  }
}

export const query = (req: Req) => new URL(req.url ?? '/', 'http://localhost').searchParams

export const clientIp = (req: Req) =>
  String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.socket?.remoteAddress || ''

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Route by HTTP method with consistent error handling. */
export function route(methods: Partial<Record<'GET' | 'POST' | 'PATCH' | 'DELETE', Fn>>) {
  return async (req: Req, res: Res) => {
    try {
      const fn = methods[(req.method ?? 'GET') as keyof typeof methods]
      if (!fn) {
        res.setHeader('Allow', Object.keys(methods).join(', '))
        return json(res, 405, { error: 'Method not allowed.' })
      }
      await fn(req, res)
    } catch (e) {
      if (e instanceof HttpError) return json(res, e.status, { error: e.message, ...e.extra })
      console.error(e)
      json(res, 500, { error: 'Something went wrong on our side. Please try again.' })
    }
  }
}
