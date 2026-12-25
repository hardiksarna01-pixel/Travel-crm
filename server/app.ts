import { Hono } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { insert, migrate, Where, type Db } from './db'
import { allow, checkPassword, hashPassword, sha, token } from './auth'
import { capture, CORS, ip } from './capture'
import { body, brandOut, can, fail, need, NO_OWNER, scope, type C, type Env } from './ctx'
import { follow, leads, tasks } from './leads'
import { bookings, itineraries, media, publicTrip } from './trips'
import { admin, campaigns, dashboard } from './admin'
import { feedback, invoices, mail, publicFeedback, publicInvoice, templates } from './office'
import { mailFrom } from './mail'
import { vendors } from './vendors'
import { aiReady, draftTrip, parseLead, readOffers } from './ai'
import { password } from './schemas'
import { seedBase } from './seed'
import { ALL_PERMISSIONS, DEFAULT_SETTINGS, type Me } from '../shared/types'
import { todayIST, uid } from '../shared/format'

export { normaliseLead } from '../shared/intake'

const DAYS = 30
const secure = (c: C) => { const u = new URL(c.req.url); return u.protocol === 'https:' || c.req.header('x-forwarded-proto') === 'https' }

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
  let ready: Promise<Db> | null = null
  const boot = () => (ready ??= connect().then(async (db) => { await migrate(db); return db }).catch((e) => { ready = null; throw e }))
  const app = new Hono<Env>().basePath('/api')

  app.onError((e, c) => {
    // Without this header a website's own page could not read why its form failed.
    if (c.req.path.startsWith('/api/capture/')) for (const [k, v] of Object.entries(CORS)) c.header(k, v)
    if (e instanceof HTTPException) return c.json({ error: e.message }, e.status)
    console.error(e)
    const noDb = /connection string|ECONNREFUSED|NETLIFY_DB_URL|MissingDatabase/i.test(String(e?.message) + e?.name)
    return c.json({ error: noDb ? 'The database is not connected yet. Follow the database step in the README, then redeploy.' : 'Something went wrong on our side. Please try again.' }, 500)
  })
  app.notFound((c) => c.json({ error: 'Not found' }, 404))
  app.use('*', async (c, next) => { c.set('db', await boot()); await next(); if (!c.res.headers.has('cache-control')) c.res.headers.set('cache-control', 'no-store') })

  /* ---------- public ---------- */
  app.get('/media/:id', async (c) => {
    const m = (await c.get('db').query('SELECT mime, bytes, kind, name FROM media WHERE id = $1', [c.req.param('id')])).rows[0] || fail(404, 'Image not found.')
    return c.body(new Uint8Array(m.bytes), 200, { 'content-type': m.mime, 'cache-control': `${m.kind === 'photo' || m.kind === 'logo' ? 'public' : 'private'}, max-age=31536000, immutable`, 'x-content-type-options': 'nosniff', ...(m.kind === 'file' ? { 'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(m.name || 'file')}.pdf` } : {}) })
  })
  app.route('/public/trip', publicTrip); app.route('/public/invoice', publicInvoice); app.route('/public/feedback', publicFeedback)

  app.route('/capture', capture)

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
    // Only for people who already see everyone's leads, and only on their own websites.
    const all = can(me, 'leads.view_all'), u = scope(new Where(), me, 'l', 'leads.view_all').and(NO_OWNER).and(`l.status NOT IN ('won','lost')`)
    const [ev, due, free] = await Promise.all([
      db.query(`SELECT a.id, a.type, a.body, a.created_at, l.id AS lead_id, l.name, l.destination, l.brand_id FROM activities a JOIN leads l ON l.id = a.lead_id ${w.sql} ORDER BY a.created_at DESC LIMIT 20`, w.params),
      db.query('SELECT count(*)::int AS n FROM tasks WHERE owner_id = $1 AND done_at IS NULL AND due_at < now()', [me.id]),
      all ? db.query(`SELECT l.brand_id, count(*)::int AS n FROM leads l ${u.sql} GROUP BY 1`, u.params) : null,
    ])
    return c.json({ now: new Date().toISOString(), events: ev.rows, overdue: due.rows[0].n, unassigned: free?.rows || [] })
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
