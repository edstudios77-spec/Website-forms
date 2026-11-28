// Integration tests. Needs a disposable PostgreSQL database:
//   TEST_DATABASE_URL=postgres://... npm test
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'

import { parseCsv, toCsv } from '../server/services/csv.js'
import { rulesExtract, rulesPlan } from '../server/services/intelligence.js'
import { normalisePhone } from '../server/services/phone.js'
import { checkWebsite } from '../server/services/website.js'

describe('phone numbers (Ghana)', () => {
  test('formats local and international numbers', () => {
    assert.equal(normalisePhone('024 412 3456').e164, '233244123456')
    assert.equal(normalisePhone('+233 24 412 3456').e164, '233244123456')
    assert.equal(normalisePhone('00233244123456').e164, '233244123456')
    assert.equal(normalisePhone('244123456').e164, '233244123456')
    assert.equal(normalisePhone('0302 123 456').whatsapp, false) // landline
    assert.equal(normalisePhone('0554 123 456').whatsapp, true)
    assert.equal(normalisePhone('12345'), null)
  })
})

describe('csv', () => {
  test('round-trips quotes, commas and newlines and neutralises formulas', () => {
    const rows = parseCsv('a,b\n"x, y","say ""hi""\nthere"\n')
    assert.deepEqual(rows, [['a', 'b'], ['x, y', 'say "hi"\nthere']])
    const out = toCsv([{ label: 'v', get: (r) => r }], ['=SUM(A1)'])
    assert.match(out, /"'=SUM\(A1\)"/)
  })
})

describe('rules engine never invents data', () => {
  test('extracts only what is in the text', () => {
    const x = rulesExtract('Nice shoes for sale\nLocation: Osu, Accra\nCall 0244 123 456')
    assert.equal(x.phone, '0244 123 456')
    assert.equal(x.location, 'Osu, Accra')
    assert.equal(x.email, '')
    assert.equal(x.website, '')
  })
  test('opportunity plan reads filters', () => {
    const p = rulesPlan('Find restaurants in East Legon that do not appear to have websites and have publicly listed phone numbers.')
    assert.equal(p.require_no_website, true)
    assert.equal(p.require_phone, true)
    assert.match(p.searches[0], /restaurants in east legon/)
  })
})

describe('website checker safety', () => {
  test('refuses private network addresses', async () => {
    const r = await checkWebsite('http://127.0.0.1:3000')
    assert.equal(r.status, 'inaccessible')
    assert.match(r.note, /private network/)
  })
  test('flags social pages as needing review', async () => {
    const r = await checkWebsite('https://www.facebook.com/somebusiness')
    assert.equal(r.status, 'needs_review')
  })
})

// ---------------------------------------------------------------------------------
const DB = process.env.TEST_DATABASE_URL
describe('API', { skip: !DB && 'set TEST_DATABASE_URL to run API tests' }, () => {
  let base
  let server
  let cookie = ''
  const call = async (method, path, body, { csrf = true } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(csrf ? { 'x-requested-with': 'fetch' } : {}), cookie },
      body: body ? JSON.stringify(body) : undefined,
    })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0]
    const text = await res.text()
    let data
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
    return { status: res.status, data }
  }

  before(async () => {
    process.env.DATABASE_URL = DB
    process.env.APP_USERNAME = 'tester'
    const { hashPassword } = await import('../server/auth.js')
    process.env.APP_PASSWORD_HASH = await hashPassword('test-password')
    const { config } = await import('../server/config.js')
    Object.assign(config, { databaseUrl: DB, auth: { username: 'tester', passwordHash: process.env.APP_PASSWORD_HASH } })
    config.google.key = ''
    config.gemini.key = ''
    const { db } = await import('../server/db.js')
    await db.ping()
    await db.query('truncate leads, lead_activity, search_history, users, user_sessions, auth_attempts, api_usage cascade')
    await db.query('insert into users (username, display_name, password_hash) values ($1, $1, $2)', ['tester', process.env.APP_PASSWORD_HASH])
    const app = (await import('../server/app.js')).default
    await new Promise((resolve) => {
      server = app.listen(0, resolve)
    })
    base = `http://127.0.0.1:${server.address().port}/api`
  })
  after(() => server?.close())

  test('requires sign-in and CSRF header', async () => {
    assert.equal((await call('GET', '/leads')).status, 401)
    assert.equal((await call('POST', '/auth/login', { username: 'tester', password: 'test-password' }, { csrf: false })).status, 403)
    assert.equal((await call('POST', '/auth/login', { username: 'tester', password: 'wrong' })).status, 401)
    assert.equal((await call('POST', '/auth/login', { username: 'TESTER', password: 'test-password' })).status, 200)
    assert.equal((await call('GET', '/leads')).status, 200)
    assert.equal((await call('POST', '/leads', { name: 'X' }, { csrf: false })).status, 403)
  })

  test('demo Google search returns only labelled sample data', async () => {
    const r = await call('POST', '/discovery/google/search', { textQuery: 'hair salons in Madina' })
    assert.equal(r.status, 200)
    assert.equal(r.data.demo, true)
    assert.ok(r.data.results.length > 0)
    assert.ok(r.data.results.every((x) => x.is_sample && x.name.endsWith('(Sample)')))
    const saved = await call('POST', '/discovery/google/save', { results: r.data.results, saved: true })
    assert.equal(saved.status, 200)
    const lead = saved.data.items[0].lead
    assert.equal(lead.is_sample, true)
    assert.equal(lead.whatsapp_url, null, 'no WhatsApp for sample data')
    assert.equal(lead.website_status, 'no_website_found')
    assert.equal(lead.website_confidence, 'low')
    // Analytics exclude sample data by default.
    const a = await call('GET', '/analytics')
    assert.equal(a.data.totals.total, 0)
    assert.ok(a.data.sample_count > 0)
  })

  test('manual lead, duplicate detection and merge', async () => {
    const a = await call('POST', '/leads', { name: 'Ama Bakery', phone: '024 412 3456', city: 'Accra' })
    assert.equal(a.status, 201)
    assert.equal(a.data.lead.phone_e164, '233244123456')
    assert.equal(a.data.lead.whatsapp_url, 'https://wa.me/233244123456')
    const dup = await call('POST', '/leads', { name: 'Ama Bakery Ltd', phone: '+233 24 412 3456', email: 'hello@ama.com' })
    assert.equal(dup.data.duplicate, true)
    assert.equal(dup.data.matchedBy, 'phone number')
    assert.equal(dup.data.lead.email, 'hello@ama.com', 'missing fields filled in')
    const b = await call('POST', '/leads', { name: 'Ama  Bakery', city: 'accra', notes: 'second record' })
    assert.equal(b.data.duplicate, true, 'name + city match')
    const c = await call('POST', '/leads', { name: 'AmaBakery', city: 'Accra', phone: '0501112222' })
    assert.equal(c.data.duplicate, false)
    const d = await call('GET', '/leads/duplicates')
    assert.ok(d.data.pairs.length >= 1)
    const m = await call('POST', '/leads/merge', { keepId: a.data.lead.id, removeId: c.data.lead.id })
    assert.equal(m.status, 200)
    assert.equal((await call('GET', `/leads/${c.data.lead.id}`)).status, 404)
  })

  test('jiji import validates the listing URL and keeps the source link', async () => {
    const bad = await call('POST', '/jiji/import', { jiji_url: 'https://example.com/x', name: 'Y' })
    assert.equal(bad.status, 400)
    const ok = await call('POST', '/jiji/import', { jiji_url: 'jiji.com.gh/accra/furniture/sofa-sets-abc123.html?utm_source=x', name: 'Sofa World', phone: '0201234567' })
    assert.equal(ok.status, 200)
    assert.equal(ok.data.lead.source, 'jiji')
    assert.equal(ok.data.lead.jiji_url, 'https://jiji.com.gh/accra/furniture/sofa-sets-abc123.html')
    const csv = await call('POST', '/jiji/import-csv', { csv: 'name,phone,city\nTema Tiles,0277000000,Tema\n,,\n' })
    assert.equal(csv.data.created, 1)
  })

  test('CRM updates persist and are logged', async () => {
    const { data } = await call('POST', '/leads', { name: 'Kofi Prints', phone: '0559998888', city: 'Kumasi' })
    const id = data.lead.id
    await call('PATCH', `/leads/${id}`, { crm_status: 'interested', next_follow_up: '2030-01-05', notes: 'Wants e-commerce' })
    const r = await call('GET', `/leads/${id}`)
    assert.equal(r.data.lead.crm_status, 'interested')
    assert.equal(String(r.data.lead.next_follow_up).slice(0, 10), '2030-01-05')
    assert.ok(r.data.activity.some((a) => a.type === 'status'))
    assert.equal((await call('PATCH', `/leads/${id}`, { crm_status: 'bogus' })).status, 400)
  })

  test('outreach log marks lead contacted', async () => {
    const { data } = await call('POST', '/leads', { name: 'Akosua Salon', phone: '0541112233' })
    const r = await call('POST', '/outreach/log', { leadId: data.lead.id, message: 'Hello!', next_follow_up: '2030-02-01' })
    assert.equal(r.data.lead.crm_status, 'contacted')
    assert.ok(r.data.lead.last_contacted_at)
    const t = await call('GET', '/outreach/templates')
    assert.ok(t.data.templates.some((x) => x.body.includes('Baiden Creatives')))
  })

  test('website check without URL never claims "verified no website"', async () => {
    const { data } = await call('POST', '/leads', { name: 'No Site Shop' })
    const r = await call('POST', '/website/check', { ids: [data.lead.id] })
    assert.equal(r.data.results[0].website_verified, false)
    assert.equal(r.data.results[0].website_confidence, 'low')
  })

  test('rules-based analysis and opportunity finder work without Gemini', async () => {
    const { data } = await call('GET', '/leads?pageSize=5')
    const r = await call('POST', '/ai/analyze', { ids: data.rows.map((x) => x.id) })
    assert.equal(r.data.engine, 'rules')
    assert.ok(r.data.results.every((x) => Number.isInteger(x.priority_score)))
    const o = await call('POST', '/ai/opportunity', { request: 'restaurants in East Legon without websites with phone numbers' })
    assert.equal(o.status, 200)
    assert.ok(o.data.results.every((x) => !x.website && x.phone))
  })

  test('CSV export', async () => {
    const res = await fetch(`${base}/leads/export.csv`, { headers: { cookie } })
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type'), /text\/csv/)
    const text = await res.text()
    assert.match(text, /Business name,Category,Phone/)
    assert.match(text, /Kofi Prints/)
  })
})
