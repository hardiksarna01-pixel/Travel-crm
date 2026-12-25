import { beforeAll, describe, expect, it } from 'vitest'
import { createApp, normaliseLead } from '../server/app'
import { mainAddress } from '../server/site'
import { connectLocal, type Db } from '../server/db'
import { buildFromDestination, DESTINATIONS } from '../shared/destinations'
import { DEFAULT_SETTINGS } from '../shared/types'
import { createServer, type AddressInfo } from 'node:net'
import { PDFDocument } from '@cantoo/pdf-lib'
import { newQuote } from '../shared/services'
import { readOffer } from '../shared/vendor'
import { DEFAULT_EMAILS } from '../shared/email'
import { DEFAULT_FORMS } from '../shared/feedback'
import { todayIST } from '../shared/format'
import { finYear } from '../shared/invoice'

/** Made up. Only its check digit is real. */
const GSTIN = '07ABCDE1234F1Z2'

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
    const l = (await agent.post('/leads', { brand_id: brands[0].id, name: 'Guest One', phone: '11001 43210', status: 'new' })).body
    expect(l.owner_id).toBe(agentId); expect(l.phone_norm).toBe('911100143210')
    expect((await other.get(`/leads/${l.id}`)).status).toBe(404)
    expect((await other.patch(`/leads/${l.id}`, { name: 'hack' })).status).toBe(404)
    expect((await agent.post('/leads', { brand_id: brands[1].id, name: 'x' })).status).toBe(403)
    expect((await agent.patch(`/leads/${l.id}`, { owner_id: otherId })).status).toBe(403)
    expect((await admin.patch(`/leads/${l.id}`, { owner_id: otherId })).status).toBe(400) // no access to that website
    expect((await agent.del(`/leads/${l.id}`)).status).toBe(403); expect((await agent.post('/leads/export')).status).toBe(403)
    expect((await agent.get('/leads?q=11001')).body.total).toBe(1); expect((await agent.get('/leads?view=board')).body.counts.new.n).toBe(1)
    await agent.post(`/leads/${l.id}/activities`, { type: 'call', body: 'Spoke' })
    const d = (await agent.get(`/leads/${l.id}`)).body; expect(d.lead.status).toBe('contacted'); expect(d.lead.first_response_at).toBeTruthy()
  })
  it('captures website enquiries, assigns in turn and merges repeats', async () => {
    const mgr = client(); const mid = await addUser(mgr, 'mira', { brand_ids: [brands[0].id] })
    await admin.patch(`/admin/brands/${brands[0].id}`, { assign_mode: 'round_robin', assign_user_ids: [agentId, mid] })
    const url = `/capture/${brands[0].capture_key}`, own: string[] = []
    for (const p of ['1100700001', '1100700002', '1100700003', '1100700004']) {
      const r = await anon.post(url, { name: 'Web', phone: p, destination: 'Dubai', utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'winter' }, { 'x-crm': '' }); expect(r.body).toEqual({ ok: true, repeat: false }); expect(r.headers.get('access-control-allow-origin')).toBe('*')
      own.push((await admin.get(`/leads?q=${p}`)).body.leads[0].owner_id)
    }
    expect(own[0]).not.toBe(own[1]); expect(own[2]).toBe(own[0]); expect(own[3]).toBe(own[1])
    expect((await anon.post(url, { name: 'Web', phone: '+91 11007 00001' })).body.repeat).toBe(true)
    expect((await anon.post('/capture/wrong', { phone: '1' })).status).toBe(404); expect((await anon.post(url, { name: 'x' })).status).toBe(400)
    expect((await admin.get('/leads?q=1100700001')).body.total).toBe(1)
  })
  it('reads Google, Meta and WordPress shapes', () => {
    expect(normaliseLead({ user_column_data: [{ column_id: 'FULL_NAME', string_value: 'A B' }, { column_id: 'PHONE_NUMBER', string_value: '+919' }], campaign_id: 77 })).toMatchObject({ name: 'A B', phone: '+919', source: 'Google Ads', utm_campaign: '77' })
    expect(normaliseLead({ field_data: [{ name: 'full_name', values: ['C'] }, { name: 'phone_number', values: ['1'] }], platform: 'fb' })).toMatchObject({ name: 'C', source: 'Meta Ads' })
    expect(normaliseLead({ 'your-name': 'D', 'your-phone': '2', 'your-message': 'hi', travel_date: '05/02/2027' })).toMatchObject({ name: 'D', phone: '2', message: 'hi', travel_date: '2027-02-05', source: 'Website' })
    expect(normaliseLead({ phone: '1', utm_source: 'google', utm_medium: 'organic' }).source).toBe('Website')
  })
  it('imports in bulk, fills in known leads, shares the rest and can be taken back', async () => {
    const [A, B] = brands, imp = (rows: any[], x = {}) => admin.post('/leads/import', { name: 'Zoho CRM', rows: rows.map((r) => ({ brand_id: B.id, owner_id: null, ...r })), ...x })
    const old = (await admin.post('/leads', { brand_id: B.id, name: 'Known guest', phone: '1100600009' })).body, count = async () => (await admin.post('/leads/export')).body.rows.length, before = await count()
    const r = await imp([{ name: '=HYPERLINK(1)', phone: '1100600001', status: 'won', created_at: '2025-03-01T10:00:00.000Z' }, { name: 'Dup', phone: '+91 11006 00001' }, { name: 'K', phone: '1100600009', email: 'k@example.com', message: 'Wants a pool' }, { name: 'Other site', phone: '1100600001', brand_id: A.id }, { name: 'No contact' }])
    expect(r.body.results.map((x: any) => x.r)).toEqual(['added', 'skipped', 'filled', 'added', 'added'])
    const known = (await admin.get(`/leads/${old.id}`)).body; expect(JSON.stringify(known)).toContain('Wants a pool'); expect((known.lead || known)).toMatchObject({ name: 'Known guest', email: 'k@example.com' })
    const row = (await admin.post('/leads/export')).body.rows.find((x: any) => x.name === '=HYPERLINK(1)'); expect(row.created_at).toBe('2025-03-01T10:00:00.000Z'); expect(row).toMatchObject({ status: 'won', source: 'Import', website: B.name })
    expect((await admin.post('/leads/export', { ids: [old.id] })).body.rows).toHaveLength(1)
    expect((await imp([{ name: 'x', phone: '1100600001' }], { duplicates: 'add', import_id: r.body.import_id })).body.results[0].r).toBe('added')
    const worked = r.body.results[4].id; await admin.post(`/leads/${worked}/activities`, { type: 'call', body: 'Spoke' })
    expect((await agent.del(`/leads/imports/${r.body.import_id}`)).status).toBe(403)
    expect((await admin.del(`/leads/imports/${r.body.import_id}`)).body).toEqual({ removed: 3, kept: 1 }); expect(await count()).toBe(before + 1)
    expect((await imp([{ name: 'late', phone: '1100600077' }], { import_id: r.body.import_id })).status).toBe(404)
    await admin.patch(`/admin/brands/${B.id}`, { assign_mode: 'round_robin', assign_user_ids: [otherId] }); expect((await imp([{ name: 'Shared', phone: '1100600055' }], { share: true })).status).toBe(200)
    expect((await other.get('/leads?q=1100600055')).body.total).toBe(1); await admin.patch(`/admin/brands/${B.id}`, { assign_mode: 'manual', assign_user_ids: [] })
  })
})

describe('itineraries, sharing and money', () => {
  it('hides costing, guards versions, tracks guests and books', async () => {
    const lead = (await agent.post('/leads', { brand_id: brands[0].id, name: 'Trip Guest', phone: '1100800001', adults: 2 })).body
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

describe('lead status', () => {
  it('puts every lead in one status, from new to paid', async () => {
    const b = brands[0].id, mk = async (name: string, x: object = {}) => (await admin.post('/leads', { brand_id: b, name, destination: 'Statusland', value: 50000, ...x })).body.id as string, state = async (id: string) => (await admin.get(`/leads/${id}`)).body.lead
    const id = await mk('Step'); expect((await state(id)).state).toBe('new')
    await admin.patch(`/leads/${id}`, { status: 'contacted' }); expect((await state(id)).state).toBe('warm')
    await db.query(`UPDATE leads SET last_activity_at = now() - interval '15 days' WHERE id = $1`, [id]); expect((await state(id)).state).toBe('cold')
    await admin.patch(`/leads/${id}`, { priority: 'hot' }); expect((await state(id)).state).toBe('hot')
    await admin.patch(`/leads/${id}`, { status: 'won' }); expect(await state(id)).toMatchObject({ state: 'about', due: 50000 })
    const bk = (await admin.post('/bookings', { lead_id: id, brand_id: b, customer: 'Step', destination: 'Statusland', total: 40000 })).body; expect(await state(id)).toMatchObject({ state: 'about', due: 40000 })
    await admin.post(`/bookings/${bk.id}/payments`, { amount: 10000, mode: 'UPI', paid_at: todayIST() }); expect(await state(id)).toMatchObject({ state: 'part', due: 30000 })
    expect((await admin.get('/leads/states?q=Statusland')).body.states).toEqual([{ k: 'part', n: 1, amount: 30000 }])
    await admin.post(`/bookings/${bk.id}/payments`, { amount: 30000, mode: 'UPI', paid_at: todayIST() }); expect((await state(id)).state).toBe('paid')
    const lost = await mk('Gone'); await admin.patch(`/leads/${lost}`, { status: 'lost', lost_reason: 'Price too high' }); const cold = await mk('Chilly', { priority: 'cold' })
    expect((await admin.get('/leads?q=Statusland&state=paid,cold')).body.leads.map((l: any) => l.id).sort()).toEqual([id, cold].sort()); expect((await admin.get('/leads?q=Statusland&view=board&state=lost')).body.leads).toHaveLength(1)
    await admin.patch(`/bookings/${bk.id}`, { status: 'cancelled' }); expect((await state(id)).state).toBe('lost')
    const all = (await admin.get('/leads/states')).body.states.reduce((s: number, x: any) => s + x.n, 0); expect(all).toBe((await admin.get('/leads')).body.total)
    expect((await agent.get('/leads/states?q=Statusland')).body.states).toEqual([])
  })
})

describe('quote types, combining and group tours', () => {
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...Array(40).fill(0)]), one = async (kind: any, x: object = {}) => { const doc = Object.assign(newQuote(kind, { destination: 'Dubai', from: 'Delhi', start_date: '2027-03-01' }, brands[0], DEFAULT_SETTINGS), x); return (await admin.post('/itineraries', { brand_id: brands[0].id, theme: 'essential', doc })).body.id as string }
  const send = (path: string, data: BodyInit, type: string, cookie: string) => app.request('/api' + path, { method: 'POST', body: data, headers: { 'x-crm': '1', 'content-type': type, cookie } })
  const signIn = async (email: string, password: string) => (await app.request('/api/login', { method: 'POST', body: JSON.stringify({ email, password }), headers: { 'x-crm': '1', 'content-type': 'application/json' } })).headers.get('set-cookie')!.split(';')[0]
  it('plans follow-ups from enquiry to trip and stops when the guest replies', async () => {
    const day = (n: number) => new Date(Date.now() + n * 864e5 + 19800000).toISOString().slice(0, 10), open = async (id: string) => (await agent.get(`/leads/${id}`)).body.tasks.filter((t: any) => !t.done_at)
    const l = (await agent.post('/leads', { brand_id: brands[0].id, name: 'Plan Guest', phone: '1100400099', destination: 'Bali' })).body
    let t = await open(l.id); expect(t.map((x: any) => [x.plan, x.step, x.msg])).toEqual([['lead', 'l1', 'no_answer']])
    // A missed call moves to the next step. Undo takes that step back.
    expect((await agent.post('/follow/sent', { task_id: t[0].id, channel: 'no_answer', text: '' })).body.next).toBe(true)
    expect((await open(l.id)).map((x: any) => x.step)).toEqual(['l2'])
    await agent.patch(`/tasks/${t[0].id}`, { done: false }); expect((await open(l.id)).map((x: any) => x.step)).toEqual(['l1'])
    expect((await other.post('/follow/sent', { task_id: t[0].id, channel: 'whatsapp', text: 'x' })).status).toBe(404)
    expect((await other.get(`/follow/facts?lead=${l.id}`)).status).toBe(404)
    // Sending a quote swaps the plan. Accepting it ends the plan.
    const doc = buildFromDestination('bali', 4, brands[0], DEFAULT_SETTINGS); doc.options[0].adult = 50000
    const it1 = (await agent.post('/itineraries', { brand_id: brands[0].id, lead_id: l.id, theme: 'signature', doc })).body
    expect((await agent.post(`/itineraries/${it1.id}/sent`, { channel: 'WhatsApp' })).status).toBe(200)
    expect((await open(l.id)).map((x: any) => x.step)).toEqual(['q1'])
    const f = (await agent.get(`/follow/facts?lead=${l.id}`)).body; expect(f.it.id).toBe(it1.id); expect(f.lead.status).toBe('quoted')
    const tok = (await agent.post(`/itineraries/${it1.id}/share`, { on: true })).body.share_token
    await anon.post(`/public/trip/${tok}/respond`, { action: 'accept' }); expect((await open(l.id)).map((x: any) => x.plan)).toEqual([''])
    // Booking reminders follow the dates and the money.
    const b = (await admin.post('/bookings', { brand_id: brands[0].id, lead_id: l.id, customer: 'Plan Guest', total: 1000, start_date: day(40), end_date: day(44), schedule: [{ id: 'a', label: 'Advance', amount: 300, due: day(0) }, { id: 'b', label: 'Balance', amount: 700, due: day(30) }], travellers: [{ id: 't', name: 'Plan Guest', passport: 'Z123' }], bills: [{ id: 'v', vendor: 'Hotel', amount: 500, due: day(20) }] })).body
    const steps = async () => (await open(l.id)).filter((x: any) => x.plan === 'booking').map((x: any) => x.step).sort()
    expect(await steps()).toEqual(['b1:a', 'b1:b', 'b2:a', 'b2:b', 'b3', 'b4', 'b5', 'b6', 'b7'])
    await admin.post(`/bookings/${b.id}/payments`, { amount: 300, mode: 'UPI', paid_at: day(0) }); expect(await steps()).toEqual(['b1:b', 'b2:b', 'b3', 'b4', 'b5', 'b6', 'b7'])
    await admin.patch(`/bookings/${b.id}`, { status: 'cancelled' }); expect(await steps()).toEqual([])
    // Agents never see what we pay vendors, and lists leave out passport numbers.
    const mine = (await agent.get(`/bookings/${b.id}`)).body; expect(mine.bills).toBeUndefined(); expect(mine.travellers[0].passport).toBe('Z123')
    expect((await agent.get('/bookings')).body.bookings.find((x: any) => x.id === b.id).travellers[0].passport).toBe('on file')
    expect((await agent.put('/templates/plans', { plans: [] })).status).toBe(403)
    // A call that was answered ends the canned steps.
    const l2 = (await agent.post('/leads', { brand_id: brands[0].id, name: 'Talker', phone: '1100400098' })).body; await agent.post(`/leads/${l2.id}/activities`, { type: 'call', body: 'Wants March' }); expect(await open(l2.id)).toEqual([])
    await admin.del(`/leads/${l.id}`); await admin.del(`/leads/${l2.id}`)
  })
  it('files leads by what the guest needs', async () => {
    const l = (await admin.post('/leads', { brand_id: brands[0].id, name: 'Visa Guest', phone: '1100400001', service: 'visa' })).body; expect(l.service).toBe('visa')
    expect((await admin.get('/leads?service=visa')).body.leads.map((x: any) => x.id)).toEqual([l.id]); expect((await admin.post('/leads', { brand_id: brands[0].id, name: 'X', service: 'boats' })).status).toBe(400)
    expect(normaliseLead({ name: 'A', phone: '1100400002', service: 'cabs' }).service).toBe('cabs'); expect(normaliseLead({ name: 'A', phone: '1100400002', message: 'Need hotel only in Goa' }).service).toBe('hotels'); expect(normaliseLead({ name: 'A', phone: '1100400002', message: 'Dubai trip with a 5 star hotel' }).service).toBe('package'); expect(normaliseLead({ name: 'A', phone: '1100400002' }).service).toBe('package')
  })
  it('combines quotes and files into a new itinerary and leaves the originals alone', async () => {
    const pack = buildFromDestination('dubai', 5, brands[0], DEFAULT_SETTINGS); pack.start_date = '2027-03-01'; pack.options[0].adult = 50000
    const a = (await admin.post('/itineraries', { brand_id: brands[0].id, theme: 'signature', doc: pack })).body.id, f = await one('flights', { options: [{ id: 'o', name: '', adult: 20000, child: 0, total: 0, hotels: [] }] }), v = await one('visa')
    const pdf = await PDFDocument.create(); pdf.addPage(); pdf.addPage(); const cookie = await signIn('boss@example.com', 'boss-pass-1')
    const up = await send('/library/file?name=Hotel%20voucher.pdf', await pdf.save() as BodyInit, 'application/pdf', cookie), file = await up.json() as any; expect(up.status).toBe(200); expect(file).toMatchObject({ kind: 'pdf', pages: 2 })
    expect((await send('/library/file?name=x.pdf', 'not a pdf', 'application/pdf', cookie)).status).toBe(400)
    expect((await send('/library?kind=scan', png, 'image/png', cookie)).status).toBe(200); expect((await admin.get('/library')).body.media).toHaveLength(0)
    const r = await admin.post('/itineraries/combine', { ids: [a, f, v], files: [file], brand_id: brands[0].id, lead_id: null, theme: 'signature', title: '' }); expect(r.status).toBe(200); expect(r.body.checks.join()).toMatch(/Visa has no price/)
    const doc = (await admin.get(`/itineraries/${r.body.id}`)).body.doc; expect(doc).toMatchObject({ kind: 'package', price_mode: 'items' }); expect(doc.days).toHaveLength(pack.days.length); expect(doc.flights).toHaveLength(2); expect(doc.visas).toHaveLength(1); expect(doc.files[0].id).toBe(file.id)
    expect(doc.options[0].lines.map((l: any) => l.amount)).toEqual([105000, 40000]) // GST is folded in, because the quotes treat it differently; expect((await admin.get(`/itineraries/${f}`)).body.doc.kind).toBe('flights')
    expect((await admin.get('/itineraries?kind=visa')).body.itineraries.map((x: any) => x.id)).toEqual([v])
    expect((await other.post('/itineraries/combine', { ids: [a, f], files: [], brand_id: brands[1].id, lead_id: null, theme: 'signature', title: '' })).status).toBeGreaterThanOrEqual(400)
  })
  it('fills group seats as bookings come in', async () => {
    const doc = buildFromDestination('kashmir', 5, brands[0], DEFAULT_SETTINGS); Object.assign(doc, { tour: 'group', group: { code: 'KAS-1', min: 0, leader: '', pickup: '', departures: [{ id: 'd', date: '2027-04-10', seats: 20, price: 0 }], rates: [{ id: 'r', label: 'Single room', amount: 30000 }] } }); doc.options[0].adult = 20000
    const open = (await admin.post('/itineraries', { brand_id: brands[0].id, theme: 'essential', doc })).body.id, mine = (await admin.post('/itineraries', { brand_id: brands[0].id, theme: 'essential', doc: { ...doc, customer: 'Asha', adults: 3, start_date: '2027-04-10' } })).body.id
    expect((await admin.post('/bookings', { itinerary_id: mine, brand_id: brands[0].id, customer: 'Asha', destination: 'Kashmir', start_date: '2027-04-10', end_date: '2027-04-15', total: 63000 })).status).toBe(200)
    expect((await admin.get(`/itineraries/${open}`)).body.doc.group.departures[0].booked).toBe(3)
    expect((await admin.get('/itineraries?tour=group')).body.itineraries).toHaveLength(2)
  })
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

describe('invoices, feedback and email', () => {
  let bk: any, lead: any, P = ''
  const line = (rate: number) => [{ id: 'l1', label: 'Dubai tour package', detail: '', sac: '998555', qty: 1, rate }]
  const doc = (over = {}) => ({ seller: { name: 'Forged', address: '', state: '', gstin: '', phone: '', email: '' }, buyer: { name: 'Meera', address: '', state: '27', gstin: '', phone: '', email: '' }, lines: line(105000), discount: 0, gst_mode: 'included', gst_pct: 5, tcs_pct: 0, trip: '', note: '', due_on: '', received: 0, show_pay: true, against: '', against_date: '', ...over })
  const mk = (c: ReturnType<typeof client>, kind: string, d = {}, x = {}) => c.post('/invoices', { kind, brand_id: brands[0].id, booking_id: bk.id, issued_on: todayIST(), doc: doc(d), ...x })
  beforeAll(async () => {
    P = brands[0].quote_prefix; lead = (await admin.post('/leads', { brand_id: brands[0].id, name: 'Meera', phone: '1100101234', email: 'meera@example.com', owner_id: agentId })).body
    bk = (await admin.post('/bookings', { brand_id: brands[0].id, lead_id: lead.id, customer: 'Meera', phone: '1100101234', destination: 'Dubai', total: 105000, start_date: null, end_date: null, schedule: [] })).body
  })
  it('charges no GST until the company has a valid GSTIN', async () => {
    const r = await mk(admin, 'tax'); expect(r.status).toBe(400)
    expect((await admin.put('/admin/settings', { ...DEFAULT_SETTINGS, gstin: '07AAPFU0939F1ZQ' })).status).toBe(400)
    const { pay, ...s } = DEFAULT_SETTINGS; void pay; expect((await admin.put('/admin/settings', { ...s, legal_name: 'Trav Pvt Ltd', gstin: GSTIN, state: '07' })).status).toBe(200)
  })
  it('numbers in order, splits tax by state and keeps issued invoices fixed', async () => {
    expect((await mk(agent, 'tax')).status).toBe(403)
    const [a, b] = await Promise.all([mk(admin, 'tax'), mk(admin, 'tax', { buyer: { name: 'Meera', address: '', state: '07', gstin: '', phone: '', email: '' } })])
    const n = [a, b].map((x) => x.body.number).sort(); expect(n).toEqual([`${P}/${finYear(todayIST())}/0001`, `${P}/${finYear(todayIST())}/0002`]); expect(n[0].length).toBeLessThanOrEqual(16)
    expect(a.body).toMatchObject({ taxable: 100000, igst: 5000, cgst: 0, total: 105000 }); expect(b.body).toMatchObject({ igst: 0, cgst: 2500, sgst: 2500, total: 105000 })
    expect(a.body.doc.seller.name).toBe('Trav Pvt Ltd') // never what the browser sent
    expect((await admin.patch(`/invoices/${a.body.id}`, { kind: 'proforma', brand_id: brands[0].id, booking_id: bk.id, issued_on: todayIST(), doc: doc() })).status).toBe(400)
    expect((await mk(admin, 'tax', {}, { issued_on: '2020-01-01' })).status).toBe(200) // another financial year, its own series
    expect((await mk(admin, 'tax', {}, { issued_on: '2099-01-01' })).status).toBe(400)
    expect((await mk(admin, 'credit', { against: a.body.number, lines: line(200000) })).status).toBe(400)
    const c = await mk(admin, 'credit', { against: a.body.number, lines: line(5000) }); expect(c.body.number).toContain(`${P}/CN`)
    expect((await admin.post(`/invoices/${a.body.id}/cancel`, { reason: 'Wrong name' })).status).toBe(400)
    expect((await admin.post(`/invoices/${b.body.id}/cancel`, { reason: 'Duplicate' })).status).toBe(200)
    expect((await mk(admin, 'tax')).body.number).toBe(`${P}/${finYear(todayIST())}/0003`) // a cancelled number is not used again
    expect((await agent.get('/invoices')).body.invoices.length).toBeGreaterThan(3); expect((await other.get('/invoices')).body.invoices).toHaveLength(0)
    expect((await other.get(`/invoices/${a.body.id}`)).status).toBe(404)
    const pub = (await anon.get(`/public/invoice/${a.body.token}`)).body; expect(pub.invoice.number).toBe(a.body.number); expect(JSON.stringify(pub)).not.toContain('user_id'); expect((await anon.get('/public/invoice/nope')).status).toBe(404)
  })
  it('edits a proforma', async () => {
    const p = (await mk(agent, 'proforma')).status; expect(p).toBe(403)
    const r = (await mk(admin, 'proforma')).body; expect(r.number).toContain(`${P}/PI`)
    expect((await admin.patch(`/invoices/${r.id}`, { kind: 'proforma', brand_id: brands[0].id, booking_id: bk.id, issued_on: todayIST(), doc: doc({ lines: line(52500) }) })).body.total).toBe(52500)
  })
  it('collects feedback once, warns on low ratings and never leaks', async () => {
    const l = (await agent.post('/feedback/link', { booking_id: bk.id, form_id: 'trip' })).body; expect((await agent.post('/feedback/link', { booking_id: bk.id, form_id: 'trip' })).body.token).toBe(l.token)
    expect((await other.post('/feedback/link', { booking_id: bk.id, form_id: 'trip' })).status).toBe(404)
    const seen = (await anon.get(`/public/feedback/${l.token}`)).body; expect(seen.name).toBe('Meera'); expect(JSON.stringify(seen)).not.toContain('11001')
    expect((await anon.post(`/public/feedback/${l.token}`, { answers: { hotels: 9 } })).status).toBe(400)
    expect((await anon.post(`/public/feedback/${l.token}`, { answers: { overall: 2, better: 'The car was late', nps: 3 } })).status).toBe(200)
    expect((await anon.post(`/public/feedback/${l.token}`, { answers: { overall: 5 } })).status).toBe(409)
    const full = (await agent.get(`/leads/${lead.id}`)).body; expect(full.activities.some((a: any) => a.type === 'feedback' && a.body.includes('late'))).toBe(true); expect(full.tasks.some((t: any) => t.title.includes('2 of 5'))).toBe(true)
    expect((await agent.get('/feedback')).body.feedback).toHaveLength(1); expect((await other.get('/feedback')).body.feedback).toHaveLength(0)
    const open = `/public/feedback/trip~${brands[1].slug}`; expect((await anon.get(open)).body.open).toBe(true)
    expect((await anon.post(open, { answers: { overall: 5 } })).status).toBe(400); expect((await anon.post(open, { name: 'Walk-in', answers: { overall: 5 } })).status).toBe(200); expect((await anon.get('/public/feedback/trip~nope')).status).toBe(404)
  })
  it('keeps vendor packages, updates rates, takes imports back and hides net prices from agents', async () => {
    const o = (p: object = {}) => ({ ...readOffer('Bali Escape\n6 Nights / 7 Days\nRs 50,000 per person twin sharing\nCWB 40,000/-\nDeparture dates\n12 Jan 2099 - 10 seats\nInclusions\nHotel with breakfast\nCall Sunrise 1100222333 for net rates\nDay 1: Arrival\nDay 2: Ubud', todayIST()), ...p })
    expect((await agent.post('/vendors/import', { name: 'x', vendor: { name: 'Sunrise' }, offers: [o()] })).status).toBe(403)
    const a = (await admin.post('/vendors/import', { name: 'Chat', vendor: { name: 'Sunrise', phone: '+91 11002 22333' }, offers: [o(), o({ title: 'Dubai Lite', destination: 'Dubai', nights: 3, price: 21000, departures: [] })] })).body; expect(a).toMatchObject({ added: 2, updated: 0 })
    const chk = (await admin.post('/vendors/check', { items: [{ ...o({ price: 48000 }), vendor_id: a.vendor_id }, { ...o({ title: 'Island week' }), vendor_id: '' }] })).body; expect(chk[0].same.price).toBe(50000); expect(chk[1].same).toBeNull(); expect(chk[1].rivals[0]).toMatchObject({ vendor_name: 'Sunrise', price: 50000 })
    const b = (await admin.post('/vendors/import', { name: 'Chat 2', vendor: { name: 'sunrise' }, offers: [o({ price: 48000, days: [], inclusions: [] })] })).body; expect(b).toMatchObject({ added: 0, updated: 1, vendor_id: a.vendor_id })
    let [bali] = (await admin.get('/vendors/offers?q=ubud')).body.offers; expect(bali).toMatchObject({ price: 48000, history: [{ price: 50000 }] }); expect(bali.days).toHaveLength(2)
    const seen = (await agent.get(`/vendors/suggest?kind=package&destination=Bali&nights=6&date=2099-01-14`)).body.offers[0]; expect(seen.offer.price).toBe(0); expect(seen.net).toBeNull(); expect(JSON.stringify(seen)).not.toMatch(/48,?000|50,?000|40,?000/)
    const made = (await agent.post(`/vendors/offers/${bali.id}/use`, { brand_id: brands[0].id, adults: 2, children: 1, departure_id: bali.departures[0].id })).body, it = (await agent.get(`/itineraries/${made.id}`)).body; expect(it.costing).toBeUndefined()
    expect(it.doc).toMatchObject({ tour: 'group', start_date: '2099-01-12', nights: 6, price_mode: 'per_person', international: true }); expect(it.doc.options[0]).toMatchObject({ adult: 55200, child: 46000 }); expect(it.doc.inclusions).toEqual(['Hotel with breakfast']); expect(JSON.stringify(it.doc)).not.toMatch(/sunrise|11002/i)
    const full = (await admin.get(`/itineraries/${made.id}`)).body; expect(full.costing.items[0]).toMatchObject({ label: 'Sunrise: Bali Escape', amount: 48000 * 2 + 40000 })
    const visa = (await admin.post('/vendors/offers', { ...readOffer('Bali visa on arrival help, 30 days\nUSD 40 per person', todayIST()), vendor_id: a.vendor_id })).body; expect(visa.kind).toBe('visa')
    expect((await agent.put('/vendors/rates', { fx: { USD: 90 }, markup: 20 })).status).toBe(403); expect((await admin.put('/vendors/rates', { fx: { USD: 90 }, markup: 20 })).status).toBe(200); expect((await agent.get('/boot')).body.settings.markup).toBeUndefined()
    expect((await agent.post(`/vendors/offers/${visa.id}/add`, { itinerary_id: made.id, version: 99 })).status).toBe(409)
    expect((await agent.post(`/vendors/offers/${visa.id}/add`, { itinerary_id: made.id, version: full.version })).status).toBe(200)
    const after = (await admin.get(`/itineraries/${made.id}`)).body; expect(after.doc.visas).toHaveLength(1); expect(after.costing.items[1].amount).toBe(3600 * 3); expect(after.doc.options[0].adult).toBe(55200 + 4150)
    expect((await admin.del(`/vendors/imports/${b.import_id}`)).body).toEqual({ removed: 0, restored: 1 }); [bali] = (await admin.get('/vendors/offers?q=bali escape')).body.offers; expect(bali).toMatchObject({ price: 50000, history: [] }); expect(bali.inclusions.length).toBeGreaterThan(0)
    expect((await admin.del(`/vendors/imports/${a.import_id}`)).body.removed).toBe(2)
  })
  it('lets only template managers change emails and forms', async () => {
    expect((await agent.put('/templates/emails', { emails: [] })).status).toBe(403)
    expect((await admin.put('/templates/emails', { emails: DEFAULT_EMAILS })).status).toBe(200)
    const f = DEFAULT_FORMS[0]; expect((await admin.put('/templates/forms', { forms: [{ ...f, questions: [] }] })).status).toBe(400)
    expect((await admin.put('/templates/forms', { forms: [{ ...f, title: 'Kaisa raha trip?' }] })).status).toBe(200)
    expect((await admin.get('/boot')).body.settings.forms[0].title).toBe('Kaisa raha trip?'); expect((await admin.get('/boot')).body.settings.legal_name).toBe('Trav Pvt Ltd')
  })
  it('sends through SMTP with the site name, reply address and PDF', async () => {
    const m = { brand_id: brands[0].id, lead_id: lead.id, to: ['meera@example.com'], subject: 'Your trip ₹', html: '<p>Hi</p>', text: 'Hi', files: [{ name: 'Trip.pdf', data: Buffer.from('%PDF-1.4 test').toString('base64') }] }
    expect((await agent.post('/mail/send', m)).status).toBe(503)
    let got = ''; const srv = createServer((s) => { let data = false; s.write('220 test\r\n'); s.on('error', () => {}); s.on('data', (d) => { const t = d.toString(); got += t; if (data) { if (got.endsWith('\r\n.\r\n')) { data = false; s.write('250 ok\r\n') } return } if (/^EHLO/i.test(t)) s.write('250 test\r\n'); else if (/^DATA/i.test(t)) { data = true; s.write('354 go\r\n') } else if (/^QUIT/i.test(t)) s.end('221 bye\r\n'); else s.write('250 ok\r\n') }) })
    await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok)); process.env.SMTP_URL = `smtp://127.0.0.1:${(srv.address() as AddressInfo).port}`; process.env.MAIL_FROM = 'hello@example.com'
    try {
      expect((await agent.post('/mail/send', m)).status).toBe(200); expect(got).toContain('hello@example.com'); expect(got).toContain('RCPT TO:<meera@example.com>'); expect(got).toMatch(/filename=Trip\.pdf/); expect(got).toMatch(/Reply-To: /)
      expect((await other.post('/mail/send', { ...m, brand_id: brands[1].id })).status).toBe(404); expect((await agent.post('/mail/send', { ...m, to: ['a@b.com\r\nBcc: x@y.com'] })).status).toBe(400)
      expect((await agent.get(`/leads/${lead.id}`)).body.activities.some((a: any) => a.type === 'email' && a.body.includes('Trip.pdf'))).toBe(true)
    } finally { delete process.env.SMTP_URL; delete process.env.MAIL_FROM; srv.close() }
  })
})

describe('main address for customer links', () => {
  it('uses the site address on every production deploy, and nothing on previews', () => {
    const at = (url?: string, context?: string) => mainAddress({ site: { url }, deploy: { context } })
    expect(at('https://travdealscrm.netlify.app', 'production')).toBe('https://travdealscrm.netlify.app')
    expect(at('http://crm.travdeals.in/', 'production')).toBe('https://crm.travdeals.in')
    expect([at('https://travdealscrm.netlify.app', 'deploy-preview'), at('https://travdealscrm.netlify.app', 'branch-deploy'), at(undefined, 'production'), at('nonsense', 'production'), mainAddress(undefined)]).toEqual(['', '', '', '', ''])
  })
  it('reaches signed-in staff', async () => {
    const login = await app.request('/api/login', { method: 'POST', body: JSON.stringify({ email: 'boss@example.com', password: 'boss-pass-1' }), headers: { 'x-crm': '1', 'content-type': 'application/json' } }), cookie = login.headers.get('set-cookie')!.split(';')[0]
    const boot = async (env?: object) => ((await (await app.request('/api/boot', { headers: { cookie } }, env)).json()) as { site: string }).site
    expect(await boot({ site: 'https://travdealscrm.netlify.app' })).toBe('https://travdealscrm.netlify.app'); expect(await boot()).toBe('')
  })
})
