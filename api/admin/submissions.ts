import { requireAdmin } from '../../server/auth.js'
import { db } from '../../server/db.js'
import { json, query, route } from '../../server/http.js'

const PAGE = 25
const FULL_PAGE = 20

// GET /api/admin/submissions?q=&status=&type=&from=<iso>&to=<iso>&page=1
//   &all=1   -> up to 5000 summary rows (for CSV export)
//   &full=1  -> include complete answers and file lists (smaller pages)
export default route({
  GET: async (req, res) => {
    await requireAdmin(req)
    const q = query(req)
    const where: string[] = []
    const params: unknown[] = []
    const p = (v: unknown) => {
      params.push(v)
      return `$${params.length}`
    }

    const text = (q.get('q') ?? '').trim().slice(0, 80)
    if (text) {
      const like = p(`%${text.replace(/[\\%_]/g, (m) => `\\${m}`)}%`)
      where.push(`(c.full_name ilike ${like} or c.company_name ilike ${like} or s.project_name ilike ${like}
                   or s.reference ilike ${like} or c.email ilike ${like})`)
    }
    const status = q.get('status')
    if (status) where.push(`s.status::text = ${p(status)}`)
    const type = q.get('type')
    if (type) where.push(`${p(type)} = any(s.categories)`)
    const from = q.get('from')
    if (from && !Number.isNaN(Date.parse(from))) where.push(`s.created_at >= ${p(from)}`)
    const to = q.get('to')
    if (to && !Number.isNaN(Date.parse(to))) where.push(`s.created_at < ${p(to)}`)

    const cond = where.length ? `where ${where.join(' and ')}` : ''
    const full = q.get('full') === '1'
    const all = q.get('all') === '1' && !full
    const pageSize = full ? FULL_PAGE : PAGE
    const page = Math.max(1, Number(q.get('page')) || 1)
    const limit = all ? 5000 : pageSize
    const offset = all ? 0 : (page - 1) * pageSize
    const extra = full
      ? `, s.answers, c.whatsapp, c.city, c.industry,
         coalesce((select json_agg(json_build_object('id', u.id, 'file_name', u.file_name, 'mime_type', u.mime_type,
                                                     'size_bytes', u.size_bytes, 'kind', u.kind) order by u.created_at)
                     from uploads u where u.submission_id = s.id), '[]') as files`
      : ''

    const [list, count, stats] = await Promise.all([
      db().query(
        `select s.id, s.reference, s.project_name, s.categories, s.status, s.budget, s.urgency, s.launch_date, s.created_at,
                c.full_name as client_name, c.company_name, c.email, c.phone, c.country,
                (select count(*)::int from uploads u where u.submission_id = s.id) as file_count
                ${extra}
           from submissions s join clients c on c.id = s.client_id
           ${cond}
          order by s.created_at desc
          limit ${limit} offset ${offset}`,
        params,
      ),
      db().query<{ n: number }>(`select count(*)::int as n from submissions s join clients c on c.id = s.client_id ${cond}`, params),
      db().query<{ status: string; n: number }>('select status::text, count(*)::int as n from submissions group by status'),
    ])

    const byStatus: Record<string, number> = { all: 0 }
    for (const r of stats.rows) {
      byStatus[r.status] = r.n
      byStatus.all += r.n
    }
    json(res, 200, { rows: list.rows, total: count.rows[0].n, pageSize, stats: byStatus })
  },
})
