import { randomInt } from 'node:crypto'
import type { PoolClient } from 'pg'
import { tx } from '../server/db.js'
import { HttpError, UUID_RE, json, readJson, route } from '../server/http.js'
import { STEPS, allFiles, cleanAnswers, validateStep, type Answers } from '../src/form/schema.js'

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

async function newReference(c: PoolClient) {
  const now = new Date()
  const prefix = `BC-${String(now.getUTCFullYear()).slice(2)}${String(now.getUTCMonth() + 1).padStart(2, '0')}-`
  for (;;) {
    let ref = prefix
    for (let i = 0; i < 6; i++) ref += ALPHABET[randomInt(ALPHABET.length)]
    const { rowCount } = await c.query('select 1 from submissions where reference = $1', [ref])
    if (!rowCount) return ref
  }
}

const strList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const dateOrNull = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)

// POST /api/submit  { draftId, answers }
export default route({
  POST: async (req, res) => {
    const body = await readJson<{ draftId?: string; answers?: Answers }>(req)
    const draftId = body.draftId ?? ''
    const answers = body.answers
    if (!UUID_RE.test(draftId)) throw new HttpError(400, 'Invalid submission.')
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) throw new HttpError(400, 'Invalid submission.')

    // Same validation as the browser, enforced on the server.
    for (let i = 0; i < STEPS.length; i++) {
      if (Object.keys(validateStep(STEPS[i], answers)).length)
        throw new HttpError(422, `Some answers in “${STEPS[i].title}” need attention.`, { step: i })
    }
    if (answers.review?.confirmed !== true) throw new HttpError(422, 'Please confirm the information is accurate.')

    const clean: Answers = { ...cleanAnswers(answers), review: { confirmed: true } }
    const fileIds = allFiles(clean).map((f) => f.id)
    if (fileIds.length > 40 || fileIds.some((id) => typeof id !== 'string' || !UUID_RE.test(id)))
      throw new HttpError(400, 'Invalid file list.')

    const c = clean.client as Record<string, string>
    const o = clean.overview as Record<string, string>
    const t = clean.timeline as Record<string, string>

    const result = await tx(async (db) => {
      // Idempotency: a retried submit returns the original reference.
      await db.query('select pg_advisory_xact_lock(hashtext($1))', [draftId])
      const existing = await db.query('select reference, created_at from submissions where draft_id = $1', [draftId])
      if (existing.rows[0]) return existing.rows[0] as { reference: string; created_at: Date }

      const client = await db.query<{ id: string }>(
        `insert into clients (full_name, company_name, email, phone, whatsapp, country, city, industry)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [c.fullName, c.companyName, c.email.toLowerCase(), c.phone, c.whatsapp || null, c.country, c.city || null, c.industry],
      )
      const reference = await newReference(db)
      const sub = await db.query<{ id: string; created_at: Date }>(
        `insert into submissions (reference, draft_id, client_id, project_name, categories, pages, features,
                                  budget, urgency, preferred_date, launch_date, answers, user_agent)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning id, created_at`,
        [
          reference,
          draftId,
          client.rows[0].id,
          o.projectName.slice(0, 200),
          strList(clean.category?.categories),
          strList(clean.pages?.pages),
          strList(clean.features?.features),
          t.budget ?? null,
          t.urgency ?? null,
          dateOrNull(t.preferredDate),
          dateOrNull(t.launchDate),
          JSON.stringify(clean),
          String(req.headers['user-agent'] ?? '').slice(0, 400),
        ],
      )
      const subId = sub.rows[0].id

      if (fileIds.length) {
        const linked = await db.query(
          `update uploads set submission_id = $1
            where id = any($2::uuid[]) and draft_id = $3 and submission_id is null`,
          [subId, fileIds, draftId],
        )
        if (linked.rowCount !== fileIds.length)
          throw new HttpError(422, 'An uploaded file could not be found. Please remove it and upload it again.')
      }
      await db.query('insert into status_history (submission_id, to_status) values ($1, $2)', [subId, 'new_submission'])
      return { reference, created_at: sub.rows[0].created_at }
    }).catch((e) => {
      if ((e as { code?: string }).code === '23514') throw new HttpError(422, 'Some contact details look invalid. Please check them and try again.')
      throw e
    })

    json(res, 201, { reference: result.reference, submittedAt: result.created_at })
  },
})
