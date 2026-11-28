import { requireAdmin } from '../../server/auth.js'
import { db } from '../../server/db.js'
import { INLINE_TYPES } from '../../server/files.js'
import { HttpError, UUID_RE, query, route } from '../../server/http.js'

// GET /api/admin/file?id=<uuid>[&download=1]
export default route({
  GET: async (req, res) => {
    await requireAdmin(req)
    const q = query(req)
    const id = q.get('id') ?? ''
    if (!UUID_RE.test(id)) throw new HttpError(404, 'File not found.')
    const { rows } = await db().query<{ file_name: string; mime_type: string; data: Buffer }>(
      'select file_name, mime_type, data from uploads where id = $1 and submission_id is not null',
      [id],
    )
    const f = rows[0]
    if (!f) throw new HttpError(404, 'File not found.')

    const inline = q.get('download') !== '1' && INLINE_TYPES.has(f.mime_type)
    const ascii = f.file_name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
    res.statusCode = 200
    res.setHeader('Content-Type', f.mime_type)
    res.setHeader('Content-Length', f.data.length)
    res.setHeader(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.file_name)}`,
    )
    res.setHeader('X-Content-Type-Options', 'nosniff')
    // Browsers' built-in PDF viewers don't run under a sandboxed CSP, so only images get it.
    if (f.mime_type !== 'application/pdf')
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox")
    res.setHeader('Cache-Control', 'private, max-age=300')
    res.end(f.data)
  },
})
