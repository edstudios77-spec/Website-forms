import { requireAdmin } from '../../server/auth.js'
import { db, tx } from '../../server/db.js'
import { HttpError, UUID_RE, json, query, readJson, route } from '../../server/http.js'
import { STATUSES } from '../../src/form/schema.js'

const VALID = new Set<string>(STATUSES.map((s) => s.value))

// GET   /api/admin/submission?id=<uuid>   -> full brief, files, notes, history
// PATCH /api/admin/submission  { id, status }
export default route({
  GET: async (req, res) => {
    await requireAdmin(req)
    const id = query(req).get('id') ?? ''
    if (!UUID_RE.test(id)) throw new HttpError(404, 'This brief could not be found.')

    const sub = await db().query(
      `select s.id, s.reference, s.project_name, s.status, s.answers, s.created_at, s.updated_at,
              json_build_object('full_name', c.full_name, 'company_name', c.company_name, 'email', c.email,
                                'phone', c.phone, 'whatsapp', c.whatsapp, 'country', c.country,
                                'city', c.city, 'industry', c.industry) as client
         from submissions s join clients c on c.id = s.client_id
        where s.id = $1`,
      [id],
    )
    if (!sub.rows[0]) throw new HttpError(404, 'This brief could not be found.')

    const [files, notes, history] = await Promise.all([
      db().query(
        `select id, file_name, mime_type, size_bytes, kind, created_at
           from uploads where submission_id = $1 order by created_at`,
        [id],
      ),
      db().query(
        `select n.id, n.body, n.author_id, a.email as author_email, n.created_at
           from internal_notes n left join admins a on a.id = n.author_id
          where n.submission_id = $1 order by n.created_at desc`,
        [id],
      ),
      db().query(
        `select h.id, h.from_status, h.to_status, h.changed_at, a.email as changed_by
           from status_history h left join admins a on a.id = h.changed_by
          where h.submission_id = $1 order by h.changed_at desc, h.id desc`,
        [id],
      ),
    ])
    json(res, 200, { submission: sub.rows[0], files: files.rows, notes: notes.rows, history: history.rows })
  },

  PATCH: async (req, res) => {
    const admin = await requireAdmin(req)
    const { id = '', status = '' } = await readJson<{ id?: string; status?: string }>(req, 10_000)
    if (!UUID_RE.test(id)) throw new HttpError(404, 'This brief could not be found.')
    if (!VALID.has(status)) throw new HttpError(400, 'Invalid status.')

    await tx(async (c) => {
      const cur = await c.query<{ status: string }>('select status::text from submissions where id = $1 for update', [id])
      if (!cur.rows[0]) throw new HttpError(404, 'This brief could not be found.')
      if (cur.rows[0].status === status) return
      await c.query('update submissions set status = $2, updated_at = now() where id = $1', [id, status])
      await c.query(
        'insert into status_history (submission_id, from_status, to_status, changed_by) values ($1, $2, $3, $4)',
        [id, cur.rows[0].status, status, admin.id],
      )
    })
    json(res, 200, { ok: true })
  },
})
