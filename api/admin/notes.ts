import { requireAdmin } from '../../server/auth.js'
import { db } from '../../server/db.js'
import { HttpError, UUID_RE, json, query, readJson, route } from '../../server/http.js'

// POST   /api/admin/notes  { submissionId, body }
// DELETE /api/admin/notes?id=<uuid>   (only the author can delete)
export default route({
  POST: async (req, res) => {
    const admin = await requireAdmin(req)
    const { submissionId = '', body = '' } = await readJson<{ submissionId?: string; body?: string }>(req, 50_000)
    const text = String(body).trim()
    if (!UUID_RE.test(submissionId)) throw new HttpError(404, 'This brief could not be found.')
    if (!text || text.length > 10_000) throw new HttpError(400, 'Notes must be between 1 and 10,000 characters.')
    const { rows } = await db().query(
      `insert into internal_notes (submission_id, author_id, body)
       select id, $2, $3 from submissions where id = $1
       returning id`,
      [submissionId, admin.id, text],
    )
    if (!rows[0]) throw new HttpError(404, 'This brief could not be found.')
    json(res, 201, { id: rows[0].id })
  },

  DELETE: async (req, res) => {
    const admin = await requireAdmin(req)
    const id = query(req).get('id') ?? ''
    if (!UUID_RE.test(id)) throw new HttpError(404, 'Note not found.')
    const { rowCount } = await db().query('delete from internal_notes where id = $1 and author_id = $2', [id, admin.id])
    if (!rowCount) throw new HttpError(404, 'Note not found, or you are not its author.')
    json(res, 200, { ok: true })
  },
})
