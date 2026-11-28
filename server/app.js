import express from 'express'
import rateLimit from 'express-rate-limit'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { requireUser } from './auth.js'
import { HttpError } from './http.js'
import ai from './routes/ai.js'
import analytics from './routes/analytics.js'
import auth from './routes/auth.js'
import discovery from './routes/discovery.js'
import jiji from './routes/jiji.js'
import leads from './routes/leads.js'
import outreach from './routes/outreach.js'
import settings from './routes/settings.js'
import website from './routes/website.js'

const root = path.dirname(fileURLToPath(import.meta.url))
const app = express()

app.set('trust proxy', 1)
app.disable('x-powered-by')

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  next()
})

app.use('/api', express.json({ limit: '3mb' }))
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  next()
})

const limiter = (limit, windowMs = 60_000) =>
  rateLimit({ windowMs, limit, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many requests. Please slow down.' } })

app.use('/api', limiter(240))
app.get('/api/health', (_req, res) => res.json({ ok: true }))
app.use('/api/auth', auth)

// Everything below requires a signed-in user.
app.use('/api', requireUser)
app.use('/api/discovery', limiter(30), discovery)
app.use('/api/jiji', jiji)
app.use('/api/leads', leads)
app.use('/api/website', limiter(30), website)
app.use('/api/ai', limiter(30), ai)
app.use('/api/outreach', outreach)
app.use('/api/analytics', analytics)
app.use('/api/settings', settings)

app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found.')))

// Static frontend (Vercel serves /public itself; this is for local and other hosts).
const pub = path.join(root, '..', 'public')
app.use(express.static(pub, { extensions: ['html'], maxAge: '1h' }))
app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(pub, 'index.html')))

// Errors
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body.' })
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'The request is too large.' })
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.extra })
  if (err?.code === '23514') return res.status(400).json({ error: 'Some values are not valid.' })
  console.error(err)
  res.status(500).json({ error: 'Something went wrong on the server. Please try again.' })
})

export default app
