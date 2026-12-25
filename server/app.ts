import { Hono } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { insert, migrate, Where, type Db, type Row } from './db'
import { allow, checkPassword, hashPassword, sha, token } from './auth'
import { body, brandOut, can, fail, need, scope, type C, type Env } from './ctx'
import { askedAgain, isSigned, lockBrand, MAX_BODY, newLead, openByPhone, saveSigned, signed, tokenMatches, tokenProblem, whatIsWrong } from './capture'
import { addReceipts, receiptsOn } from './receipts'
import { follow, leads, tasks } from './leads'
import { serviceFrom } from '../shared/kinds'
import { bookings, itineraries, media, publicTrip } from './trips'
import { admin, campaigns, dashboard } from './admin'
import { feedback, invoices, mail, publicFeedback, publicInvoice, templates } from './office'
import { mailFrom } from './mail'
import { vendors } from './vendors'
import { aiReady, draftTrip, parseLead, readOffers } from './ai'
import { password } from './schemas'
import { seedBase } from './seed'
import { ALL_PERMISSIONS, DEFAULT_SETTINGS, type Me } from '../shared/types'
import { currencyForPhone, currencyIn } from '../shared/currency'
import { phoneDigits, todayIST, uid } from '../shared/format'

const DAYS = 30
const parse = (t: string): Row | null => { try { return JSON.parse(t) } catch { return null } }
const secure = (c: C) => { const u = new URL(c.req.url); return u.protocol === 'https:' || c.req.header('x-forwarded-proto') === 'https' }
const ip = (c: C) => c.req.header('x-nf-client-connection-ip') || c.req.header('x-forwarded-for')?.split(',')[0].trim() || 'local'

async function startSession(c: C, user_id: string) {
  const t = token(); await insert(c.get('db'), 'sessions', { token_hash: sha(t), user_id, expires_at: new Date(Date.now() + DAYS * 864e5) })
  setCookie(c, 'sid', t, { httpOnly: true, secure: secure(c), sameSite: 'Lax', path: '/', maxAge: DAYS * 86400 })
}
async function whoami(c: C): Promise<Me | null> {
  const t = getCookie(c, 'sid'); if (!t) return null
  const r = (await c.get('db').query(`SELECT u.id,u.name,u.email,u.phone,u.role,u.all_brands,u.brand_ids,u.active,u.must_change,u.monthly_target,u.last_login,u.created_at, r.permissions
    FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN roles r ON r.key = u.role WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active`, [sha(t)])).rows[0]
  return r ? ({ ...r, permissions: r.role === 'admin' ? ALL_PERMISSIONS : r.permissions || [] } as Me) : null
}

/** Runs something that takes a while. Blank lines keep the connection open, and the last line is the result. */
function slow(work: () => Promise<unknown>, sorry: string) {
  const enc = new TextEncoder()
  return new Response(new ReadableStream({
    async start(ctl) {
      const beat = setInterval(() => ctl.enqueue(enc.encode('\n')), 4000); ctl.enqueue(enc.encode('\n'))
      try { ctl.enqueue(enc.encode(JSON.stringify(await work()))) } catch (e) { console.error(e); ctl.enqueue(enc.encode(JSON.stringify({ error: sorry }))) } finally { clearInterval(beat); ctl.close() }
    },
  }), { headers: { 'content-type': 'application/x-ndjson' } })
}

export function createApp(connect: () => Promise<Db>) {
  let ready: Promise<Db> | null = null, receipts = false
  // If the receipts table cannot be made, only the signed connection stays off. The CRM itself carries on.
  const boot = () => (ready ??= connect().then(async (db) => { await migrate(db); if (receiptsOn()) receipts = await addReceipts(db).then(() => true, (e) => { console.error('Receipts table:', e?.code || e?.name); return false }); return db }).catch((e) => { ready = null; throw e }))
  const app = new Hono<Env>().basePath('/api')

  app.onError((e, c) => {
    if (e instanceof HTTPException) return c.json({ error: e.message }, e.status)
    console.error(e)
    const noDb = /connection string|ECONNREFUSED|NETLIFY_DB_URL|MissingDatabase/i.test(String(e?.message) + e?.name)
    return c.json({ error: noDb ? 'The database is not connected yet. Follow the database step in the README, then redeploy.' : 'Something went wrong on our side. Please try again.' }, 500)
  })
  app.notFound((c) => c.json({ error: 'Not found' }, 404))
  app.use('*', async (c, next) => { c.set('db', await boot()); c.set('receipts', receipts); await next(); if (!c.res.headers.has('cache-control')) c.res.headers.set('cache-control', 'no-store') })

  /* ---------- public ---------- */
  app.get('/media/:id', async (c) => {
    const m = (await c.get('db').query('SELECT mime, bytes, kind, name FROM media WHERE id = $1', [c.req.param('id')])).rows[0] || fail(404, 'Image not found.')
    return c.body(new Uint8Array(m.bytes), 200, { 'content-type': m.mime, 'cache-control': `${m.kind === 'photo' || m.kind === 'logo' ? 'public' : 'private'}, max-age=31536000, immutable`, 'x-content-type-options': 'nosniff', ...(m.kind === 'file' ? { 'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(m.name || 'file')}.pdf` } : {}) })
  })
  app.route('/public/trip', publicTrip); app.route('/public/invoice', publicInvoice); app.route('/public/feedback', publicFeedback)

  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, GET, OPTIONS' }
  app.options('/capture/:key', (c) => c.body(null, 204, cors))
  app.get('/capture/:key', async (c) => {
    const b = (await c.get('db').query('SELECT name, data FROM brands WHERE capture_key = $1 AND active', [c.req.param('key')])).rows[0] || fail(404, 'Unknown form key.')
    return c.json({ name: b.name, color: b.data.color }, 200, cors)
  })
  app.post('/capture/:key', async (c) => {
    const db = c.get('db'), brand = (await db.query('SELECT * FROM brands WHERE capture_key = $1 AND active', [c.req.param('key')])).rows[0]
    if (!brand) return c.json({ error: 'Unknown form key.' }, 404, cors)
    if (!(await allow(db, `cap:${brand.id}:${ip(c)}`, 120, 10))) return c.json({ error: 'Too many enquiries. Please try again in a few minutes.' }, 429, { ...cors, 'retry-after': '600' })
    const type = c.req.header('content-type') || '', isForm = type.includes('form'), auth = c.req.header('authorization')
    const text = isForm ? '' : await c.req.text().catch(() => ''), raw: Row = isForm ? await c.req.parseBody() : parse(text) || {}
    if (isSigned(raw, brand.slug, auth)) return signedCapture(c, brand, raw, isForm ? null : text)
    if (raw.website_url || raw._gotcha) return c.json({ ok: true }, 200, cors) // honeypot filled by a bot
    const f = normaliseLead(raw)
    if (!f.phone && !f.email) return c.json({ error: 'Send a phone number or an email.' }, 400, cors)
    const norm = phoneDigits(f.phone)
    const result = await db.tx(async (q) => {
      const b = await lockBrand(q, brand.id, brand.capture_key); if (!b) return null
      const old = await openByPhone(q, b.id, norm)
      if (old) await askedAgain(q, old, ['Enquired again', f.destination && `Destination: ${f.destination}`, f.message].filter(Boolean).join('\n'))
      else await newLead(q, b, { ...f, phone_norm: norm }, `Enquiry from ${b.name}${f.utm_campaign ? `, campaign ${f.utm_campaign}` : ''}`, c.get('receipts'))
      return { repeat: !!old }
    })
    if (!result) return c.json({ error: 'Unknown form key.' }, 404, cors)
    const back = isForm && typeof raw.redirect === 'string' && /^https?:\/\//.test(raw.redirect) ? raw.redirect : ''
    // Only redirect to the website that owns the form.
    if (back) { const host = new URL(back).hostname.replace(/^www\./, ''); if (host === brand.domain.replace(/^www\./, '')) return c.redirect(back, 303) }
    return c.json({ ok: true, repeat: result.repeat }, 200, cors)
  })

  app.get('/session', async (c) => {
    const me = await whoami(c); if (me) return c.json({ me })
    const n = (await c.get('db').query('SELECT count(*)::int AS n FROM users WHERE NOT is_sample')).rows[0].n
    return c.json({ me: null, setup: n === 0, code: n === 0 && !!process.env.SETUP_CODE })
  })
  app.use('*', async (c, next) => {
    // A custom header cannot be sent cross-site without CORS approval, which this API never gives.
    if (!['GET', 'HEAD'].includes(c.req.method) && c.req.header('x-crm') !== '1') fail(403, 'Request blocked.')
    await next()
  })
  app.post('/setup', async (c) => {
    const d = await body(c, z.object({ company: z.string().trim().min(1).max(80), name: z.string().trim().min(1).max(80), email: z.string().trim().toLowerCase().email('Enter a valid email'), password, code: z.string().default('') }))
    if (process.env.SETUP_CODE && d.code !== process.env.SETUP_CODE) fail(403, 'The setup code is not right. It is the SETUP_CODE value in your Netlify settings.')
    const h = await hashPassword(d.password)
    const id = await c.get('db').tx(async (q) => {
      await q.query('SELECT pg_advisory_xact_lock(727273)')
      if ((await q.query('SELECT 1 FROM users LIMIT 1')).rows[0]) fail(409, 'This CRM is already set up. Please sign in.')
      await seedBase(q); await q.query('UPDATE settings SET data = $1 WHERE id = 1', [JSON.stringify({ ...DEFAULT_SETTINGS, company_name: d.company })])
      return (await insert(q, 'users', { id: uid(), name: d.name, email: d.email, pass_hash: h, role: 'admin', all_brands: true, last_login: new Date() })).id
    })
    await startSession(c, id); return c.json({ ok: true })
  })
  app.post('/login', async (c) => {
    const d = await body(c, z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().max(200) })), db = c.get('db')
    if (!(await allow(db, `login:${d.email}:${ip(c)}`, 8, 15)) || !(await allow(db, `login:${ip(c)}`, 40, 15))) fail(429, 'Too many attempts. Please wait 15 minutes and try again.')
    const u = (await db.query('SELECT id, pass_hash, active FROM users WHERE email = $1', [d.email])).rows[0]
    const ok = await checkPassword(d.password, u?.pass_hash?.includes(':') ? u.pass_hash : `${'00'.repeat(16)}:${'00'.repeat(64)}`)
    if (!ok || !u?.active) fail(401, 'That email and password do not match.')
    await db.query('DELETE FROM throttle WHERE key = $1', [`login:${d.email}:${ip(c)}`]); await db.query('DELETE FROM sessions WHERE expires_at < now()'); await db.query('UPDATE users SET last_login = now() WHERE id = $1', [u.id])
    await startSession(c, u.id); return c.json({ ok: true })
  })

  /* ---------- signed in ---------- */
  app.use('*', async (c, next) => { const me = await whoami(c); if (!me) fail(401, 'Please sign in again.'); c.set('me', me!); await next() })
  app.post('/logout', async (c) => { await c.get('db').query('DELETE FROM sessions WHERE token_hash = $1', [sha(getCookie(c, 'sid') || '')]); deleteCookie(c, 'sid', { path: '/' }); return c.json({ ok: true }) })
  app.post('/password', async (c) => {
    const d = await body(c, z.object({ current: z.string().max(200), next: password })), db = c.get('db'), me = c.get('me')
    if (!(await allow(db, `pw:${me.id}`, 10, 15))) fail(429, 'Too many attempts. Please wait 15 minutes.')
    if (!(await checkPassword(d.current, (await db.query('SELECT pass_hash FROM users WHERE id = $1', [me.id])).rows[0].pass_hash))) fail(400, 'Your current password is not right.')
    if (d.current === d.next) fail(400, 'Choose a password you have not used here before.')
    await db.query('UPDATE users SET pass_hash = $1, must_change = false WHERE id = $2', [await hashPassword(d.next), me.id])
    await db.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [me.id, sha(getCookie(c, 'sid')!)]); return c.json({ ok: true })
  })
  app.patch('/profile', async (c) => { const d = await body(c, z.object({ name: z.string().trim().min(1).max(80), phone: z.string().trim().max(30) })); await c.get('db').query('UPDATE users SET name = $1, phone = $2 WHERE id = $3', [d.name, d.phone, c.get('me').id]); return c.json({ ok: true }) })
  // Until a temporary password is replaced, nothing else is reachable.
  app.use('*', async (c, next) => { if (c.get('me').must_change) fail(403, 'Set your own password to continue.'); await next() })

  app.get('/boot', async (c) => {
    const db = c.get('db'), me = c.get('me')
    const [users, brands, roles, settings, sample] = await Promise.all([
      db.query('SELECT id, name, role, active, all_brands, brand_ids FROM users ORDER BY name'), db.query('SELECT * FROM brands ORDER BY created_at, slug'),
      db.query('SELECT * FROM roles ORDER BY system DESC, name'), db.query('SELECT data FROM settings'), db.query('SELECT 1 FROM leads WHERE is_sample LIMIT 1'),
    ])
    const adm = can(me, 'admin.brands')
    return c.json({ me, users: users.rows, brands: brands.rows.filter((b) => adm || me.all_brands || me.brand_ids.includes(b.id)).map((b) => brandOut(b, adm)), roles: roles.rows, settings: { ...DEFAULT_SETTINGS, ...settings.rows[0]?.data, ...(can(me, 'costing.view') ? {} : { markup: undefined }) }, ai: aiReady(), mail: Object.fromEntries(brands.rows.filter((b) => me.all_brands || adm || me.brand_ids.includes(b.id)).map((b) => [b.id, mailFrom(b.slug)]).filter(([, f]) => f)), sample: !!sample.rows[0], site: c.env?.site || '' })
  })
  app.get('/pulse', async (c) => {
    const me = c.get('me'), db = c.get('db'), since = new Date(c.req.query('since') || Date.now()), w = scope(new Where(), me, 'l', 'leads.view_all')
    w.and(`a.type IN ('created','reenquiry','viewed','accepted','change_request','feedback')`).and('a.user_id IS NULL').and(`a.created_at > ${w.p(isNaN(+since) ? new Date() : since)}`)
    const [ev, due] = await Promise.all([
      db.query(`SELECT a.id, a.type, a.body, a.created_at, l.id AS lead_id, l.name, l.destination, l.brand_id FROM activities a JOIN leads l ON l.id = a.lead_id ${w.sql} ORDER BY a.created_at DESC LIMIT 20`, w.params),
      db.query('SELECT count(*)::int AS n FROM tasks WHERE owner_id = $1 AND done_at IS NULL AND due_at < now()', [me.id]),
    ])
    return c.json({ now: new Date().toISOString(), events: ev.rows, overdue: due.rows[0].n })
  })
  app.route('/leads', leads); app.route('/tasks', tasks); app.route('/follow', follow); app.route('/itineraries', itineraries); app.route('/bookings', bookings); app.route('/library', media); app.route('/campaigns', campaigns); app.route('/dashboard', dashboard); app.route('/admin', admin); app.route('/invoices', invoices); app.route('/feedback', feedback); app.route('/mail', mail); app.route('/vendors', vendors); app.route('/templates', templates)

  const aiGuard = async (c: C) => { if (!aiReady()) fail(503, 'AI drafting is not switched on. An admin can add the key in Netlify.'); if (!(await allow(c.get('db'), `ai:${c.get('me').id}`, 40, 60))) fail(429, 'You have used AI drafting a lot this hour. Please try again later.') }
  app.post('/ai/itinerary', async (c) => {
    need(c, 'itineraries.create'); await aiGuard(c)
    const d = await body(c, z.object({ brief: z.string().trim().min(10, 'Add a little more detail to the brief.').max(6000) }))
    return slow(async () => ({ trip: await draftTrip(d.brief, todayIST()) }), 'The draft could not be written. Please try again, or start from a destination plan.')
  })
  app.post('/ai/offers', async (c) => {
    need(c, 'vendors.edit'); await aiGuard(c)
    const d = await body(c, z.object({ text: z.string().max(60000).default(''), files: z.array(z.object({ mime: z.enum(['application/pdf', 'image/jpeg']), data: z.string().max(5.8e6).regex(/^[A-Za-z0-9+/=]+$/) })).max(6).default([]) })); if (!d.text.trim() && !d.files.length) fail(400, 'Add some text or a file.')
    return slow(async () => ({ offers: await readOffers(d.text.trim(), d.files, todayIST()) }), 'The AI could not read this. Try a clearer copy, or type the package in by hand.')
  })
  app.post('/ai/lead', async (c) => {
    need(c, 'leads.edit'); await aiGuard(c); const d = await body(c, z.object({ text: z.string().trim().min(5).max(8000) }))
    try { return c.json(await parseLead(d.text, todayIST())) } catch (e) { console.error(e); return fail(502, 'Could not read that message. Please fill in the details by hand.') }
  })
  return app
}

/** Version 1 of the capture endpoint, for a website's own server. See docs/website-capture.md. Nothing about the guest is logged or sent back. */
async function signedCapture(c: C, brand: Row, raw: Row, text: string | null) {
  const no = (status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 500 | 503, error: string) => c.json({ ok: false, error }, status), db = c.get('db')
  if (!receiptsOn()) return no(403, 'The signed connection is switched off.')
  if (!c.get('receipts')) return no(503, 'The signed connection is not ready. Try again later.')
  if (tokenProblem(brand, (await db.query('SELECT id, slug, capture_key FROM brands')).rows)) return no(403, 'The signed connection is not set up for this website.')
  if (!tokenMatches(brand.slug, c.req.header('authorization'))) return no(401, 'The token is missing or wrong.')
  if (text === null || !(c.req.header('content-type') || '').includes('application/json')) return no(415, 'Send JSON.')
  if (Buffer.byteLength(text) > MAX_BODY) return no(413, 'The request is too large.')
  if (raw.website_url || raw._gotcha) return no(422, 'Not accepted.')
  const r = signed.safeParse(raw); if (!r.success) return no(400, whatIsWrong(r.error))
  const d = r.data, { name, phone, email, city, destination, service, message, travel_date, nights, adults, children, budget, currency, utm_source, utm_medium, utm_campaign, gclid, fbclid, page_url } = d
  const fields = normaliseLead({ name, phone, email, city, destination, message, travel_date, nights, adults, children, budget, currency, utm_source, utm_medium, utm_campaign, gclid, fbclid, page_url }); if (service) fields.service = service
  try {
    const out = await db.tx(async (q) => { const b = await lockBrand(q, brand.id, brand.capture_key); return b ? saveSigned(q, b, d, fields) : null })
    if (!out) return no(404, 'Unknown form key.')
    if (out === 'conflict') return no(409, 'This submission key was already used for a different enquiry.')
    return c.json({ ok: true, submission_key: d.submission_key, repeat: out.repeat, replayed: out.replayed })
  } catch (e: any) { console.error('Signed capture failed:', d.submission_key, e?.code || e?.name); return no(500, 'Not saved. Try again.') } // a database error can quote the row, so only its code is logged
}

/** Accepts our form, Google Ads lead forms, and the field names that Zapier, Pabbly, WordPress and Meta exports commonly send. */
export function normaliseLead(raw: Row) {
  const src: Row = { ...(raw.lead && typeof raw.lead === 'object' ? raw.lead : raw) }
  const google = Array.isArray(raw.user_column_data)
  if (google) for (const x of raw.user_column_data) src[String(x.column_id || x.column_name || '')] = x.string_value
  if (Array.isArray(raw.field_data)) for (const x of raw.field_data) src[String(x.name)] = x.values?.[0]
  const flat = new Map<string, string>()
  for (const [k, v] of Object.entries(src)) if (['string', 'number'].includes(typeof v)) flat.set(k.toLowerCase().replace(/[^a-z0-9]/g, ''), String(v).trim())
  const g = (max: number, ...keys: string[]) => { for (const k of keys) { const v = flat.get(k); if (v) return v.slice(0, max) } return '' }
  const n = (v: string, max: number) => { const x = parseInt(v.replace(/[,\s₹$€£]/g, ''), 10); return Number.isFinite(x) && x >= 0 && x <= max ? x : null }
  const day = g(40, 'traveldate', 'date', 'departuredate', 'checkin', 'startdate', 'dateoftravel'), iso = /^\d{4}-\d{2}-\d{2}/.test(day) ? day.slice(0, 10) : /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.test(day) ? day.replace(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/, (_, a, b, y) => `${y}-${b.padStart(2, '0')}-${a.padStart(2, '0')}`) : null
  const utm_source = g(120, 'utmsource'), utm_medium = g(120, 'utmmedium'), known = ['Google Ads', 'Meta Ads', 'WhatsApp', 'Website', 'Email', 'Referral']
  const said = g(40, 'source', 'platform', 'leadsource'), paid = /cpc|paid|ads?|ppc/i.test(utm_medium)
  const source = google ? 'Google Ads' : known.find((k) => k.toLowerCase() === said.toLowerCase()) || (/facebook|instagram|meta|^(fb|ig)$/i.test(said || (paid || !utm_medium ? utm_source : '')) ? 'Meta Ads' : /google/i.test(utm_source) && paid ? 'Google Ads' : g(5, 'gclid') ? 'Google Ads' : g(5, 'fbclid') ? 'Meta Ads' : 'Website')
  const name = g(120, 'name', 'fullname', 'yourname', 'customername') || [g(60, 'firstname'), g(60, 'lastname')].filter(Boolean).join(' ')
  const phone = g(30, 'phone', 'phonenumber', 'mobile', 'mobilenumber', 'contact', 'contactnumber', 'whatsapp', 'tel', 'yourphone', 'userphone')
  const when = iso && !isNaN(+new Date(iso)) ? iso : null
  return {
    name: name || 'Website visitor', phone, email: g(160, 'email', 'emailaddress', 'youremail', 'useremail'), city: g(80, 'city', 'departurecity', 'from'),
    destination: g(120, 'destination', 'package', 'tour', 'place', 'packagename', 'yourdestination'), service: serviceFrom(g(80, 'service', 'services', 'need', 'needs', 'interestedin', 'lookingfor', 'enquiryfor', 'enquirytype') || g(1500, 'message', 'comments', 'requirement', 'requirements')), travel_date: when, nights: n(g(6, 'nights', 'duration'), 90), adults: n(g(6, 'adults', 'pax', 'persons', 'travellers', 'travelers', 'noofpersons'), 500) || 2, children: n(g(6, 'children', 'kids'), 200) || 0,
    budget: n(g(14, 'budget'), 1e10), currency: currencyIn(g(20, 'currency', 'budgetcurrency')) || currencyIn(g(40, 'budget')) || (g(14, 'budget') ? 'INR' : currencyForPhone(phone)), message: [g(3800, 'message', 'comments', 'requirement', 'requirements', 'yourmessage', 'notes', 'enquiry'), day && !when ? `Travel date: ${day}` : ''].filter(Boolean).join('\n'),
    source, utm_source, utm_medium, utm_campaign: g(160, 'utmcampaign', 'campaign', 'campaignname') || (google ? String(raw.campaign_id || '') : ''), page_url: g(500, 'pageurl', 'page', 'url'),
  }
}
