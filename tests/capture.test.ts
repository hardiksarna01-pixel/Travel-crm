import { beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../server/app'
import { connectLocal, migrate, type Db } from '../server/db'
import { readBudget, readConsent, readCount, readIntake, readNights, readPhone, readTravelDate } from '../shared/intake'

/** Everything here is made up, and the database lives only as long as the test. */
let db: Db, app: ReturnType<typeof createApp>
const client = () => {
  let cookie = ''
  const call = async (method: string, path: string, data?: unknown, headers: Record<string, string> = {}) => {
    const r = await app.request('/api' + path, { method, body: data === undefined ? undefined : typeof data === 'string' || data instanceof FormData ? data : JSON.stringify(data), headers: { ...(data instanceof FormData ? {} : { 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}), ...headers } })
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]
    const t = await r.text(); let j: any = t; try { j = JSON.parse(t) } catch { /* empty */ }
    return { status: r.status, body: j, headers: r.headers }
  }
  const x = { 'x-crm': '1' }
  return { get: (p: string) => call('GET', p), post: (p: string, d: unknown = {}, h?: Record<string, string>) => call('POST', p, d, { ...x, ...h }), patch: (p: string, d: unknown) => call('PATCH', p, d, x), del: (p: string) => call('DELETE', p, undefined, x), raw: call }
}
const admin = client(), web = client(), staff: Record<string, ReturnType<typeof client>> = {}, ids: Record<string, string> = {}
let shimla: any, kashmir: any
const send = (b: any, d: unknown, h?: Record<string, string>) => web.raw('POST', `/capture/${b.capture_key}`, d, h)
const found = async (phone: string, who = admin) => (await who.get(`/leads?q=${phone}`)).body.leads as any[]
const full = async (id: string) => (await admin.get(`/leads/${id}`)).body
const turns = (b: any, ...names: string[]) => admin.patch(`/admin/brands/${b.id}`, { assign_mode: 'round_robin', assign_user_ids: names.map((n) => ids[n]) })
// Ofcom keeps +44 7700 900000 to 900999 for drama, so these never ring anyone. Where a test needs an Indian number it starts 11 0, which no exchange in Delhi can be given.
let next = 0; const phone = () => `447700900${String(++next).padStart(3, '0')}`

beforeAll(async () => {
  db = await connectLocal(); app = createApp(async () => db)
  await admin.post('/setup', { company: 'Test Travels', name: 'Boss', email: 'boss@example.com', password: 'boss-pass-1' })
  ;[shimla, kashmir] = (await admin.post('/admin/brands', { domains: ['www.shimlaholidays.example', 'www.kashmirbookings.example'] })).body.brands
  await admin.patch(`/admin/brands/${shimla.id}`, { name: 'Shimla Holidays' }); await admin.patch(`/admin/brands/${kashmir.id}`, { name: 'Kashmir Bookings' })
  for (const [name, role, brand] of [['sana', 'agent', shimla], ['sunil', 'agent', shimla], ['kiran', 'agent', kashmir], ['meena', 'manager', shimla], ['kabir', 'manager', kashmir]] as const) {
    const email = `${name}@example.com`, r = await admin.post('/admin/users', { name, email, role, brand_ids: [brand.id] }); ids[name] = r.body.id
    staff[name] = client(); await staff[name].post('/login', { email, password: r.body.password }); await staff[name].post('/password', { current: r.body.password, next: 'staff-pass-1' })
  }
}, 60000)

describe('reading what a form sent', () => {
  it('reads phone numbers it can be sure of', () => {
    for (const s of ['1100222233', '011002 22233', '+91 11002-22233', '911100222233', '0091 1100222233', '+971 00 123 4567', '+61 491 570 156', '011-00001234', 'p:+911100222233', '11002 22233 (WhatsApp)']) expect(readPhone(s), s).not.toBe('')
    for (const s of ['', 'abc', '12345', '11002222', '+91 11002', '+91 110022223344', '0000000000', '1111111111', 'call 11002 22233 after 5', '11002222331100222233']) expect(readPhone(s), s).toBe('')
    expect(readPhone('+91 011002 22233')).toBe('+911100222233')
  })
  it('reads dates that are one real day, in India', () => {
    for (const s of ['2027-03-01', '01/03/2027', '1-3-2027', '1 March 2027', '1/3/27', '2027-02-28T18:30:00.000Z', '2027-03-01T00:00:00+05:30', '2027-03-01T00:00']) expect(readTravelDate(s), s).toBe('2027-03-01')
    for (const s of ['2027-02-31', '31/02/2027', '02/25/2027', '2027-13-01', 'March 2027', 'next week', '46399', '5 March 2027 or 9 March 2027', '2027-02-31T10:00:00Z']) expect(readTravelDate(s), s).toBeNull()
  })
  it('reads nights, guests and money only when they are clear', () => {
    for (const s of ['5', '5 nights', '5N/6D', '5N6D', '6 Days / 5 Nights', '6 days']) expect(readNights(s), s).toBe(5)
    for (const s of ['5-7 nights', '5 to 7', '2N Shimla, 3N Manali', '-3', '2.5', 'flexible', '400']) expect(readNights(s), s).toBeNull()
    expect(readCount('4', 500)).toBe(4); expect(readCount('4 Adults', 500)).toBe(4); for (const s of ['2-4', '10+', '-2', '2.5', 'two', '1e3', '900']) expect(readCount(s, 500), s).toBeNull()
    for (const [s, n] of [['1.5 lakh', 150000], ['50k', 50000], ['₹1,85,000/-', 185000], ['Rs. 50000', 50000], ['₹50,000 - ₹75,000', 50000], ['1 lakh to 2 lakh', 100000]] as const) expect(readBudget(s), s).toBe(n)
    for (const s of ['-5000', 'flexible', '1-2 lakh', '20000 per person', '50000 for 2 people', '2 people 50000', '5 million', '1.50.000']) expect(readBudget(s), s).toBeNull()
  })
  it('takes only a plain yes or no as consent, and only from a field about contact', () => {
    for (const s of ['yes', 'on', '1', true, 'I agree', ['0', '1']]) expect(readConsent(s), String(s)).toBe(true); for (const s of ['no', '0', false, 'off']) expect(readConsent(s), String(s)).toBe(false); for (const s of ['', 'maybe', undefined, 'consent-v2']) expect(readConsent(s), String(s)).toBeNull()
    expect(readIntake({ phone: '1100222233' }).consent).toBeNull()
    const cookies = readIntake({ phone: '1100222233', consent: 'on', newsletter: 'yes' }); expect(cookies.consent).toBeNull(); expect(cookies.lead.message).toBe('Consent: on\nNewsletter: yes')
  })
  it('keeps every detail that has no field of its own', () => {
    const r = readIntake({ contact: { name: 'Asha', phone: '1100222233' }, trip: { destination: 'Shimla', package: 'Shimla Delight', nights: '5N/6D', travel_date: 'mid April' }, hotel_category: '4 star', message: 'Need a good hotel', notes: 'Vegetarian', source: 'Shimla Holidays',
      itinerary: [{ day: 1, title: 'Arrive in Shimla', stay: 'Shimla' }, { day: 2, title: 'Kufri', activities: ['Pony ride', 'Mall Road'] }] })
    expect(r.lead).toMatchObject({ name: 'Asha', destination: 'Shimla', nights: 5, travel_date: null, service: 'package', source: 'Website', adults: 2 })
    expect(r.lead.message.split('\n')).toEqual(expect.arrayContaining(['Need a good hotel', 'Travel date: mid April', 'Duration: 5N/6D'.replace('Duration', 'Nights'), 'Package: Shimla Delight', 'Hotel category: 4 star', 'Notes: Vegetarian', 'Source: Shimla Holidays', '- Day: 1, Title: Arrive in Shimla, Stay: Shimla', '- Day: 2, Title: Kufri, Activities: Pony ride, Mall Road']))
    expect(r.warnings).toEqual([{ field: 'travel_date', message: 'Not one exact date, so it was kept as text.' }])
  })
  it('does not take a package name for the guest, and drops cards, passwords, passports and form plumbing', () => {
    expect(readIntake({ phone: '1100222233', package: { name: 'Honeymoon' } }).lead).toMatchObject({ name: 'Website visitor', message: 'Package: \n- Name: Honeymoon' })
    const r = readIntake({ phone: '1100222233', card_number: '4111111111111111', cvv: '123', password: 'x', passport_no: 'X1', google_key: 'k', _wpnonce: 'n', passengers: '3', hotelPackage: 'Deluxe' }); expect(JSON.stringify([r.given, r.lead, r.details])).not.toMatch(/4111|123"|X1|"k"|"n"/)
    expect(r.lead.adults).toBe(3); expect(r.lead.message).toBe('Hotel Package: Deluxe'.replace('P', 'p'))
  })
})

describe('both websites', () => {
  it('saves each enquiry on its own website, with trip, source and page', async () => {
    await turns(shimla, 'sana', 'sunil'); await turns(kashmir, 'kiran')
    const p = phone(), body = (d: string, site: string) => ({ name: 'Asha Test', phone: p, email: 'asha@example.com', city: 'Delhi', destination: d, travel_date: '2027-04-10', nights: 5, adults: 4, children: 1, budget: '1.5 lakh', service: 'package', package: `${d} Delight`, page_url: `https://www.${site}.example/packages/x`, utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'spring' })
    expect((await send(shimla, body('Shimla', 'shimlaholidays'))).body).toEqual({ ok: true, repeat: false }); expect((await send(kashmir, body('Gulmarg', 'kashmirbookings'))).body).toEqual({ ok: true, repeat: false })
    const two = await found(p); expect(two).toHaveLength(2)
    const s = two.find((l) => l.brand_id === shimla.id), k = two.find((l) => l.brand_id === kashmir.id)
    expect(s).toMatchObject({ destination: 'Shimla', travel_date: '2027-04-10', nights: 5, adults: 4, children: 1, budget: 150000, source: 'Google Ads', utm_campaign: 'spring', page_url: 'https://www.shimlaholidays.example/packages/x' }); expect(s.message).toContain('Package: Shimla Delight')
    expect(k).toMatchObject({ destination: 'Gulmarg', owner_id: ids.kiran }); expect([ids.sana, ids.sunil]).toContain(s.owner_id)
    expect((await full(s.id)).tasks).toHaveLength(1) // the follow-up plan started
  })
  it('keeps the websites and their teams apart', async () => {
    const p = phone(); await send(shimla, { phone: p, brand_id: kashmir.id, owner_id: ids.kiran, status: 'won', priority: 'cold' })
    const [l] = await found(p); expect(l).toMatchObject({ brand_id: shimla.id, status: 'new', priority: 'warm' }); expect(l.owner_id).not.toBe(ids.kiran)
    for (const n of ['kiran', 'kabir']) { expect(await found(p, staff[n])).toHaveLength(0); expect((await staff[n].get(`/leads/${l.id}`)).status).toBe(404) }
    const mate = l.owner_id === ids.sana ? 'sunil' : 'sana'; expect(await found(p, staff[mate])).toHaveLength(0); expect(await found(p, staff.meena)).toHaveLength(1)
    expect((await web.get('/leads')).status).toBe(401)
  })
  it('stops at an unknown key or a website that is switched off', async () => {
    expect((await web.raw('POST', '/capture/nope', { phone: phone() })).status).toBe(404); await admin.patch(`/admin/brands/${kashmir.id}`, { active: false })
    const p = phone(), r = await send(kashmir, { phone: p }); expect(r.status).toBe(404); expect(r.headers.get('access-control-allow-origin')).toBe('*'); await admin.patch(`/admin/brands/${kashmir.id}`, { active: true }); expect(await found(p)).toHaveLength(0)
  })
})

describe('leads nobody can take', () => {
  const free = async (n: string, b: any) => ((await staff[n].get('/pulse')).body.unassigned as any[]).find((x) => x.brand_id === b.id)?.n || 0
  it('stay unassigned when nobody is ticked, and show only to people who may already see them', async () => {
    await turns(shimla); const was = await free('meena', shimla), p = phone(); await send(shimla, { phone: p, name: 'Nobody Yet' })
    const [l] = await found(p); expect(l.owner_id).toBeNull(); expect(await free('meena', shimla)).toBe(was + 1)
    expect((await staff.meena.get('/leads?owner=none')).body.leads.map((x: any) => x.id)).toContain(l.id)
    for (const n of ['sana', 'sunil', 'kiran']) { expect((await staff[n].get('/pulse')).body.unassigned).toEqual([]); expect((await staff[n].get('/leads?owner=none')).body.total).toBe(0); expect((await staff[n].get(`/leads/${l.id}`)).status).toBe(404) }
    expect((await staff.kabir.get('/pulse')).body.unassigned.some((x: any) => x.brand_id === shimla.id)).toBe(false); expect((await staff.kabir.get('/leads?owner=none')).body.leads.map((x: any) => x.id)).not.toContain(l.id)
    // Giving it an owner starts the follow-ups and takes it off the list.
    expect((await staff.meena.patch(`/leads/${l.id}`, { owner_id: ids.sana })).status).toBe(200); expect(await free('meena', shimla)).toBe(was); expect((await full(l.id)).tasks).toHaveLength(1)
  })
  it('never go to someone who is not ticked, has left, or lost the website', async () => {
    await admin.patch(`/admin/brands/${shimla.id}`, { assign_mode: 'round_robin', assign_user_ids: [ids.kiran] }); let p = phone(); await send(shimla, { phone: p }); expect((await found(p))[0].owner_id).toBeNull() // no access to this website
    await turns(shimla, 'sunil'); p = phone(); await send(shimla, { phone: p }); const [l] = await found(p); expect(l.owner_id).toBe(ids.sunil); const was = await free('meena', shimla), his = (await staff.sunil.get('/leads?status=new,contacted,quoted,negotiation')).body.total
    await admin.patch(`/admin/users/${ids.sunil}`, { active: false }); expect(await free('meena', shimla)).toBe(was + his) // his open leads now need someone
    const q = phone(); await send(shimla, { phone: q }); expect((await found(q))[0].owner_id).toBeNull()
    await admin.patch(`/admin/users/${ids.sunil}`, { active: true }); await turns(shimla, 'sana', 'sunil')
  })
})

describe('enquiring again', () => {
  it('keeps everything the guest sent, fills blanks and changes nothing else', async () => {
    const p = '1100299001'; await send(shimla, { name: 'Ravi', phone: p, email: 'ravi@example.com', destination: 'Shimla', utm_campaign: 'first' }); const [was] = await found(p)
    const r = await send(shimla, { name: 'Ravi K', phone: `+91 ${p}`, email: 'other@example.com', destination: 'Manali', travel_date: '12/05/2027', nights: '4 nights', adults: 6, children: 2, budget: '80k', page_url: 'https://www.shimlaholidays.example/manali', utm_campaign: 'second', hotel_category: '5 star', message: 'Now with parents', contact_consent: 'yes' })
    expect(r.body).toEqual({ ok: true, repeat: true }); const all = await found(p); expect(all).toHaveLength(1)
    expect(all[0]).toMatchObject({ name: 'Ravi', email: 'ravi@example.com', destination: 'Shimla', utm_campaign: 'first', adults: 2, travel_date: '2027-05-12', nights: 4, budget: 80000, priority: 'hot', owner_id: was.owner_id })
    const d = await full(was.id), again = d.activities.find((a: any) => a.type === 'reenquiry').body
    for (const x of ['Destination: Manali', 'Name: Ravi K', 'Email: other@example.com', 'Travel date: 2027-05-12', 'Nights: 4', 'Guests: 6 adults, 2 children', 'Budget: INR 80000', 'Contact consent: Yes', 'Campaign: second', 'Page: https://www.shimlaholidays.example/manali', 'Hotel category: 5 star', 'Now with parents']) expect(again).toContain(x)
    expect(d.tasks.filter((t: any) => t.title === 'Enquired again: call now')).toHaveLength(1)
    expect((await db.query('SELECT given FROM enquiries WHERE lead_id = $1 ORDER BY created_at', [was.id])).rows.map((x) => x.given.destination)).toEqual(['Shimla', 'Manali'])
  })
  it('joins guests who only left an email, but not across websites', async () => {
    const e = { email: 'Only.Mail@example.com' }; await send(kashmir, { ...e, destination: 'Srinagar' }); expect((await send(kashmir, { email: 'only.mail@example.com', destination: 'Pahalgam' })).body.repeat).toBe(true); expect((await send(shimla, e)).body.repeat).toBe(false)
  })
})

describe('retries', () => {
  const mk = () => ({ name: 'Retry', phone: phone(), destination: 'Gulmarg' }), count = async (p: string) => { const [l] = await found(p); return (await full(l.id)).activities.filter((a: any) => ['created', 'reenquiry'].includes(a.type)).length }
  it('save an enquiry once, however many times the same id arrives', async () => {
    const e = { ...mk(), submission_id: 'form-1' }; expect((await send(kashmir, e)).body).toEqual({ ok: true, repeat: false })
    await db.query(`UPDATE enquiries SET created_at = now() - interval '3 days' WHERE submission_id = 'form-1'`)
    expect((await send(kashmir, e)).body).toEqual({ ok: true, repeat: false, duplicate: true }); expect(await count(e.phone)).toBe(1); expect((await found(e.phone))[0].priority).toBe('warm')
    expect((await send(shimla, e)).body).toEqual({ ok: true, repeat: false }) // the other website is separate
    const h = mk(); await send(kashmir, h, { 'idempotency-key': 'relay-9' }); expect((await send(kashmir, h, { 'idempotency-key': 'relay-9' })).body.duplicate).toBe(true)
  })
  it('do not lose a different guest who arrives with the same id, or a second enquiry with a new one', async () => {
    const a = { ...mk(), submission_id: 'static' }, b = { ...mk(), submission_id: 'static' }; await send(kashmir, a); expect((await send(kashmir, b)).body).toEqual({ ok: true, repeat: false }); expect(await found(b.phone)).toHaveLength(1)
    const c = mk(); await send(kashmir, { ...c, submission_id: 'one' }); expect((await send(kashmir, { ...c, submission_id: 'two' })).body).toEqual({ ok: true, repeat: true }); expect(await count(c.phone)).toBe(2)
  })
  it('keep an edited retry as well as the first version, even with the same id', async () => {
    const p = phone(), a = { phone: p, destination: 'Gulmarg', submission_id: 'edited', page_url: 'https://www.kashmirbookings.example/a' }, b = { ...a, destination: 'Pahalgam', nights: 4 }
    await send(kashmir, a); expect((await send(kashmir, b)).body).toEqual({ ok: true, repeat: true }); const [l] = await found(p); expect(l).toMatchObject({ destination: 'Gulmarg', nights: 4 }); expect(await count(p)).toBe(2)
    expect((await full(l.id)).activities.find((x: any) => x.type === 'reenquiry').body).toContain('Destination: Pahalgam'); for (const x of [a, b]) expect((await send(kashmir, x)).body.duplicate).toBe(true); expect(await count(p)).toBe(2)
    const c = { phone: '12345', destination: 'Gulmarg', submission_id: 'refused' }, q = phone(); expect((await send(kashmir, c)).status).toBe(400); expect((await send(kashmir, { ...c, phone: q })).body).toEqual({ ok: true, repeat: false }); expect(await found(q)).toHaveLength(1)
  })
  it('without an id, count as one for ten minutes only, whatever order the fields are in', async () => {
    const e = mk(); await send(kashmir, e); expect((await send(kashmir, Object.fromEntries(Object.entries(e).reverse()))).body.duplicate).toBe(true); expect(await count(e.phone)).toBe(1)
    await db.query(`UPDATE enquiries SET created_at = now() - interval '11 minutes' WHERE brand_id = $1`, [kashmir.id]); expect((await send(kashmir, e)).body).toEqual({ ok: true, repeat: true }); expect(await count(e.phone)).toBe(2)
  })
  it('are safe when copies arrive together', async () => {
    const e = { ...mk(), submission_id: 'burst' }, r = await Promise.all(Array.from({ length: 8 }, () => send(kashmir, e))); expect(r.every((x) => x.status === 200)).toBe(true); expect(r.filter((x) => !x.body.duplicate)).toHaveLength(1); expect(await found(e.phone)).toHaveLength(1)
    const p = phone(), s = await Promise.all(['Srinagar', 'Gulmarg', 'Pahalgam', 'Sonamarg'].map((destination) => send(kashmir, { phone: p, destination }))); expect(s.filter((x) => !x.body.repeat)).toHaveLength(1); expect(await found(p)).toHaveLength(1); expect(await count(p)).toBe(4)
  })
})

describe('enquiries that cannot be saved', () => {
  it('say what is wrong and save nothing', async () => {
    const n = async () => (await db.query('SELECT (SELECT count(*)::int FROM leads) AS l, (SELECT count(*)::int FROM enquiries) AS e')).rows[0], was = await n()
    for (const [d, fields] of [[{ name: 'x' }, ['phone']], [{ phone: '12345' }, ['phone']], [{ phone: 'abc', email: 'nope' }, ['phone', 'email']], [{ email: 'a@b' }, ['email']], [{ phone: '1100222233', submission_id: 'x'.repeat(201) }, ['submission_id']]] as const) { const r = await send(shimla, d); expect(r.status).toBe(400); expect(Object.keys(r.body.fields)).toEqual([...fields]); expect(r.body.error).toBeTruthy(); expect(r.headers.get('access-control-allow-origin')).toBe('*') }
    for (const d of ['{"phone":', '[{"phone":"1100222233"}]', '"hi"', 'null']) { const r = await send(shimla, d); expect(r.status, d).toBe(400); expect(r.body.error).toMatch(/JSON/) }
    expect((await send(shimla, { phone: phone(), message: 'x'.repeat(100001) })).status).toBe(413); expect(await n()).toEqual(was)
  })
  it('still save the guest when only one detail is wrong, and say which', async () => {
    const p = phone(), r = await send(shimla, { phone: p, email: 'nope', travel_date: '2027-02-31', nights: '5-7', adults: '10+', budget: 'flexible' }); expect(r.status).toBe(200); expect(r.body.warnings.map((w: any) => w.field).sort()).toEqual(['adults', 'budget', 'email', 'nights', 'travel_date'])
    const [l] = await found(p); expect(l).toMatchObject({ travel_date: null, nights: null, budget: null, email: '' }); for (const x of ['Email as written: nope', 'Travel date: 2027-02-31', 'Nights: 5-7', 'Adults: 10+', 'Budget: flexible']) expect(l.message).toContain(x)
  })
  it('tell the website’s page about a server fault too', async () => {
    const e = console.error; console.error = () => {}
    try { const r = await createApp(async () => { throw new Error('down') }).request(`/api/capture/${shimla.capture_key}`, { method: 'POST', body: '{}' }); expect(r.status).toBe(500); expect(r.headers.get('access-control-allow-origin')).toBe('*') } finally { console.error = e }
  })
  it('limits floods', async () => { let last: any; for (let i = 0; i < 121; i++) last = await send(shimla, {}, { 'x-forwarded-for': '203.0.113.9' }); expect(last.status).toBe(429); expect(last.headers.get('retry-after')).toBe('600'); expect((await send(kashmir, {}, { 'x-forwarded-for': '203.0.113.9' })).status).toBe(400) })
})

describe('details, consent and forms', () => {
  it('keeps a long itinerary whole, and survives odd characters', async () => {
    const p = phone(), days = Array.from({ length: 30 }, (_, i) => ({ day: i + 1, title: `Day ${i + 1} in Kashmir`, text: 'Shikara ride and gardens. '.repeat(10) })); expect((await send(kashmir, { phone: p, message: 'zero\u0000byte \ud83d', itinerary: days })).status).toBe(200)
    const [l] = await found(p); expect(l.message.length).toBeLessThanOrEqual(4000); expect(l.message).toContain('More in the activity below.'); expect((await full(l.id)).activities.find((a: any) => a.type === 'created').body).toContain('Day 30 in Kashmir')
    expect((await admin.patch(`/leads/${l.id}`, { message: l.message })).status).toBe(200) // still short enough to edit
  })
  it('records consent only when it was given or refused, and shows the latest answer', async () => {
    const p = phone(); await send(shimla, { phone: p }); const [l] = await found(p); expect((await full(l.id)).consent).toBeNull()
    await send(shimla, { phone: p, contact_consent: 'on', consent_text: 'You may call me' }); expect((await full(l.id)).consent).toMatchObject({ given: true, text: 'You may call me' })
    await send(shimla, { phone: p, destination: 'Kufri' }); expect((await full(l.id)).consent.given).toBe(true); await send(shimla, { phone: p, contact_consent: false }); expect((await full(l.id)).consent.given).toBe(false)
    const r = await send(shimla, { phone: p, contact_consent: 'maybe' }); expect(r.body.warnings[0].field).toBe('contact_consent'); expect((await full(l.id)).consent.given).toBe(false)
  })
  it('reads ordinary form posts, repeated boxes and the way back to the website', async () => {
    const p = phone(), f = new FormData(); for (const [k, v] of [['your-name', 'Form Guest'], ['your-phone', p], ['interests', 'Skiing'], ['interests', 'Shikara'], ['contact_consent', '0'], ['contact_consent', '1'], ['redirect', 'https://kashmirbookings.example/thanks']]) f.append(k, v); f.append('photo', new Blob(['x']), 'x.jpg')
    const r = await send(kashmir, f); expect(r.status).toBe(303); expect(r.headers.get('location')).toBe('https://kashmirbookings.example/thanks'); const [l] = await found(p); expect(l).toMatchObject({ name: 'Form Guest', message: 'Interests: Skiing, Shikara' }); expect((await full(l.id)).consent.given).toBe(true)
    const q = phone(), g = await web.raw('POST', `/capture/${kashmir.capture_key}`, `phone=${q}&redirect=${encodeURIComponent('https://evil.example/')}`, { 'content-type': 'application/x-www-form-urlencoded' }); expect(g.status).toBe(200); expect(await found(q)).toHaveLength(1)
  })
  it('leaves out bots, and forgets an enquiry with its lead', async () => {
    const p = phone(); expect((await send(shimla, { phone: p, website_url: 'spam' })).body).toEqual({ ok: true }); expect(await found(p)).toHaveLength(0)
    await send(shimla, { phone: p }); const [l] = await found(p); await admin.del(`/leads/${l.id}`); expect((await db.query('SELECT 1 FROM enquiries WHERE lead_id = $1', [l.id])).rows).toHaveLength(0)
  })
  it('answers a browser’s check from another website, and never for staff routes', async () => {
    const o = { origin: 'https://www.shimlaholidays.example', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' }
    const r = await web.raw('OPTIONS', `/capture/${shimla.capture_key}`, undefined, o); expect(r.status).toBe(204); expect(r.headers.get('access-control-allow-origin')).toBe('*'); expect(r.headers.get('access-control-allow-headers')).toBe('content-type'); expect(r.headers.get('access-control-allow-credentials')).toBeNull()
    for (const path of ['/leads', '/pulse', '/admin/brands']) expect((await web.raw('OPTIONS', path, undefined, o)).headers.get('access-control-allow-origin')).toBeNull()
  })
})

describe('the new table', () => {
  it('is added to a database that already has leads, without touching them', async () => {
    const d = await connectLocal(); await migrate(d); await d.query('DROP TABLE enquiries'); await d.query('UPDATE schema_version SET v = 1')
    await d.query(`INSERT INTO brands (id, slug, name, capture_key) VALUES ('b', 'b', 'B', 'k')`); await d.query(`INSERT INTO leads (id, brand_id, name) VALUES ('l', 'b', 'Old guest')`)
    await migrate(d); await migrate(d); expect((await d.query('SELECT v FROM schema_version')).rows).toEqual([{ v: 2 }]); expect((await d.query('SELECT name FROM leads')).rows).toEqual([{ name: 'Old guest' }]); expect((await d.query('SELECT count(*)::int AS n FROM enquiries')).rows[0].n).toBe(0)
  })
})
