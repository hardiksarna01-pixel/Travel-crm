import { z } from 'zod'
import { insert, setClause, Where, type Row } from './db'
import { audit, body, brandOut, can, canBrand, fail, need, router, scope } from './ctx'
import { brandSchema, campaignSchema, paySchema, roleSchema, settingsSchema, userSchema } from './schemas'
import { hashPassword, tempPassword, token } from './auth'
import { tokenName, tokenProblem } from './capture'
import { receiptsOn } from './receipts'
import { brandData, clearSample, loadSample, nameFromDomain, PALETTE, slugify } from './seed'
import { DEFAULT_ROLES } from '../shared/types'
import { addDays, todayIST, uid } from '../shared/format'
import { payName, type PayMethod } from '../shared/pay'

const U = 'id,name,email,phone,role,all_brands,brand_ids,active,must_change,monthly_target,last_login,created_at,is_sample'
export const admin = router()

/* users */
admin.get('/users', async (c) => { need(c, 'admin.users'); return c.json({ users: (await c.get('db').query(`SELECT ${U}, (SELECT count(*)::int FROM leads l WHERE l.owner_id = users.id AND l.status NOT IN ('won','lost')) AS open_leads FROM users ORDER BY active DESC, name`)).rows }) })
async function checkRole(c: Parameters<typeof need>[0], role?: string) {
  if (!role) return
  if (!(await c.get('db').query('SELECT 1 FROM roles WHERE key = $1', [role])).rows[0]) fail(400, 'Choose a role from the list.')
  if (role === 'admin' && c.get('me').role !== 'admin') fail(403, 'Only an admin can make someone else an admin.')
}
admin.post('/users', async (c) => {
  need(c, 'admin.users'); const d = await body(c, userSchema.required({ name: true, email: true, role: true })), db = c.get('db'); await checkRole(c, d.role)
  if ((await db.query('SELECT 1 FROM users WHERE email = $1', [d.email])).rows[0]) fail(409, 'Someone already uses this email.')
  const pw = tempPassword()
  const r = await insert(db, 'users', { ...d, id: uid(), pass_hash: await hashPassword(pw), must_change: true }); await audit(c, 'Added user', `${d.name} as ${d.role}`)
  return c.json({ id: r.id, password: pw })
})
async function target(c: Parameters<typeof need>[0], id: string) {
  const u = (await c.get('db').query(`SELECT ${U} FROM users WHERE id = $1`, [id])).rows[0] || fail(404, 'This user no longer exists.')
  if (u.role === 'admin' && c.get('me').role !== 'admin') fail(403, 'Only an admin can change another admin.')
  return u as Row
}
admin.patch('/users/:id', async (c) => {
  need(c, 'admin.users'); const id = c.req.param('id'), u = await target(c, id), d = await body(c, userSchema); await checkRole(c, d.role)
  await c.get('db').tx(async (q) => {
    const losing = u.role === 'admin' && u.active && ((d.role && d.role !== 'admin') || d.active === false)
    if (losing && (await q.query(`SELECT id FROM users WHERE role = 'admin' AND active FOR UPDATE`)).rows.length < 2) fail(400, 'This is the only active admin. Make someone else an admin first.')
    if (d.email && d.email !== u.email && (await q.query('SELECT 1 FROM users WHERE email = $1', [d.email])).rows[0]) fail(409, 'Someone already uses this email.')
    const w = new Where(), set = setClause(w, d, ['name', 'email', 'phone', 'role', 'all_brands', 'brand_ids', 'active', 'monthly_target'])
    if (set.length) await q.query(`UPDATE users SET ${set.join(', ')} WHERE id = ${w.p(id)}`, w.params)
    if (d.active === false) await q.query('DELETE FROM sessions WHERE user_id = $1', [id])
    await audit(c, d.active === false ? 'Deactivated user' : 'Updated user', u.name + (d.role && d.role !== u.role ? `: ${u.role} → ${d.role}` : ''), q)
  }); return c.json({ ok: true })
})
admin.post('/users/:id/reset', async (c) => {
  need(c, 'admin.users'); const u = await target(c, c.req.param('id')), pw = tempPassword(), h = await hashPassword(pw)
  await c.get('db').tx(async (q) => { await q.query('UPDATE users SET pass_hash = $1, must_change = true WHERE id = $2', [h, u.id]); await q.query('DELETE FROM sessions WHERE user_id = $1', [u.id]); await audit(c, 'Reset password', u.name, q) })
  return c.json({ password: pw })
})
admin.post('/users/:id/transfer', async (c) => {
  need(c, 'admin.users'); const u = await target(c, c.req.param('id')), d = await body(c, z.object({ to: z.string() })), db = c.get('db')
  const to = (await db.query('SELECT * FROM users WHERE id = $1 AND active', [d.to])).rows[0] || fail(400, 'Choose an active user.')
  const w = new Where(); w.and(`owner_id = ${w.p(u.id)}`).and(`status NOT IN ('won','lost')`); if (!to.all_brands) w.and(`brand_id = ANY(${w.p(to.brand_ids)})`)
  const n = await db.tx(async (q) => {
    const ids = (await q.query(`UPDATE leads SET owner_id = ${w.p(to.id)}, updated_at = now() ${w.sql} RETURNING id`, w.params)).rows.map((r) => r.id)
    await q.query('UPDATE tasks SET owner_id = $1 WHERE lead_id = ANY($2) AND done_at IS NULL', [to.id, ids]); await audit(c, 'Transferred leads', `${ids.length} from ${u.name} to ${to.name}`, q); return ids.length
  }); return c.json({ n })
})

/* roles */
admin.put('/roles/:key', async (c) => {
  need(c, 'admin.users'); const key = c.req.param('key'), d = await body(c, roleSchema), me = c.get('me')
  if (key === 'admin') fail(400, 'The Admin role always has every permission.')
  if (me.role !== 'admin' && (me.role === key || d.permissions.some((p) => !me.permissions.includes(p as never)))) fail(403, 'You can only grant permissions that you have yourself.')
  if (!/^[a-z0-9-]{2,40}$/.test(key)) fail(400, 'Use a simple role name.')
  await c.get('db').query('INSERT INTO roles (key,name,description,permissions) VALUES ($1,$2,$3,$4) ON CONFLICT (key) DO UPDATE SET name = $2, description = $3, permissions = $4', [key, d.name, d.description, JSON.stringify(d.permissions)])
  await audit(c, 'Changed role', `${d.name}: ${d.permissions.length} permissions`); return c.json({ ok: true })
})
admin.delete('/roles/:key', async (c) => {
  need(c, 'admin.users'); const key = c.req.param('key'); if (DEFAULT_ROLES.some((r) => r.key === key)) fail(400, 'Built-in roles cannot be deleted.')
  if ((await c.get('db').query('SELECT 1 FROM users WHERE role = $1', [key])).rows[0]) fail(400, 'Move everyone off this role before deleting it.')
  await c.get('db').query('DELETE FROM roles WHERE key = $1', [key]); await audit(c, 'Deleted role', key); return c.json({ ok: true })
})

/* websites */
admin.post('/brands', async (c) => {
  need(c, 'admin.brands'); const d = await body(c, z.object({ domains: z.array(z.string().trim().min(1).max(160)).min(1).max(60) })), db = c.get('db'), made: Row[] = []
  await db.tx(async (q) => {
    let n = (await q.query('SELECT count(*)::int AS n FROM brands')).rows[0].n
    for (const dom of d.domains) {
      const clean = dom.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase(), slug = slugify(clean.replace(/\.(co\.in|com|in|net|org|co|travel)$/, ''))
      if ((await q.query('SELECT 1 FROM brands WHERE slug = $1 OR domain = $2', [slug, clean])).rows[0]) continue
      const name = nameFromDomain(clean) || clean, [color, accent] = PALETTE[n++ % PALETTE.length], h = clean
      const scene = /dubai|uae|abu/.test(h) ? 'dubai' : /safari|corbet|tiger|jungle|wild|ranthambore|gir/.test(h) ? 'jungle' : /kerala|munnar/.test(h) ? 'kerala' : /rajasthan|jaipur|udaipur/.test(h) ? 'rajasthan' : /kashmir|srinagar/.test(h) ? 'kashmir' : /himachal|manali|shimla|ladakh|leh|nainital|uttarakhand|trek/.test(h) ? 'himalaya' : /goa|andaman|maldives|beach/.test(h) ? 'beach' : /bali|thai|vietnam/.test(h) ? 'temple' : /singapore|hongkong/.test(h) ? 'city' : /europe|swiss|paris/.test(h) ? 'alps' : /agra|taj|delhi|golden/.test(h) ? 'taj' : 'voyage'
      made.push(await insert(q, 'brands', { id: uid(), slug, name, domain: clean, data: JSON.stringify(brandData({ color, accent, scene, theme: scene === 'jungle' ? 'wilderness' : scene === 'rajasthan' || scene === 'taj' ? 'maharaja' : 'essential', quote_prefix: name.split(' ').map((x) => x[0]).join('').slice(0, 3).toUpperCase() || 'TD' })), capture_key: token(12) }))
    }
    await audit(c, 'Added websites', made.map((m) => m.domain).join(', '), q)
  }); return c.json({ added: made.length, brands: made.map((b) => brandOut(b, true)) })
})
admin.patch('/brands/:id', async (c) => {
  need(c, 'admin.brands'); const d = await body(c, brandSchema), db = c.get('db'), b = (await db.query('SELECT * FROM brands WHERE id = $1', [c.req.param('id')])).rows[0] || fail(404, 'This website no longer exists.')
  const { name = b.name, domain = b.domain, active = b.active, ...rest } = d
  const r = (await db.query('UPDATE brands SET name = $1, domain = $2, active = $3, data = $4 WHERE id = $5 RETURNING *', [name, domain, active, JSON.stringify({ ...b.data, ...rest }), b.id])).rows[0]
  await audit(c, 'Updated website', name); return c.json(brandOut(r, true))
})
admin.post('/brands/:id/key', async (c) => { need(c, 'admin.brands'); const k = token(12); const r = (await c.get('db').query('UPDATE brands SET capture_key = $1 WHERE id = $2 RETURNING name', [k, c.req.param('id')])).rows[0]; await audit(c, 'Replaced lead capture key', r?.name); return c.json({ capture_key: k }) })
/** Checks the set-up of the signed connection without sending anything. Says what is wrong, never a key or token. */
admin.get('/capture-check', async (c) => {
  need(c, 'admin.brands'); const { rows } = await c.get('db').query('SELECT id, slug, capture_key, active FROM brands ORDER BY created_at, slug')
  return c.json({ on: receiptsOn(), ready: c.get('receipts'), sites: rows.map((b) => ({ id: b.id, variable: tokenName(b.slug), problem: b.active ? tokenProblem(b, rows) : 'inactive' })) })
})
admin.delete('/brands/:id', async (c) => {
  need(c, 'admin.brands'); const db = c.get('db'), id = c.req.param('id')
  if ((await db.query('SELECT 1 FROM leads WHERE brand_id = $1 UNION ALL SELECT 1 FROM itineraries WHERE brand_id = $1 UNION ALL SELECT 1 FROM bookings WHERE brand_id = $1 UNION ALL SELECT 1 FROM invoices WHERE brand_id = $1 UNION ALL SELECT 1 FROM feedback WHERE brand_id = $1 LIMIT 1', [id])).rows[0]) fail(400, 'This website has leads or itineraries. Turn it off instead of deleting it.')
  await db.query('DELETE FROM campaigns WHERE brand_id = $1', [id]); const r = (await db.query('DELETE FROM brands WHERE id = $1 RETURNING name', [id])).rows[0]; await audit(c, 'Deleted website', r?.name); return c.json({ ok: true })
})

admin.put('/settings', async (c) => { need(c, 'admin.settings'); const d = await body(c, settingsSchema); await c.get('db').query('UPDATE settings SET data = data || $1::jsonb WHERE id = 1', [JSON.stringify(d)]); await audit(c, 'Changed company settings'); return c.json(d) })
admin.put('/payments', async (c) => {
  need(c, 'admin.settings'); const d = await body(c, paySchema)
  await c.get('db').tx(async (q) => {
    const old = ((await q.query('SELECT data FROM settings WHERE id = 1 FOR UPDATE')).rows[0].data.pay || []) as PayMethod[], line = (m: PayMethod) => `${payName(m)} ${m.account ? `ending ${m.account.slice(-4)}` : m.upi || m.url}`.trim()
    await q.query('UPDATE settings SET data = data || $1::jsonb WHERE id = 1', [JSON.stringify(d)])
    // Payment details are what fraud targets, so every change is spelled out.
    for (const m of d.pay) { const was = old.find((x) => x.id === m.id); if (!was) await audit(c, 'Added payment option', line(m), q); else if (JSON.stringify(was, Object.keys(m).sort()) !== JSON.stringify(m, Object.keys(m).sort())) await audit(c, 'Changed payment option', `${line(was)} → ${line(m)}${was.on !== m.on ? (m.on ? ', turned on' : ', turned off') : ''}`, q) }
    for (const m of old) if (!d.pay.some((x) => x.id === m.id)) await audit(c, 'Removed payment option', line(m), q)
  }); return c.json({ ok: true })
})
admin.get('/audit', async (c) => {
  need(c, 'admin.audit'); const w = new Where(), q = c.req.query(); if (q.user) w.and(`user_id = ${w.p(q.user)}`)
  return c.json({ audit: (await c.get('db').query(`SELECT * FROM audit ${w.sql} ORDER BY created_at DESC LIMIT 300`, w.params)).rows })
})
admin.post('/sample', async (c) => {
  need(c, 'admin.settings'); const d = await body(c, z.object({ on: z.boolean() })), id = c.get('me').id
  await c.get('db').tx(async (q) => { await clearSample(q); if (d.on) await loadSample(q, id); await audit(c, d.on ? 'Loaded sample data' : 'Removed sample data', '', q) }); return c.json({ ok: true })
})

/* campaigns */
export const campaigns = router()
campaigns.get('/', async (c) => {
  need(c, 'reports.view'); const me = c.get('me'), w = new Where(); if (!me.all_brands) w.and(`c.brand_id = ANY(${w.p(me.brand_ids)})`)
  const inRange = `lower(l.utm_campaign) = lower(c.utm_campaign) AND l.brand_id = c.brand_id AND (c.start_date IS NULL OR (l.created_at AT TIME ZONE 'Asia/Kolkata')::date >= c.start_date::date) AND (c.end_date IS NULL OR (l.created_at AT TIME ZONE 'Asia/Kolkata')::date <= c.end_date::date)`
  // Repeats and late arrivals are shown beside the lead count and never added to it.
  const late = c.get('receipts') ? `LEFT JOIN LATERAL (SELECT count(*) FILTER (WHERE r.repeat)::int AS again, count(*) FILTER (WHERE NOT r.repeat AND r.recorded_at > r.occurred_at + interval '10 minutes')::int AS late FROM capture_receipts r WHERE r.lead_id IS NOT NULL AND r.brand_id = c.brand_id AND lower(r.utm_campaign) = lower(c.utm_campaign) AND (c.start_date IS NULL OR (r.occurred_at AT TIME ZONE 'Asia/Kolkata')::date >= c.start_date::date) AND (c.end_date IS NULL OR (r.occurred_at AT TIME ZONE 'Asia/Kolkata')::date <= c.end_date::date)) r ON true` : ''
  const { rows } = await c.get('db').query(`SELECT c.*, x.leads, x.quoted, x.won, x.revenue${late ? ', r.again, r.late' : ''} FROM campaigns c LEFT JOIN LATERAL (SELECT count(*)::int AS leads, count(*) FILTER (WHERE l.status IN ('quoted','negotiation','won'))::int AS quoted, count(*) FILTER (WHERE l.status = 'won')::int AS won, COALESCE(sum(l.value) FILTER (WHERE l.status = 'won'),0) AS revenue FROM leads l WHERE ${inRange}) x ON true ${late} ${w.sql} ORDER BY c.active DESC, c.created_at DESC`, w.params)
  const u = scope(new Where(), me, 'l', 'leads.view_all'); u.and(`l.utm_campaign <> '' AND NOT EXISTS (SELECT 1 FROM campaigns c WHERE c.brand_id = l.brand_id AND lower(c.utm_campaign) = lower(l.utm_campaign))`)
  return c.json({ campaigns: rows, untracked: (await c.get('db').query(`SELECT l.brand_id, l.utm_campaign, max(l.source) AS source, count(*)::int AS leads FROM leads l ${u.sql} GROUP BY 1,2 ORDER BY 4 DESC LIMIT 12`, u.params)).rows })
})
campaigns.post('/', async (c) => { need(c, 'campaigns.manage'); const d = await body(c, campaignSchema.required({ brand_id: true, name: true, utm_campaign: true })); if (!canBrand(c.get('me'), d.brand_id)) fail(403, 'You do not have access to this website.'); return c.json(await insert(c.get('db'), 'campaigns', { ...d, id: uid() })) })
async function camp(c: Parameters<typeof need>[0], id: string) { need(c, 'campaigns.manage'); const r = (await c.get('db').query('SELECT * FROM campaigns WHERE id = $1', [id])).rows[0]; if (!r || !canBrand(c.get('me'), r.brand_id)) fail(404, 'This campaign no longer exists.'); return r }
campaigns.patch('/:id', async (c) => {
  const r = await camp(c, c.req.param('id')), d = await body(c, campaignSchema); if (d.brand_id && !canBrand(c.get('me'), d.brand_id)) fail(403, 'You do not have access to this website.')
  const w = new Where(), set = setClause(w, d, ['brand_id', 'name', 'utm_campaign', 'platform', 'spend', 'start_date', 'end_date', 'active']); if (set.length) await c.get('db').query(`UPDATE campaigns SET ${set.join(', ')} WHERE id = ${w.p(r.id)}`, w.params); return c.json({ ok: true })
})
campaigns.delete('/:id', async (c) => { const r = await camp(c, c.req.param('id')); await c.get('db').query('DELETE FROM campaigns WHERE id = $1', [r.id]); return c.json({ ok: true }) })

/* dashboard */
export const dashboard = router()
dashboard.get('/', async (c) => {
  const me = c.get('me'), db = c.get('db'), q = c.req.query(), today = todayIST(), day = /^\d{4}-\d\d-\d\d$/
  const to = day.test(q.to || '') ? q.to! : today, from = day.test(q.from || '') ? q.from! : addDays(today, -29)
  const len = Math.max(1, Math.round((+new Date(to) - +new Date(from)) / 864e5) + 1), pFrom = addDays(from, -len), pTo = addDays(from, -1)
  const wide = can(me, 'reports.view')
  const mk = (a: string) => { const w = new Where(); if (!me.all_brands) w.and(`${a}.brand_id = ANY(${w.p(me.brand_ids)})`); if (!wide) w.and(`${a}.owner_id = ${w.p(me.id)}`); if (q.brand) w.and(`${a}.brand_id = ${w.p(q.brand)}`); return w }
  const D = (col: string) => `(${col} AT TIME ZONE 'Asia/Kolkata')::date`
  const run = (sql: (w: Where) => string, a = 'l') => { const w = mk(a); const s = sql(w); return db.query(s, w.params).then((r) => r.rows) }
  const range = (w: Where, col: string, a = from, b = to) => { w.and(`${D(col)} BETWEEN ${w.p(a)}::date AND ${w.p(b)}::date`); return w.sql }
  const [cur, prev, bk, bkPrev, open, trend, wonTrend, brands, sources, stages, lost, dest, agents, due, trips, resp] = await Promise.all([
    run((w) => `SELECT count(*)::int AS leads, count(*) FILTER (WHERE l.status = 'won')::int AS won, count(*) FILTER (WHERE l.status IN ('quoted','negotiation','won') )::int AS quoted FROM leads l ${range(w, 'l.created_at')}`),
    run((w) => `SELECT count(*)::int AS leads, count(*) FILTER (WHERE l.status = 'won')::int AS won FROM leads l ${range(w, 'l.created_at', pFrom, pTo)}`),
    run((w) => { w.and(`b.status <> 'cancelled'`); return `SELECT count(*)::int AS n, round(COALESCE(sum(b.total * b.fx),0)) AS value, round(COALESCE(sum(b.total * b.fx - b.cost) FILTER (WHERE b.cost > 0),0)) AS margin FROM bookings b ${range(w, 'b.created_at')}` }, 'b'),
    run((w) => { w.and(`b.status <> 'cancelled'`); return `SELECT count(*)::int AS n, round(COALESCE(sum(b.total * b.fx),0)) AS value FROM bookings b ${range(w, 'b.created_at', pFrom, pTo)}` }, 'b'),
    run((w) => { w.and(`l.status NOT IN ('won','lost')`); return `SELECT count(*)::int AS n, COALESCE(sum(l.value),0) AS value, count(*) FILTER (WHERE l.status = 'new')::int AS fresh, count(*) FILTER (WHERE l.owner_id IS NULL)::int AS unassigned FROM leads l ${w.sql}` }),
    run((w) => `SELECT to_char(${D('l.created_at')}, 'YYYY-MM-DD') AS d, count(*)::int AS n FROM leads l ${range(w, 'l.created_at')} GROUP BY 1 ORDER BY 1`),
    run((w) => { w.and(`b.status <> 'cancelled'`); return `SELECT to_char(${D('b.created_at')}, 'YYYY-MM-DD') AS d, count(*)::int AS n FROM bookings b ${range(w, 'b.created_at')} GROUP BY 1 ORDER BY 1` }, 'b'),
    run((w) => `SELECT l.brand_id AS k, count(*)::int AS leads, count(*) FILTER (WHERE l.status = 'won')::int AS won, COALESCE(sum(l.value) FILTER (WHERE l.status = 'won'),0) AS value FROM leads l ${range(w, 'l.created_at')} GROUP BY 1 ORDER BY 2 DESC`),
    run((w) => `SELECT l.source AS k, count(*)::int AS leads, count(*) FILTER (WHERE l.status = 'won')::int AS won, COALESCE(sum(l.value) FILTER (WHERE l.status = 'won'),0) AS value FROM leads l ${range(w, 'l.created_at')} GROUP BY 1 ORDER BY 2 DESC`),
    run((w) => `SELECT l.status AS k, count(*)::int AS n, COALESCE(sum(l.value),0) AS value FROM leads l ${range(w, 'l.created_at')} GROUP BY 1`),
    run((w) => { w.and(`l.status = 'lost' AND l.lost_reason <> ''`); return `SELECT l.lost_reason AS k, count(*)::int AS leads FROM leads l ${range(w, 'l.created_at')} GROUP BY 1 ORDER BY 2 DESC LIMIT 6` }),
    run((w) => { w.and(`l.destination <> ''`); return `SELECT l.destination AS k, count(*)::int AS leads, count(*) FILTER (WHERE l.status = 'won')::int AS won, COALESCE(sum(l.value) FILTER (WHERE l.status = 'won'),0) AS value FROM leads l ${range(w, 'l.created_at')} GROUP BY 1 ORDER BY 2 DESC LIMIT 8` }),
    run((w) => { w.and('l.owner_id IS NOT NULL'); return `SELECT l.owner_id AS k, count(*)::int AS leads, count(*) FILTER (WHERE l.status = 'won')::int AS won, COALESCE(sum(l.value) FILTER (WHERE l.status = 'won'),0) AS value, percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM l.first_response_at - l.created_at) / 60) AS response FROM leads l ${range(w, 'l.created_at')} GROUP BY 1 ORDER BY 4 DESC, 3 DESC` }),
    run((w) => { w.and(`b.status <> 'cancelled'`); return `SELECT round(COALESCE(sum(GREATEST(b.total - p.paid, 0) * b.fx),0)) AS value, count(*) FILTER (WHERE b.total - p.paid > 0.005)::int AS n FROM bookings b CROSS JOIN LATERAL (SELECT COALESCE(sum(amount),0) AS paid FROM payments WHERE booking_id = b.id) p ${w.sql}` }, 'b'),
    run((w) => { w.and(`b.status = 'confirmed' AND b.start_date >= ${w.p(today)}`); return `SELECT b.id, b.ref, b.customer, b.destination, b.start_date, b.end_date, b.brand_id FROM bookings b ${w.sql} ORDER BY b.start_date LIMIT 5` }, 'b'),
    run((w) => { w.and('l.first_response_at IS NOT NULL'); return `SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM l.first_response_at - l.created_at) / 60) AS m FROM leads l ${range(w, 'l.created_at')}` }),
  ])
  const month = today.slice(0, 7) + '-01', target = (await db.query(`SELECT round(COALESCE(sum(total * fx),0)) AS v FROM bookings WHERE owner_id = $1 AND status <> 'cancelled' AND ${D('created_at')} >= $2::date`, [me.id, month])).rows[0].v
  if (!can(me, 'costing.view')) delete bk[0].margin
  return c.json({ from, to, wide, cur: cur[0], prev: prev[0], booked: bk[0], booked_prev: bkPrev[0], open: open[0], trend, won_trend: wonTrend, brands, sources, stages, lost, destinations: dest, agents: wide ? agents : [], due: due[0], departures: trips, response: resp[0]?.m ?? null, month_booked: target })
})
