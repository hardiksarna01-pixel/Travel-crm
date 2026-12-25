import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createApp } from '../server/app'
import { connectLocal, connectNetlify, migrate, type Db } from '../server/db'
import { addReceipts } from '../server/receipts'

/* Everything runs in memory with made-up guests. The built-in database runs one transaction at a time, so to test real
   overlaps point DATABASE_URL at an empty Postgres and set CAPTURE_TEST_PG=1. */
const TOKEN = 'test-only-token-for-the-dubai-website-0001', OTHER = 'test-only-token-for-the-corbet-website-02'
let db: Db, app: ReturnType<typeof createApp>, dubai: any, corbet: any, cookie = ''
const realFetch = globalThis.fetch

const hit = async (method: string, path: string, data?: unknown, headers: Record<string, string> = {}, on = app) => {
  const r = await on.request('/api' + path, { method, headers: { 'x-crm': '1', 'content-type': 'application/json', cookie, ...headers }, body: data === undefined ? undefined : typeof data === 'string' ? data : JSON.stringify(data) })
  const t = await r.text(); let body: any = t; try { body = JSON.parse(t) } catch { /* not JSON */ }
  return { status: r.status, body, headers: r.headers }
}
const open = (data: unknown, headers = {}) => hit('POST', `/capture/${dubai.capture_key}`, data, { cookie: '', 'x-crm': '', ...headers })
const send = (data: unknown, token = TOKEN, brand = dubai, on = app) => hit('POST', `/capture/${brand.capture_key}`, data, { cookie: '', 'x-crm': '', ...(token ? { authorization: `Bearer ${token}` } : {}) }, on)
let n = 0
const guest = (x: object = {}) => ({ integration_version: 1, submission_key: randomUUID(), occurred_at: new Date().toISOString(), form_kind: 'contact', form_source: 'contact', name: 'Example Traveller', phone: `90000${String(10000 + n++)}`, destination: 'Dubai', service: 'package', adults: 2, ...x })
const count = async () => (await db.query(`SELECT (SELECT count(*)::int FROM leads) AS leads, (SELECT count(*)::int FROM activities) AS activities, (SELECT count(*)::int FROM tasks) AS tasks, (SELECT count(*)::int FROM capture_receipts) AS receipts`)).rows[0]
const receipt = async (key: string) => (await db.query('SELECT * FROM capture_receipts WHERE submission_key = $1', [key])).rows[0]
const leadOf = async (key: string) => (await db.query('SELECT l.* FROM leads l JOIN capture_receipts r ON r.lead_id = l.id WHERE r.submission_key = $1', [key])).rows[0]
const notes = async (id: string) => (await db.query('SELECT type, body FROM activities WHERE lead_id = $1 ORDER BY created_at, id', [id])).rows
const plus = (a: any, d: Partial<Record<'leads' | 'activities' | 'tasks' | 'receipts', number>>) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, (v as number) + (d[k as 'leads'] || 0)]))

beforeAll(async () => {
  globalThis.fetch = (() => { throw new Error('Tests must not use the network') }) as never
  vi.stubEnv('CAPTURE_RECEIPTS', 'on'); vi.stubEnv('CAPTURE_TOKEN_DUBAIHOLIDAYS', TOKEN); vi.stubEnv('CAPTURE_TOKEN_CORBETSAFARI', OTHER)
  db = process.env.CAPTURE_TEST_PG ? await connectNetlify() : await connectLocal(); app = createApp(async () => db)
  const r = await hit('POST', '/setup', { company: 'TravDeals', name: 'Boss', email: 'boss@example.com', password: 'boss-pass-1' }); expect(r.status).toBe(200); cookie = r.headers.get('set-cookie')!.split(';')[0]
  const all = (await hit('GET', '/boot')).body.brands; dubai = all.find((b: any) => /dubai/.test(b.slug)); corbet = all.find((b: any) => /corbet/.test(b.slug))
  const ids = []; for (const name of ['asha', 'mira']) ids.push((await hit('POST', '/admin/users', { name, email: `${name}@example.com`, role: 'agent', all_brands: true })).body.id)
  for (const b of [dubai, corbet]) expect((await hit('PATCH', `/admin/brands/${b.id}`, { assign_mode: 'round_robin', assign_user_ids: ids })).status).toBe(200)
}, 60000)
beforeEach(() => db.query('DELETE FROM throttle'))
afterAll(() => { globalThis.fetch = realFetch; vi.unstubAllEnvs() })

describe('a signed enquiry', () => {
  it('is saved once and answers with a receipt', async () => {
    const a = await count(), g = guest({ utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'example_winter', gclid: 'click-1', page_url: 'https://dubaiholidays.co.in/contact?email=x@example.invalid#t', first_touch: { utm_source: 'google', landing_url: 'https://dubaiholidays.co.in/?token=abc' }, qualification: { purpose: 'family', hotel_preference: ['4 star', '5 star'] } }), r = await send(g)
    expect(r.status).toBe(200); expect(r.body).toEqual({ ok: true, submission_key: g.submission_key, repeat: false, replayed: false }); expect(r.headers.get('access-control-allow-origin')).toBeNull()
    expect(await count()).toEqual(plus(a, { leads: 1, activities: 1, tasks: 1, receipts: 1 }))
    const l = await leadOf(g.submission_key), x = await receipt(g.submission_key); expect(l).toMatchObject({ source: 'Google Ads', utm_campaign: 'example_winter', page_url: 'https://dubaiholidays.co.in/contact', brand_id: dubai.id }); expect(l.owner_id).toBeTruthy()
    expect(x.details).toMatchObject({ gclid: 'click-1', first_touch: { landing_url: 'https://dubaiholidays.co.in/' }, qualification: { purpose: 'family' } }); expect(JSON.stringify(x)).not.toMatch(/token=|x@example/)
    expect((await notes(l.id))[0].body).toContain('Hotel preference: 4 star, 5 star'); expect((await notes(l.id))[0].body).not.toContain('click-1')
  })
  it('accepts the agreed example and every form named for the two websites', async () => {
    const landing = { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'example_winter', landing_url: 'https://dubaiholidays.co.in/' }
    const example = { integration_version: 1, submission_key: randomUUID(), occurred_at: new Date().toISOString(), form_kind: 'contact', form_source: 'contact', name: 'Example Traveller', email: 'traveller@example.invalid', destination: 'Dubai', service: 'package', message: 'Synthetic enquiry', utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'example_winter', page_url: 'https://dubaiholidays.co.in/contact', first_touch: landing, last_touch: landing, qualification: { purpose: 'family', preferred_contact: 'email' } }
    expect((await send(example)).body).toEqual({ ok: true, submission_key: example.submission_key, repeat: false, replayed: false })
    for (const form_kind of ['get_quote', 'homepage_quote', 'habibi_popup', 'itinerary_builder_save', 'itinerary_builder_pdf', 'itinerary_builder_quote', 'package_itinerary_email']) expect((await send(guest({ form_kind, form_source: form_kind }))).status, form_kind).toBe(200)
    const safari = guest({ form_kind: 'safari_booking', service: 'activities', destination: 'Jim Corbett', qualification: { children_ages: [5, 9], rooms: 2, safari_timing: 'morning', zone: 'Dhikala', budget_per_person: '5-10k' } }); expect((await send(safari, OTHER, corbet)).status).toBe(200)
    expect((await notes((await leadOf(safari.submission_key)).id))[0].body).toContain('Children ages: 5, 9')
  })
  it('sent twice at the same moment does everything once', async () => {
    const a = await count(), g = guest(), r = await Promise.all([1, 2, 3, 4].map(() => send(g))); expect(r.map((x) => x.status)).toEqual([200, 200, 200, 200]); expect(r.filter((x) => !x.body.replayed)).toHaveLength(1)
    expect(await count()).toEqual(plus(a, { leads: 1, activities: 1, tasks: 1, receipts: 1 }))
  })
  it('with two keys for one phone at the same moment makes one lead', async () => {
    const a = await count(), phone = '9111100001', r = await Promise.all([send(guest({ phone })), send(guest({ phone })), open({ name: 'Web', phone }), open({ name: 'Web', phone })])
    expect(r.filter((x) => x.body.repeat === false)).toHaveLength(1); const b = await count(); expect(b.leads).toBe(a.leads + 1); expect(b.receipts).toBe(a.receipts + 2); expect(b.activities).toBe(a.activities + 4)
  })
  it('gives the first answer again after the lead is closed or its fields arrive in another order', async () => {
    const g = guest(); await send(g); const l = await leadOf(g.submission_key); await db.query(`UPDATE leads SET status = 'lost' WHERE id = $1`, [l.id]); const a = await count()
    const r = await send(Object.fromEntries(Object.entries(g).reverse())); expect(r.body).toEqual({ ok: true, submission_key: g.submission_key, repeat: false, replayed: true }); expect(await count()).toEqual(a)
  })
  it('refuses a used key with different details, and says nothing about the guest', async () => {
    const g = guest(); await send(g); const a = await count(), r = await send({ ...g, message: 'Changed' }); expect(r.status).toBe(409); expect(JSON.stringify(r.body)).not.toMatch(/Example|90000|Changed/); expect(await count()).toEqual(a)
  })
  it('stays recognised after the lead is deleted, with the personal part wiped', async () => {
    const g = guest({ qualification: { purpose: 'honeymoon' } }); await send(g); expect((await hit('DELETE', `/leads/${(await leadOf(g.submission_key)).id}`)).status).toBe(200)
    expect(await receipt(g.submission_key)).toMatchObject({ lead_id: null, details: {} }); const a = await count(); expect((await send(g)).body.replayed).toBe(true); expect(await count()).toEqual(a)
  })
  it('keeps websites apart, even with the same key and phone', async () => {
    const g = guest(); expect((await send(g)).body.repeat).toBe(false); expect((await send(g, OTHER, corbet)).body).toMatchObject({ repeat: false, replayed: false }); expect((await send(g, OTHER, dubai)).status).toBe(401)
  })
  it('leaves nothing behind when saving fails, and does not log the guest', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {}), g = guest(), a = await count(), broken = createApp(async () => ({ query: db.query, tx: (fn) => db.tx((q) => fn({ query: (t, p) => (/INTO capture_receipts/.test(t) ? Promise.reject(Object.assign(new Error(`row ${g.phone}`), { code: '23514' })) : q.query(t, p)) })) }))
    expect((await send(g, TOKEN, dubai, broken)).status).toBe(500); expect(await count()).toEqual(a); expect(JSON.stringify(said.mock.calls)).not.toContain(g.phone); expect(JSON.stringify(said.mock.calls)).toContain('23514'); said.mockRestore()
    expect((await send(g)).body).toMatchObject({ ok: true, replayed: false })
  })
  it('counts for the day it was sent, and a late delivery still takes one turn', async () => {
    const at = new Date(Date.now() - 2 * 864e5).toISOString(), owners = []
    for (let i = 0; i < 4; i++) { const g = guest({ occurred_at: at }); await send(g); const l = await leadOf(g.submission_key); expect(new Date(l.created_at).toISOString()).toBe(at); owners.push(l.owner_id); expect((await notes(l.id))[0].body).toContain('It reached the CRM late.') }
    expect(owners[0]).not.toBe(owners[1]); expect(owners[2]).toBe(owners[0]); expect(owners[3]).toBe(owners[1])
  })
})

describe('matching a guest', () => {
  it('adds a real second enquiry to the open lead once, and keeps how they first came', async () => {
    const phone = '9222200001', first = guest({ phone, utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'first' }); await send(first); const a = await count(), again = guest({ phone: '+91 92222 00001', utm_campaign: 'second', page_url: 'https://dubaiholidays.co.in/visa', qualification: { booking_timing: 'within 7 days' } })
    expect((await send(again)).body.repeat).toBe(true); await send(again); expect(await count()).toEqual(plus(a, { activities: 1, receipts: 1 })) // the plan's task is replaced by one call
    const l = await leadOf(again.submission_key), t = (await db.query('SELECT title FROM tasks WHERE lead_id = $1', [l.id])).rows; expect(l).toMatchObject({ utm_campaign: 'first', priority: 'hot' }); expect(t).toEqual([{ title: 'Enquired again: call now' }])
    const body = (await notes(l.id)).find((x) => x.type === 'reenquiry')!.body; for (const x of ['Campaign: second', 'Page: https://dubaiholidays.co.in/visa', 'Booking timing: within 7 days']) expect(body).toContain(x)
  })
  it('starts a new lead when the old one is closed or older than 90 days', async () => {
    for (const set of [`status = 'won'`, `created_at = now() - interval '91 days'`]) { const g = guest(); await send(g); await db.query(`UPDATE leads SET ${set} WHERE id = $1`, [(await leadOf(g.submission_key)).id]); expect((await send(guest({ phone: g.phone }))).body.repeat).toBe(false) }
  })
  it('matches an email on its own, whatever its capitals, and never invents a phone', async () => {
    const g = guest({ phone: undefined, email: 'Solo@Example.invalid' }); expect((await send(g)).body.repeat).toBe(false); expect(await leadOf(g.submission_key)).toMatchObject({ phone: '', phone_norm: '', email: 'Solo@Example.invalid' })
    const a = await count(); expect((await send(g)).body.replayed).toBe(true); expect(await count()).toEqual(a); expect((await send(guest({ phone: undefined, email: 'solo@example.invalid' }))).body.repeat).toBe(true)
  })
  it('adds a phone only when the name agrees too', async () => {
    const email = 'later@example.invalid'; await send(guest({ phone: undefined, email }))
    const other = guest({ email, name: 'Someone Else' }); expect((await send(other)).body.repeat).toBe(false); expect((await receipt(other.submission_key)).review).toContain('different name'); expect((await notes((await leadOf(other.submission_key)).id))[0].body).toContain('Check for a duplicate')
    const e2 = 'later2@example.invalid'; await send(guest({ phone: undefined, email: e2 })); const same = guest({ email: e2, name: 'example  traveller' }); expect((await send(same)).body.repeat).toBe(true); expect(await leadOf(same.submission_key)).toMatchObject({ phone: same.phone, phone_norm: `91${same.phone}` })
  })
  it('does not guess between two leads or across two phones', async () => {
    const email = 'shared@example.invalid'; await send(guest({ email })); const b = guest({ email }); expect((await send(b)).body.repeat).toBe(false); expect((await receipt(b.submission_key)).review).toContain('different phone')
    const c = guest({ phone: undefined, email }); expect((await send(c)).body.repeat).toBe(false); expect((await receipt(c.submission_key)).review).toContain('several')
  })
})

describe('what is refused', () => {
  it('needs the right token for the website', async () => {
    const a = await count(); for (const t of ['', 'wrong', OTHER, dubai.capture_key]) expect((await send(guest(), t)).status).toBe(401)
    expect((await send(guest(), TOKEN, { capture_key: 'nope' })).status).toBe(404); expect(await count()).toEqual(a)
  })
  it('never lets an incomplete request through the open form', async () => {
    const a = await count(), g = guest(), { integration_version: _v, ...noVersion } = g, { submission_key: _k, ...noKey } = g
    for (const x of [noVersion, noKey, { name: 'x', phone: g.phone }, { ...g, integration_version: 2 }]) expect((await send(x)).status).toBe(400)
    expect((await hit('POST', `/capture/${dubai.capture_key}`, `submission_key=${g.submission_key}&phone=${g.phone}`, { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/x-www-form-urlencoded' })).status).toBe(415); expect(await count()).toEqual(a)
  })
  it('checks every field and names only the field', async () => {
    const a = await count(), bad: [object, string][] = [[{ submission_key: 'abc' }, 'submission_key'], [{ form_kind: 'newsletter' }, 'form_kind'], [{ travel_date: '2027-02-31' }, 'travel_date'], [{ travel_date: 'mid Jan' }, 'travel_date'], [{ adults: '2' }, 'adults'], [{ budget: 50000 }, 'currency'], [{ email: `${'a'.repeat(160)}@example.invalid` }, 'email'], [{ message: 'x'.repeat(3801) }, 'message'], [{ page_url: 'javascript:alert(1)' }, 'page_url'], [{ occurred_at: '2020-01-01T00:00:00Z' }, 'occurred_at'], [{ occurred_at: new Date(Date.now() + 36e5).toISOString() }, 'occurred_at'], [{ qualification: { passport_number: 'Z123' } }, 'qualification'], [{ surprise: 'Z123' }, 'surprise'], [{ phone: '123' }, 'phone'], [{ name: 'a\0b' }, 'name']]
    for (const [x, field] of bad) { const r = await send(guest(x)); expect(r.status, field).toBe(400); expect(r.body.error).toContain(field); expect(r.body.error).not.toContain('Z123') }
    expect((await send({ ...guest(), qualification: { note: 'x'.repeat(50000) } })).status).toBe(413); expect(await count()).toEqual(a)
  })
  it('saves a message that was cut in the middle of an emoji', async () => { const g = guest({ message: 'Beach \ud83c', qualification: { note: 'x\ud83c' } }); expect((await send(g)).status).toBe(200); expect((await send(g)).body.replayed).toBe(true) })
  it('drops a filled trap without a receipt', async () => { const a = await count(), r = await send({ ...guest(), website_url: 'http://spam' }); expect(r.status).toBe(422); expect(r.body.ok).toBe(false); expect((await open({ phone: '9333300001', website_url: 'http://spam' })).body).toEqual({ ok: true }); expect(await count()).toEqual(a) })
})

describe('around it', () => {
  it('leaves the open form as it was', async () => {
    const r = await open({ name: 'Web', phone: '9444400001' }); expect(r.body).toEqual({ ok: true, repeat: false }); expect(r.headers.get('access-control-allow-origin')).toBe('*'); expect((await open({ name: 'Web', phone: '9444400001' })).body).toEqual({ ok: true, repeat: true })
    expect((await open('phone=9444400002&name=Form', { 'content-type': 'application/x-www-form-urlencoded' })).body).toEqual({ ok: true, repeat: false }); expect((await open({ phone: '9444400003' }, { authorization: 'Bearer some-other-service' })).body).toEqual({ ok: true, repeat: false }); expect((await open('not json')).status).toBe(400)
  })
  it('shows repeats and late arrivals beside the campaign, never inside the lead count', async () => {
    await hit('POST', '/campaigns', { brand_id: dubai.id, name: 'Count me', utm_campaign: 'Count_Me' }); const phone = '9555500001', utm_campaign = 'count_me'
    await send(guest({ phone, utm_campaign, occurred_at: new Date(Date.now() - 36e5).toISOString() })); await send(guest({ phone, utm_campaign }))
    expect((await hit('GET', '/campaigns')).body.campaigns.find((c: any) => c.name === 'Count me')).toMatchObject({ leads: 1, again: 1, late: 1 })
  })
  it('checks the set-up without showing a key or token', async () => {
    const at = (r: any, b: any) => r.body.sites.find((s: any) => s.id === b.id), r = await hit('GET', '/admin/capture-check'); expect(at(r, dubai)).toEqual({ id: dubai.id, variable: 'CAPTURE_TOKEN_DUBAIHOLIDAYS', problem: '' }); expect(r.body).toMatchObject({ on: true, ready: true })
    for (const s of [TOKEN, OTHER, dubai.capture_key, corbet.capture_key]) expect(JSON.stringify(r.body)).not.toContain(s)
    for (const [v, problem] of [['', 'missing'], ['abc', 'short'], [TOKEN, 'shared']]) { vi.stubEnv('CAPTURE_TOKEN_CORBETSAFARI', v); expect(at(await hit('GET', '/admin/capture-check'), corbet).problem).toBe(problem); expect((await send(guest(), v, corbet)).status).toBe(403) }
    vi.stubEnv('CAPTURE_TOKEN_CORBETSAFARI', OTHER); expect((await hit('GET', '/admin/capture-check', undefined, { cookie: '' })).status).toBe(401)
  })
  it('does nothing to the database while it is switched off', async () => {
    if (process.env.CAPTURE_TEST_PG) return
    vi.stubEnv('CAPTURE_RECEIPTS', ''); const clean = await connectLocal(), off = createApp(async () => clean); await migrate(clean)
    await clean.query(`INSERT INTO brands (id, slug, name, data, capture_key) VALUES ('b', 'dubaiholidays', 'Dubai', '{"assign_mode":"manual"}', 'k')`); await clean.query(`INSERT INTO settings (id, data) VALUES (1, '{}')`)
    expect((await send(guest(), TOKEN, { capture_key: 'k' }, off)).status).toBe(403); expect((await hit('POST', '/capture/k', { phone: '9666600001' }, {}, off)).body).toEqual({ ok: true, repeat: false })
    expect((await clean.query(`SELECT to_regclass('capture_receipts') AS t, (SELECT count(*)::int FROM leads) AS n`)).rows[0]).toEqual({ t: null, n: 1 }); vi.stubEnv('CAPTURE_RECEIPTS', 'on')
    await addReceipts(clean); await addReceipts(clean) // safe to run twice
  })
})
