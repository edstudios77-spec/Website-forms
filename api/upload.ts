import { db } from '../server/db.js'
import { MAX_FILES_PER_DRAFT, MAX_FILE_BYTES, MAX_UPLOADS_PER_IP_PER_HOUR, mimeFor } from '../server/files.js'
import { HttpError, UUID_RE, clientIp, json, query, readRaw, route } from '../server/http.js'

// POST /api/upload?draft=<uuid>&kind=inspiration|brand_asset&name=<file name>
// Body: the raw file bytes.
export default route({
  POST: async (req, res) => {
    const q = query(req)
    const draft = q.get('draft') ?? ''
    const kind = q.get('kind') ?? ''
    const name = (q.get('name') ?? '').trim().slice(0, 255)
    if (!UUID_RE.test(draft)) throw new HttpError(400, 'Invalid upload.')
    if (kind !== 'inspiration' && kind !== 'brand_asset') throw new HttpError(400, 'Invalid upload.')
    if (!name) throw new HttpError(400, 'The file needs a name.')
    const mime = mimeFor(name)
    if (!mime) throw new HttpError(415, `${name}: this file type is not supported.`)

    const ip = clientIp(req)
    const { rows } = await db().query<{ draft_count: number; ip_count: number }>(
      `select
         (select count(*)::int from uploads where draft_id = $1) as draft_count,
         (select count(*)::int from uploads where ip = $2 and created_at > now() - interval '1 hour') as ip_count`,
      [draft, ip],
    )
    if (rows[0].draft_count >= MAX_FILES_PER_DRAFT) throw new HttpError(429, `You can upload up to ${MAX_FILES_PER_DRAFT} files.`)
    if (rows[0].ip_count >= MAX_UPLOADS_PER_IP_PER_HOUR) throw new HttpError(429, 'Too many uploads. Please try again later.')

    const data = await readRaw(req, MAX_FILE_BYTES)
    if (data.length === 0) throw new HttpError(400, `${name} is empty.`)

    const ins = await db().query<{ id: string }>(
      `insert into uploads (draft_id, file_name, mime_type, size_bytes, kind, data, ip)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [draft, name, mime, data.length, kind, data, ip],
    )
    json(res, 201, { id: ins.rows[0].id, name, size: data.length, type: mime, kind })
  },
})
