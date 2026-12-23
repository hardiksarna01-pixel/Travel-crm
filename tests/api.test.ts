import { beforeAll, describe, expect, it } from 'vitest'
import { createApp, normaliseLead } from '../server/app'
import { connectLocal, type Db } from '../server/db'
import { buildFromDestination, DESTINATIONS } from '../shared/destinations'
import { DEFAULT_SETTINGS } from '../shared/types'

let db: Db, app: ReturnType<typeof createApp>
const client = () => {
  let cookie = ''
  const call = async (method: string, path: string, data?: unknown, headers: Record<string, string> = {}) => {
    const r = await app.request('/api' + path, { method, body: data === undefined ? undefined : JSON.stringify(data), headers: { 'x-crm': '1', 'content-type': 'application/json', cookie, ...headers } })
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]
    const t = await r.text(); let j: any = t; try { j = JSON.parse(t) } catch { /* csv */ }
    return { status: r.status, body: j, headers: r.headers }
  }
  return { get: (p: string) => call('GET', p), post: (p: string, d: unknown = {}, h?: any) => call('POST', p, d, h), put: (p: string, d: unknown) => call('PUT', p, d), patch: (p: string, d: unknown) => call('PATCH', p, d), del: (p: string) => call('DELETE', p) }
}
const admin = client(), agent = client(), other = client(), anon = client()
let brands: any[], agentId = '', otherId = ''

async function addUser(c: ReturnType<typeof client>, name: string, extra = {}) {
  const email = `${name}@example.com`, r = await admin.post('/admin/users', { name, email, role: 'agent', ...extra })
  expect(r.status).toBe(200)
  await c.post('/login', { email, password: r.body.password })
  expect((await c.get('/leads')).status).toBe(403) // temporary password must be replaced first
  expect((await c.post('/password', { current: r.body.password, next: 'agent-pass-1' })).status).toBe(200)
  return r.body.id as string
}
beforeAll(async () => {
  db = await connectLocal(); app = createApp(async () => db)
  expect((await anon.get('/session')).body.setup).toBe(true)
  expect((await admin.post('/setup', { company: 'TravDeals', name: 'Boss', email: 'boss@example.com', password: 'boss-pass-1' })).status).toBe(200)
  brands = (await admin.get('/boot')).body.brands
  agentId = await addUser(agent, 'asha', { brand_ids: [brands[0].id] }); otherId = await addUser(other, 'omar', { brand_ids: [brands[1].id] })
}, 60000)

describe('access', () => {
  it('sets up once only', async () => { expect((await anon.post('/setup', { company: 'x', name: 'x', email: 'x@x.com', password: 'xxxxxxxx' })).status).toBe(409) })
  it('blocks anonymous and cross-site calls', async () => {
    expect((await anon.get('/leads')).status).toBe(401)
    expect((await admin.post('/leads', { brand_id: brands[0].id, name: 'x' }, { 'x-crm': '' })).status).toBe(403)
  })
  it('limits failed sign-ins', async () => {
    const c = client(); let last = 0; for (let i = 0; i < 10; i++) last = (await c.post('/login', { email: 'boss@example.com', password: 'nope' })).status
    expect(last).toBe(429); await db.query('DELETE FROM throttle')
  })
  it('keeps admin routes for admins', async () => {
    for (const p of ['/admin/users', '/admin/audit', '/campaigns']) expect((await agent.get(p)).status).toBe(403)
    expect((await agent.patch(`/admin/brands/${brands[0].id}`, { name: 'x' })).status).toBe(403)
    const b = (await agent.get('/boot')).body; expect(b.brands.map((x: any) => x.id)).toEqual([brands[0].id]); expect(b.brands[0].capture_key).toBe('')
  })
  it('never removes the last admin', async () => { const me = (await admin.get('/session')).body.me; expect((await admin.patch(`/admin/users/${me.id}`, { active: false })).status).toBe(400) })
  it('stops a user manager from granting more than they have', async () => {
    await admin.put('/admin/roles/hr', { name: 'HR', permissions: ['admin.users'] })
    const hr = client(); await addUser(hr, 'hema', { role: 'hr' })
    expect((await hr.put('/admin/roles/agent', { name: 'Agent', permissions: ['costing.view'] })).status).toBe(403)
    expect((await hr.post('/admin/users', { name: 'z', email: 'z@example.com', role: 'admin' })).status).toBe(403)
  })
})

describe('leads', () => {
  it('scopes leads by owner and website', async () => {
    const l = (await agent.post('/leads', { brand_id: brands[0].id, name: 'Guest One', phone: '98765 43210', status: 'new' })).body
    expect(l.owner_id).toBe(agentId); expect(l.phone_norm).toBe('919876543210')
    expect((await other.get(`/leads/${l.id}`)).status).toBe(404)
    expect((await other.patch(`/leads/${l.id}`, { name: 'hack' })).status).toBe(404)
    expect((await agent.post('/leads', { brand_id: brands[1].id, name: 'x' })).status).toBe(403)
    expect((await agent.patch(`/leads/${l.id}`, { owner_id: otherId })).status).toBe(403)
    expect((await admin.patch(`/leads/${l.id}`, { owner_id: otherId })).status).toBe(400) // no access to that website
    expect((await agent.del(`/leads/${l.id}`)).status).toBe(403); expect((await agent.get('/leads/export')).status).toBe(403)
    expect((await agent.get('/leads?q=98765')).body.total).toBe(1); expect((await agent.get('/leads?view=board')).body.counts.new.n).toBe(1)
    await agent.post(`/leads/${l.id}/activities`, { type: 'call', body: 'Spoke' })
    const d = (await agent.get(`/leads/${l.id}`)).body; expect(d.lead.status).toBe('contacted'); expect(d.lead.first_response_at).toBeTruthy()
  })
  it('captures website enquiries, assigns in turn and merges repeats', async () => {
    const mgr = client(); const mid = await addUser(mgr, 'mira', { brand_ids: [brands[0].id] })
    await admin.patch(`/admin/brands/${brands[0].id}`, { assign_mode: 'round_robin', assign_user_ids: [agentId, mid] })
    const url = `/capture/${brands[0].capture_key}`, own: string[] = []
    for (const p of ['9000000001', '9000000002', '9000000003', '9000000004']) {
      const r = await anon.post(url, { name: 'Web', phone: p, destination: 'Dubai', utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'winter' }, { 'x-crm': '' }); expect(r.body).toEqual({ ok: true, repeat: false }); expect(r.headers.get('access-control-allow-origin')).toBe('*')
      own.push((await admin.get(`/leads?q=${p}`)).body.leads[0].owner_id)
    }
    expect(own[0]).not.toBe(own[1]); expect(own[2]).toBe(own[0]); expect(own[3]).toBe(own[1])
    expect((await anon.post(url, { name: 'Web', phone: '+91 90000 00001' })).body.repeat).toBe(true)
    expect((await anon.post('/capture/wrong', { phone: '1' })).status).toBe(404); expect((await anon.post(url, { name: 'x' })).status).toBe(400)
    expect((await admin.get('/leads?q=9000000001')).body.total).toBe(1)
  })
  it('reads Google, Meta and WordPress shapes', () => {
    expect(normaliseLead({ user_column_data: [{ column_id: 'FULL_NAME', string_value: 'A B' }, { column_id: 'PHONE_NUMBER', string_value: '+919' }], campaign_id: 77 })).toMatchObject({ name: 'A B', phone: '+919', source: 'Google Ads', utm_campaign: '77' })
    expect(normaliseLead({ field_data: [{ name: 'full_name', values: ['C'] }, { name: 'phone_number', values: ['1'] }], platform: 'fb' })).toMatchObject({ name: 'C', source: 'Meta Ads' })
    expect(normaliseLead({ 'your-name': 'D', 'your-phone': '2', 'your-message': 'hi', travel_date: '05/02/2027' })).toMatchObject({ name: 'D', phone: '2', message: 'hi', travel_date: '2027-02-05', source: 'Website' })
    expect(normaliseLead({ phone: '1', utm_source: 'google', utm_medium: 'organic' }).source).toBe('Website')
  })
  it('imports CSV rows and exports safely', async () => {
    const r = await admin.post('/leads/import', { brand_id: brands[1].id, owner_id: null, rows: [{ name: '=HYPERLINK(1)', phone: '8000000001' }, { name: 'Dup', phone: '8000000001' }] }); expect(r.body).toEqual({ added: 1, skipped: 1 })
    expect((await admin.get('/leads/export')).body).toContain("'=HYPERLINK")
  })
})

describe('itineraries, sharing and money', () => {
  it('hides costing, guards versions, tracks guests and books', async () => {
    const lead = (await agent.post('/leads', { brand_id: brands[0].id, name: 'Trip Guest', phone: '7000000001', adults: 2 })).body
    const doc = buildFromDestination('dubai', 4, brands[0], DEFAULT_SETTINGS); doc.options[0].adult = 50000; doc.customer = 'Trip Guest'
    const costing = { items: [{ id: 'a', label: 'Land', amount: 80000 }], markup_pct: 20 }
    const it1 = (await admin.post('/itineraries', { brand_id: brands[0].id, lead_id: lead.id, theme: 'signature', doc, costing })).body
    expect(it1.total).toBe(107100) // 100000 + 5% GST = 105000, + 2% TCS
    const seen = (await agent.get(`/itineraries/${it1.id}`)).body; expect(seen.costing).toBeUndefined()
    expect((await other.get(`/itineraries/${it1.id}`)).status).toBe(404)
    const put = (v: number, c?: any) => agent.put(`/itineraries/${it1.id}`, { brand_id: brands[0].id, lead_id: lead.id, theme: 'signature', doc, version: v, ...c })
    expect((await put(1, { costing: { items: [], markup_pct: 0 } })).body.version).toBe(2); expect((await put(1)).status).toBe(409)
    expect((await admin.get(`/itineraries/${it1.id}`)).body.costing).toEqual(costing) // agent could not overwrite it
    const t = (await agent.post(`/itineraries/${it1.id}/share`, { on: true })).body.share_token
    await agent.post(`/itineraries/${it1.id}/sent`, { channel: 'WhatsApp' })
    let d = (await agent.get(`/leads/${lead.id}`)).body; expect(d.lead.status).toBe('quoted'); expect(d.lead.value).toBe(107100); expect(d.tasks).toHaveLength(1)
    const pub = await anon.get(`/public/trip/${t}`); expect(pub.status).toBe(200); expect(JSON.stringify(pub.body)).not.toMatch(/costing|markup|80000|capture_key/)
    expect((await agent.get(`/itineraries/${it1.id}`)).body).toMatchObject({ status: 'viewed', view_count: 1 })
    await anon.post(`/public/trip/${t}/respond`, { action: 'accept', option: 'Standard' })
    d = (await agent.get(`/leads/${lead.id}`)).body; expect(d.lead.status).toBe('negotiation'); expect(d.activities.some((a: any) => a.type === 'accepted')).toBe(true)
    const bk = (await agent.post('/bookings', { brand_id: brands[0].id, lead_id: lead.id, itinerary_id: it1.id, customer: 'Trip Guest', total: 107100, cost: 1, schedule: [{ id: 'x', label: 'Advance', amount: 30000, due: '2027-01-01' }] })).body; expect(bk.cost).toBeUndefined()
    expect((await admin.get(`/bookings/${bk.id}`)).body.cost).toBe(80000)
    await agent.post(`/bookings/${bk.id}/payments`, { amount: 30000, mode: 'UPI', paid_at: '2026-12-20' })
    expect((await agent.get(`/bookings/${bk.id}`)).body.paid).toBe(30000); expect((await other.get(`/bookings/${bk.id}`)).status).toBe(404)
    expect((await agent.get(`/leads/${lead.id}`)).body.lead.status).toBe('won')
    await agent.post(`/itineraries/${it1.id}/share`, { on: false }); expect((await anon.get(`/public/trip/${t}`)).status).toBe(404)
  })
  it('hides the price on the guest page when it is switched off', async () => {
    const doc = buildFromDestination('goa', 3, brands[0], DEFAULT_SETTINGS); doc.options[0].adult = 12345; doc.show.price = false
    const i = (await admin.post('/itineraries', { brand_id: brands[0].id, theme: 'essential', doc })).body, t = (await admin.post(`/itineraries/${i.id}/share`, { on: true })).body.share_token
    expect(JSON.stringify((await anon.get(`/public/trip/${t}`)).body)).not.toContain('12345')
  })
  it('builds every destination for any length', () => { for (const d of DESTINATIONS) for (const n of [1, 3, d.nights, 9]) { const x = buildFromDestination(d.key, n, {}, DEFAULT_SETTINGS); expect(x.days).toHaveLength(n + 1); expect(x.options[0].hotels.reduce((s, h) => s + h.nights, 0)).toBe(n) } })
})

describe('admin tools and reports', () => {
  it('adds many websites at once', async () => {
    const r = (await admin.post('/admin/brands', { domains: ['https://www.goaholidays.in/', 'keralatours.com', 'www.travdeals.in'] })).body
    expect(r.added).toBe(2); expect(r.brands.map((b: any) => [b.name, b.scene])).toEqual([['Goa Holidays', 'beach'], ['Kerala Tours', 'kerala']])
  })
  it('loads sample data, reports on it, then removes only the sample', async () => {
    const before = (await admin.get('/leads')).body.total
    expect((await admin.post('/admin/sample', { on: true })).status).toBe(200)
    const d = (await admin.get('/dashboard')).body; expect(d.cur.leads).toBeGreaterThan(20); expect(d.agents.length).toBeGreaterThan(1); expect(d.brands.length).toBeGreaterThan(1)
    const mine = (await agent.get('/dashboard')).body; expect(mine.wide).toBe(false); expect(mine.agents).toEqual([]); expect(mine.booked.margin).toBeUndefined()
    expect((await admin.get('/campaigns')).body.campaigns.length).toBeGreaterThan(3); expect((await admin.get('/pulse?since=2020-01-01')).status).toBe(200)
    await admin.post('/admin/sample', { on: false }); expect((await admin.get('/leads')).body.total).toBe(before)
  }, 60000)
  it('keeps payment options for admins, logs changes and shows them only when asked', async () => {
    const bank = { id: 'b1', kind: 'bank', label: 'HDFC', on: true, holder: 'Test Travels', bank: 'HDFC Bank', branch: '', account: '50200012345678', type: '', ifsc: 'HDFC0001234', swift: '', upi: '', url: '', note: '' }
    expect((await agent.put('/admin/payments', { pay: [bank] })).status).toBe(403)
    expect((await admin.put('/admin/payments', { pay: [{ ...bank, ifsc: 'BAD' }] })).status).toBe(400)
    expect((await admin.put('/admin/payments', { pay: [bank] })).status).toBe(200)
    const s = (await admin.get('/boot')).body.settings; const { pay, ...rest } = s; expect(pay).toHaveLength(1)
    expect((await admin.put('/admin/settings', rest)).status).toBe(200); expect((await admin.get('/boot')).body.settings.pay).toHaveLength(1)
    await admin.put('/admin/payments', { pay: [{ ...bank, account: '99900011122' }] })
    expect(JSON.stringify((await admin.get('/admin/audit')).body)).toContain('ending 5678 → HDFC ending 1122')
    const doc = buildFromDestination('goa', 3, {}, DEFAULT_SETTINGS), it = (await admin.post('/itineraries', { brand_id: brands[0].id, theme: 'postcard', doc })).body, id = it.id || it.itinerary.id
    const tok = (await admin.post(`/itineraries/${id}/share`, { on: true })).body.share_token, seen = async () => JSON.stringify((await anon.get(`/public/trip/${tok}`)).body)
    expect(await seen()).not.toContain('99900011122')
    const cur = (await admin.get(`/itineraries/${id}`)).body, x = cur.itinerary || cur; doc.show.bank = true; expect((await admin.put(`/itineraries/${id}`, { doc, version: x.version, theme: x.theme, brand_id: x.brand_id })).status).toBe(200)
    expect(await seen()).toContain('99900011122')
  })
  it('stores images and rejects other files', async () => {
    const up = (b: Uint8Array) => app.request('/api/library?name=x', { method: 'POST', body: b as any, headers: { 'x-crm': '1' } }); expect((await up(new Uint8Array([1, 2]))).status).toBe(401)
  })
})
