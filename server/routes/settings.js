import { Router } from 'express'
import { config } from '../config.js'
import { db } from '../db.js'
import { ah } from '../http.js'
import { generateJson } from '../services/gemini.js'
import { logActivity } from '../services/leads.js'
import { getPlace, searchPlaces } from '../services/places.js'

const r = Router()

// Integration status. Never returns secret values.
r.get('/status', ah(async (_req, res) => {
  let database = { connected: false }
  try {
    const ms = await db.ping()
    const counts = (
      await db.query(`select count(*)::int as leads, count(*) filter (where is_sample)::int as sample,
                             count(*) filter (where source = 'google' and google_fetched_at < now() - interval '30 days')::int as google_expired
                        from leads`)
    ).rows[0]
    database = { connected: true, latency_ms: ms, ...counts }
  } catch (e) {
    database = { connected: false, error: e.message }
  }
  const usage = database.connected
    ? (await db.query(`select service, count from api_usage where day = current_date`)).rows
    : []
  const used = (s) => usage.find((u) => u.service === s)?.count ?? 0
  res.json({
    google: { configured: Boolean(config.google.key), used_today: used('google_places'), daily_limit: config.google.dailyLimit },
    gemini: { configured: Boolean(config.gemini.key), model: config.gemini.model, used_today: used('gemini'), daily_limit: config.gemini.dailyLimit },
    jiji: {
      mode: 'user_import',
      methods: ['Listing URL with details', 'Paste listing text', 'CSV import (for authorised exports)'],
      authorised_feed: false,
    },
    database,
    demo_mode: !config.google.key,
  })
}))

r.post('/test/google', ah(async (_req, res) => {
  const t = Date.now()
  const out = await searchPlaces({ textQuery: 'pharmacy in Accra, Ghana', pageSize: 1 })
  res.json({ ok: true, latency_ms: Date.now() - t, sample_result: out.results[0]?.name ?? null })
}))

r.post('/test/gemini', ah(async (_req, res) => {
  const t = Date.now()
  const out = await generateJson('Reply with {"ok": true}.', { type: 'OBJECT', properties: { ok: { type: 'BOOLEAN' } }, required: ['ok'] })
  res.json({ ok: out.ok === true, latency_ms: Date.now() - t, model: config.gemini.model })
}))

r.post('/purge-samples', ah(async (_req, res) => {
  const d = await db.query('delete from leads where is_sample')
  res.json({ deleted: d.rowCount })
}))

// Google Maps Platform terms limit how long Places content may be cached. Place IDs may be
// kept. This refreshes Google content older than 30 days (when a key is configured) or clears it.
r.post('/google-retention', ah(async (req, res) => {
  const { rows } = await db.query(
    `select id, google_place_id from leads where source = 'google' and not is_sample and google_fetched_at < now() - interval '30 days' limit 50`,
  )
  let refreshed = 0
  let cleared = 0
  for (const lead of rows) {
    const fresh = config.google.key && req.body?.mode !== 'clear' ? await getPlace(lead.google_place_id).catch(() => null) : null
    if (fresh) {
      await db.query(
        `update leads set name = $2, address = $3, google_maps_url = $4, rating = $5, rating_count = $6,
                category = coalesce($7, category), google_fetched_at = now(), updated_at = now() where id = $1`,
        [lead.id, fresh.name, fresh.address, fresh.google_maps_url, fresh.rating, fresh.rating_count, fresh.category],
      )
      refreshed++
    } else {
      await db.query(
        `update leads set rating = null, rating_count = null, google_maps_url = null, google_fetched_at = null, updated_at = now() where id = $1`,
        [lead.id],
      )
      await logActivity(lead.id, 'edit', 'Cached Google rating and map link removed after 30 days (Google Maps Platform terms).')
      cleared++
    }
  }
  res.json({ refreshed, cleared, remaining: Math.max(0, rows.length === 50 ? 1 : 0) })
}))

export default r
