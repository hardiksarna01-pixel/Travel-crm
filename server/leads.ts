import { z } from 'zod'
import { insert, insertAll, setClause, Where, type Q, type Row } from './db'
import { audit, body, can, canBrand, fail, getBooking, getLead, log, need, needBrand, NO_OWNER, router, scope } from './ctx'
import { leadFields, leadNew, taskSchema } from './schemas'
import { STAGE_LABEL, type Me } from '../shared/types'
import { phoneDigits, uid } from '../shared/format'
import { nextStep, startPlan, stopPlans } from './follow'

const EDITABLE = ['brand_id', 'name', 'phone', 'phone_norm', 'email', 'city', 'destination', 'travel_date', 'service', 'nights', 'adults', 'children', 'budget', 'currency', 'status', 'priority', 'source', 'message', 'owner_id', 'lost_reason', 'value', 'first_response_at', 'closed_at'] as const
const NEXT = `(SELECT due_at FROM tasks t WHERE t.lead_id = l.id AND t.done_at IS NULL ORDER BY due_at LIMIT 1) AS next_task_at,
  (SELECT title FROM tasks t WHERE t.lead_id = l.id AND t.done_at IS NULL ORDER BY due_at LIMIT 1) AS next_task_title, (SELECT count(*)::int FROM itineraries i WHERE i.lead_id = l.id) AS itinerary_count`

/** One state per lead, as described in LEAD_STATES. Money comes first, then a lost lead, then how keen they are. All amounts are in rupees. */
export const STATE = `CROSS JOIN LATERAL (SELECT CASE
    WHEN m.live > 0 AND m.paid > 0 THEN CASE WHEN m.paid >= m.total - 0.5 THEN 'paid' ELSE 'part' END
    WHEN l.status = 'lost' OR (m.live = 0 AND m.gone > 0) THEN 'lost'
    WHEN m.live > 0 OR l.status = 'won' OR v.accepted THEN 'about'
    WHEN l.priority = 'hot' OR v.opened > now() - interval '3 days' THEN 'hot'
    WHEN l.priority = 'cold' THEN 'cold'
    WHEN l.status = 'new' THEN 'new'
    WHEN l.status = 'negotiation' THEN 'hot'
    WHEN l.last_activity_at < now() - interval '14 days' THEN 'cold'
    ELSE 'warm' END AS state, m.got AS paid, CASE WHEN m.live > 0 THEN round(GREATEST(m.total - m.paid, 0)) ELSE l.value END AS due
  FROM (SELECT count(*) FILTER (WHERE b.status <> 'cancelled') AS live, count(*) FILTER (WHERE b.status = 'cancelled') AS gone, COALESCE(sum(b.total * b.fx) FILTER (WHERE b.status <> 'cancelled'), 0) AS total,
      COALESCE(sum((SELECT sum(p.amount) FROM payments p WHERE p.booking_id = b.id) * b.fx) FILTER (WHERE b.status <> 'cancelled'), 0) AS paid, COALESCE(sum((SELECT sum(p.inr) FROM payments p WHERE p.booking_id = b.id)) FILTER (WHERE b.status <> 'cancelled'), 0) AS got FROM bookings b WHERE b.lead_id = l.id) m,
    (SELECT COALESCE(bool_or(i.status = 'accepted'), false) AS accepted, max(i.last_viewed_at) AS opened FROM itineraries i WHERE i.lead_id = l.id) v) st`

function filters(me: Me, q: Record<string, string | undefined>) {
  const w = scope(new Where(), me, 'l', 'leads.view_all')
  if (q.brand) w.and(`l.brand_id = ${w.p(q.brand)}`)
  if (q.owner) w.and(q.owner === 'none' ? NO_OWNER : `l.owner_id = ${w.p(q.owner === 'me' ? me.id : q.owner)}`)
  if (q.service) w.and(`l.service = ${w.p(q.service)}`)
  if (q.source) w.and(`l.source = ${w.p(q.source)}`)
  if (q.state) w.and(`st.state = ANY(${w.p(q.state.split(','))})`)
  if (q.priority) w.and(`l.priority = ${w.p(q.priority)}`)
  if (q.status) w.and(`l.status = ANY(${w.p(q.status.split(','))})`)
  if (q.from) w.and(`(l.created_at AT TIME ZONE 'Asia/Kolkata')::date >= ${w.p(q.from)}::date`)
  if (q.to) w.and(`(l.created_at AT TIME ZONE 'Asia/Kolkata')::date <= ${w.p(q.to)}::date`)
  if (q.q) {
    const like = w.p(`%${q.q.replace(/[\\%_]/g, '\\$&')}%`), digits = q.q.replace(/\D/g, '')
    w.and(`(l.name ILIKE ${like} OR l.email ILIKE ${like} OR l.destination ILIKE ${like} OR l.city ILIKE ${like} ${digits.length >= 3 ? `OR l.phone_norm LIKE ${w.p(`%${digits}%`)}` : ''} ${/^#?\d{1,8}$/.test(q.q) ? `OR l.ref = ${w.p(+digits)}` : ''})`)
  }
  return w
}
/** Any real contact counts as the first response. */
const respond = (q: Q, id: string) => q.query('UPDATE leads SET first_response_at = COALESCE(first_response_at, now()), last_activity_at = now(), updated_at = now() WHERE id = $1', [id])

async function needOwner(q: Q, id: string | null | undefined, brand: string) {
  if (!id) return
  const u = (await q.query('SELECT all_brands, brand_ids, active FROM users WHERE id = $1', [id])).rows[0]
  if (!u?.active) fail(400, 'That user is not active.')
  if (!u.all_brands && !u.brand_ids.includes(brand)) fail(400, 'That user does not have access to this website.')
}

export const leads = router()

leads.get('/', async (c) => {
  const q = c.req.query(), me = c.get('me'), db = c.get('db'), w = filters(me, q)
  if (q.view === 'board') {
    const [counts, rows] = await Promise.all([
      db.query(`SELECT l.status, count(*)::int AS n, COALESCE(sum(l.value),0) AS value FROM leads l ${STATE} ${w.sql} GROUP BY 1`, w.params),
      db.query(`SELECT * FROM (SELECT l.*, st.state, st.due, ${NEXT}, row_number() OVER (PARTITION BY l.status ORDER BY l.last_activity_at DESC) AS rn FROM leads l ${STATE} ${w.sql}) x WHERE rn <= 40 ORDER BY last_activity_at DESC`, w.params),
    ])
    return c.json({ counts: Object.fromEntries(counts.rows.map((r) => [r.status, { n: r.n, value: r.value }])), leads: rows.rows })
  }
  const sort = ({ created: 'l.created_at DESC', activity: 'l.last_activity_at DESC', value: 'l.value DESC', travel: 'l.travel_date ASC NULLS LAST', name: 'l.name ASC', due: 'st.due DESC' } as Record<string, string>)[q.sort || ''] || 'l.created_at DESC'
  const page = Math.max(1, +(q.page || 1) || 1), size = 50
  const [n, rows] = await Promise.all([
    db.query(`SELECT count(*)::int AS n FROM leads l ${STATE} ${w.sql}`, w.params),
    db.query(`SELECT l.*, st.state, st.due, ${NEXT} FROM leads l ${STATE} ${w.sql} ORDER BY ${sort}, l.id LIMIT ${size} OFFSET ${(page - 1) * size}`, w.params),
  ])
  return c.json({ total: n.rows[0].n, page, size, leads: rows.rows })
})

/** How many leads are in each state, with the other filters applied. Used by the dashboard and the leads page. */
leads.get('/states', async (c) => {
  const w = filters(c.get('me'), { ...c.req.query(), state: undefined })
  const { rows } = await c.get('db').query(`SELECT st.state AS k, count(*)::int AS n, COALESCE(sum(CASE st.state WHEN 'paid' THEN st.paid WHEN 'part' THEN st.due WHEN 'about' THEN st.due ELSE l.value END), 0) AS amount FROM leads l ${STATE} ${w.sql} GROUP BY 1`, w.params)
  return c.json({ states: rows })
})

/** Rows for a download. The browser turns them into Excel, CSV or contacts, so a long list never hits the size limit of one response. */
leads.post('/export', async (c) => {
  need(c, 'leads.export')
  const d = await body(c, z.object({ filters: z.record(z.string(), z.string().max(200)).default({}), ids: z.array(z.string()).max(2000).optional(), layout: z.string().max(40).default(''), after: z.number().int().min(0).default(0) }))
  const w = filters(c.get('me'), d.filters), db = c.get('db')
  if (d.ids) w.and(`l.id = ANY(${w.p(d.ids)})`)
  if (!d.after) { const n = (await db.query(`SELECT count(*)::int AS n FROM leads l ${STATE} ${w.sql}`, w.params)).rows[0].n; await audit(c, 'Exported leads', `${n} leads${d.layout ? `, ${d.layout}` : ''}`) }
  if (d.after) w.and(`l.ref < ${w.p(d.after)}`)
  const { rows } = await db.query(`SELECT l.ref, b.name AS website, l.name, l.phone, l.phone_norm, l.email, l.city, l.destination, l.service, l.travel_date, l.nights, l.adults, l.children, l.budget, l.currency, l.status, st.state, st.due, l.priority, l.source, l.utm_source, l.utm_medium, l.utm_campaign, l.page_url, COALESCE(u.name, '') AS owner, COALESCE(u.email, '') AS owner_email, l.value, l.lost_reason, l.message, l.created_at
    FROM leads l JOIN brands b ON b.id = l.brand_id LEFT JOIN users u ON u.id = l.owner_id ${STATE} ${w.sql} ORDER BY l.ref DESC LIMIT 4000`, w.params)
  return c.json({ rows, more: rows.length === 4000 })
})

leads.get('/check', async (c) => {
  const p = phoneDigits(c.req.query('phone') || ''); if (p.length < 8) return c.json({ matches: [] })
  const w = scope(new Where(), c.get('me'), 'l', 'leads.view_all'); w.and(`l.phone_norm = ${w.p(p)}`)
  return c.json({ matches: (await c.get('db').query(`SELECT l.id, l.ref, l.name, l.status, l.destination, l.owner_id, l.created_at FROM leads l ${w.sql} ORDER BY l.created_at DESC LIMIT 5`, w.params)).rows })
})

leads.post('/', async (c) => {
  need(c, 'leads.edit')
  const d = await body(c, leadNew), me = c.get('me'), db = c.get('db'); needBrand(c, d.brand_id)
  if (!can(me, 'leads.assign') || d.owner_id === undefined) d.owner_id = me.id
  await needOwner(db, d.owner_id, d.brand_id)
  const row = await db.tx(async (q) => {
    const r = await insert(q, 'leads', { id: uid(), ...d, phone_norm: phoneDigits(d.phone || '') })
    await log(q, r.id, me.id, 'created', `Added by ${me.name}`); if (r.status === 'new' || r.status === 'contacted') await startPlan(q, 'lead', r as never); return r
  })
  return c.json(row)
})

const importRow = leadFields.omit({ brand_id: true, owner_id: true }).extend({ name: z.string().trim().min(1).max(120), brand_id: z.string(), owner_id: z.string().nullable(), created_at: z.string().datetime().optional() })
leads.post('/import', async (c) => {
  need(c, 'leads.import')
  const d = await body(c, z.object({ import_id: z.string().max(40).optional(), name: z.string().trim().max(200).default('Leads'), source: z.string().trim().max(40).default('Import'), share: z.boolean().default(false), duplicates: z.enum(['fill', 'skip', 'add']).default('fill'), rows: z.array(importRow).min(1).max(500) }))
  const me = c.get('me'), db = c.get('db'), brands = [...new Set(d.rows.map((r) => r.brand_id))]
  for (const b of brands) { needBrand(c, b); for (const o of new Set(d.rows.filter((r) => r.brand_id === b).map((r) => r.owner_id))) { if (o !== me.id && o && !can(me, 'leads.assign')) fail(403, 'Only managers can assign leads to someone else.'); await needOwner(db, o, b) } }
  const results: { r: 'added' | 'filled' | 'skipped'; id?: string; ref?: number; name?: string }[] = []
  const id = await db.tx(async (q) => {
    if (d.import_id && !(await q.query('SELECT 1 FROM imports WHERE id = $1 AND user_id = $2 AND undone_at IS NULL', [d.import_id, me.id])).rows[0]) fail(404, 'This import was undone or belongs to someone else.')
    const imp = d.import_id || (await insert(q, 'imports', { id: uid(), kind: 'leads', name: d.name || 'Leads', user_id: me.id })).id
    // Turn-taking starts from whoever has waited longest, then goes round in order.
    const turns = new Map<string, (string | null)[]>()
    if (d.share) for (const b of brands) {
      const ids = (await q.query('SELECT data FROM brands WHERE id = $1', [b])).rows[0]?.data.assign_user_ids || [], team = (await q.query('SELECT u.id FROM users u WHERE u.id = ANY($1) AND u.active AND (u.all_brands OR $2 = ANY(u.brand_ids)) ORDER BY (SELECT max(created_at) FROM leads l WHERE l.brand_id = $2 AND l.owner_id = u.id) NULLS FIRST, u.name', [ids, b])).rows.map((r) => r.id)
      turns.set(b, team)
    }
    const phones = d.rows.map((r) => phoneDigits(r.phone || '')).filter(Boolean), mails = d.rows.map((r) => (r.email || '').toLowerCase()).filter(Boolean), seen = new Map<string, Row>()
    const key = (b: string, x: string) => `${b}|${x}`
    for (const l of (await q.query(`SELECT * FROM leads WHERE brand_id = ANY($1) AND ((phone_norm <> '' AND phone_norm = ANY($2)) OR (email <> '' AND lower(email) = ANY($3))) ORDER BY created_at`, [brands, phones, mails])).rows) { if (l.phone_norm) seen.set(key(l.brand_id, l.phone_norm), l); if (l.email) seen.set(key(l.brand_id, l.email.toLowerCase()), l) }
    // An existing lead is named only to people who may open it.
    const who = (l: Row) => !l.fresh && (can(me, 'leads.view_all') || l.owner_id === me.id) ? { id: l.id, ref: l.ref, name: l.name } : {}
    const add: Row[] = [], acts: Row[] = [], note = (lead_id: string, type: string, text: string) => acts.push({ id: uid(), lead_id, user_id: me.id, type, body: text })
    for (const r of d.rows) {
      const phone = phoneDigits(r.phone || ''), mail = (r.email || '').toLowerCase(), old = d.duplicates === 'add' ? undefined : (phone && seen.get(key(r.brand_id, phone))) || (mail && seen.get(key(r.brand_id, mail))) || undefined
      if (old) {
        const fill: Row = {}
        if (d.duplicates === 'fill') for (const k of ['phone', 'email', 'city', 'destination', 'travel_date', 'nights', 'budget', 'utm_source', 'utm_medium', 'utm_campaign', 'page_url'] as const) if (r[k] && !old[k]) fill[k] = r[k]
        if (fill.budget) fill.currency = r.currency || 'INR'
        if (d.duplicates === 'fill' && r.name && /^(name not given|website visitor)$/i.test(old.name) && !/^name not given$/i.test(r.name)) fill.name = r.name
        if (fill.phone) fill.phone_norm = phone
        const more = d.duplicates === 'fill' && r.message && !String(old.message).includes(r.message) ? r.message : ''
        if (!old.fresh && (Object.keys(fill).length || more)) {
          if (Object.keys(fill).length) { const w = new Where(), set = setClause(w, fill, [...EDITABLE, 'utm_source', 'utm_medium', 'utm_campaign', 'page_url']); await q.query(`UPDATE leads SET ${set.join(', ')}, updated_at = now() WHERE id = ${w.p(old.id)}`, w.params); Object.assign(old, fill) }
          note(old.id, 'note', [`Details added from ${d.name}`, more].filter(Boolean).join('\n')); results.push({ r: 'filled', ...who(old) })
        } else results.push({ r: 'skipped', ...who(old) })
        continue
      }
      const at = r.created_at && +new Date(r.created_at) <= Date.now() + 6e4 ? r.created_at : new Date().toISOString(), team = d.share ? turns.get(r.brand_id) : undefined, owner = r.owner_id ?? (team?.length ? team[0] : null)
      if (team?.length && !r.owner_id) team.push(team.shift()!)
      const status = r.status || 'new', l: Row = {
        id: uid(), brand_id: r.brand_id, name: r.name, phone: r.phone || '', phone_norm: phone, email: r.email || '', city: r.city || '', destination: r.destination || '', travel_date: r.travel_date || null, service: r.service || 'package', nights: r.nights ?? null, adults: r.adults ?? 2, children: r.children ?? 0, budget: r.budget ?? null, currency: r.currency || 'INR',
        status, priority: r.priority || 'warm', source: r.source || d.source || 'Import', message: r.message || '', owner_id: owner, lost_reason: status === 'lost' ? r.lost_reason || '' : '', value: r.value ?? 0, utm_source: r.utm_source || '', utm_medium: r.utm_medium || '', utm_campaign: r.utm_campaign || '', page_url: r.page_url || '',
        created_at: at, last_activity_at: at, closed_at: status === 'won' || status === 'lost' ? at : null, import_id: imp,
      }
      add.push(l); note(l.id, 'created', `Imported from ${d.name}`); results.push({ r: 'added', id: l.id })
      if (phone) seen.set(key(r.brand_id, phone), { ...l, fresh: true }); if (mail) seen.set(key(r.brand_id, mail), { ...l, fresh: true })
    }
    await insertAll(q, 'leads', add); await insertAll(q, 'activities', acts)
    const n = (k: string) => results.filter((x) => x.r === k).length
    await q.query('UPDATE imports SET added = added + $2, updated = updated + $3, skipped = skipped + $4 WHERE id = $1', [imp, n('added'), n('filled'), n('skipped')])
    if (!d.import_id) await audit(c, 'Imported leads', d.name, q)
    return imp as string
  })
  return c.json({ import_id: id, results })
})
leads.get('/imports', async (c) => {
  need(c, 'leads.import'); const me = c.get('me')
  return c.json((await c.get('db').query(`SELECT i.*, u.name AS user_name, (SELECT count(*)::int FROM leads l WHERE l.import_id = i.id) AS here FROM imports i LEFT JOIN users u ON u.id = i.user_id WHERE i.kind = 'leads' AND ($1 OR i.user_id = $2) ORDER BY i.created_at DESC LIMIT 20`, [can(me, 'leads.view_all') && me.all_brands, me.id])).rows)
})
/** Takes back an import. Leads someone has already worked on stay. */
leads.delete('/imports/:id', async (c) => {
  need(c, 'leads.import'); const me = c.get('me'), id = c.req.param('id')
  return c.json(await c.get('db').tx(async (q) => {
    const i = (await q.query(`SELECT * FROM imports WHERE id = $1 AND kind = 'leads'`, [id])).rows[0]; if (!i || (i.user_id !== me.id && !can(me, 'leads.delete'))) fail(404, 'This import does not exist, or someone else made it.')
    const out = await q.query(`DELETE FROM leads l WHERE l.import_id = $1 AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.lead_id = l.id AND a.type <> 'created') AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.lead_id = l.id) AND NOT EXISTS (SELECT 1 FROM itineraries x WHERE x.lead_id = l.id) AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.lead_id = l.id) RETURNING l.id`, [id])
    const kept = (await q.query('SELECT count(*)::int AS n FROM leads WHERE import_id = $1', [id])).rows[0].n
    await q.query('UPDATE imports SET undone_at = now() WHERE id = $1', [id]); await audit(c, 'Took back an import', `${i.name}: ${out.rows.length} leads removed, ${kept} kept`, q)
    return { removed: out.rows.length, kept }
  }))
})

async function applyPatch(q: Q, me: Me, lead: Row, d: Row) {
  const p: Row = { ...d }
  if (p.phone !== undefined) p.phone_norm = phoneDigits(p.phone)
  if (p.owner_id !== undefined && p.owner_id !== lead.owner_id) {
    if (!can(me, 'leads.assign')) fail(403, 'Only managers can reassign leads.')
    await needOwner(q, p.owner_id, p.brand_id || lead.brand_id)
    const n = p.owner_id ? (await q.query('SELECT name FROM users WHERE id = $1', [p.owner_id])).rows[0]?.name : 'nobody'
    await log(q, lead.id, me.id, 'assigned', `Assigned to ${n}`)
    if (p.owner_id) await q.query('UPDATE tasks SET owner_id = $1 WHERE lead_id = $2 AND done_at IS NULL', [p.owner_id, lead.id])
  } else delete p.owner_id
  const moved = p.status && p.status !== lead.status
  if (moved) {
    await log(q, lead.id, me.id, 'stage', `${STAGE_LABEL[lead.status as 'new']} → ${STAGE_LABEL[p.status as 'new']}${p.status === 'lost' && p.lost_reason ? ` (${p.lost_reason})` : ''}`)
    p.closed_at = p.status === 'won' || p.status === 'lost' ? new Date() : null
    if (p.status !== 'lost') p.lost_reason = ''
    if (!lead.first_response_at && p.status !== 'new') p.first_response_at = new Date()
  }
  const w = new Where(), set = setClause(w, p, EDITABLE)
  if (!set.length) return lead
  const r = (await q.query(`UPDATE leads SET ${set.join(', ')}, updated_at = now()${moved ? ', last_activity_at = now()' : ''} WHERE id = ${w.p(lead.id)} RETURNING *`, w.params)).rows[0]
  if (moved && ['negotiation', 'won', 'lost'].includes(r.status)) await stopPlans(q, lead.id)
  else if (!lead.owner_id && r.owner_id && ['new', 'contacted'].includes(r.status)) await startPlan(q, 'lead', r as never)
  return r
}

leads.post('/bulk', async (c) => {
  need(c, 'leads.edit')
  const d = await body(c, z.object({ ids: z.array(z.string()).min(1).max(500), patch: leadFields.pick({ status: true, owner_id: true, priority: true, lost_reason: true }).optional(), remove: z.boolean().optional() }))
  const me = c.get('me'), w = scope(new Where(), me, 'l', 'leads.view_all'); w.and(`l.id = ANY(${w.p(d.ids)})`)
  if (d.remove) need(c, 'leads.delete')
  const n = await c.get('db').tx(async (q) => {
    const { rows } = await q.query(`SELECT l.* FROM leads l ${w.sql}`, w.params)
    if (d.remove) { await q.query('DELETE FROM leads WHERE id = ANY($1)', [rows.map((r) => r.id)]); await audit(c, 'Deleted leads', rows.map((r) => r.name).join(', ').slice(0, 500), q) }
    else for (const r of rows) await applyPatch(q, me, r, d.patch || {})
    return rows.length
  })
  return c.json({ n })
})

leads.get('/:id', async (c) => {
  const lead = await getLead(c, c.req.param('id')), db = c.get('db'), me = c.get('me')
  const dup = scope(new Where(), me, 'l', 'leads.view_all'); dup.and(`l.phone_norm = ${dup.p(lead.phone_norm)} AND l.phone_norm <> '' AND l.id <> ${dup.p(lead.id)}`)
  const [a, t, i, b, o, st, ok] = await Promise.all([
    db.query('SELECT * FROM activities WHERE lead_id = $1 ORDER BY created_at DESC, id LIMIT 200', [lead.id]),
    db.query('SELECT * FROM tasks WHERE lead_id = $1 ORDER BY done_at IS NOT NULL, due_at', [lead.id]),
    db.query('SELECT id, ref, brand_id, title, destination, status, theme, total, currency, fx, share_token, view_count, last_viewed_at, updated_at, created_at, doc->>\'nights\' AS nights FROM itineraries WHERE lead_id = $1 ORDER BY updated_at DESC', [lead.id]),
    db.query('SELECT id, ref, total, currency, fx, status FROM bookings WHERE lead_id = $1', [lead.id]),
    db.query(`SELECT l.id, l.ref, l.name, l.destination, l.status, l.brand_id, l.created_at FROM leads l ${dup.sql} ORDER BY l.created_at DESC LIMIT 10`, dup.params),
    db.query(`SELECT st.state, st.due FROM leads l ${STATE} WHERE l.id = $1`, [lead.id]),
    db.query('SELECT consent AS given, consent_text AS text, created_at AS at FROM enquiries WHERE lead_id = $1 AND consent IS NOT NULL ORDER BY created_at DESC, id LIMIT 1', [lead.id]),
  ])
  return c.json({ lead: { ...lead, ...st.rows[0] }, activities: a.rows, tasks: t.rows, itineraries: i.rows, bookings: b.rows, others: o.rows, consent: ok.rows[0] || null })
})
leads.patch('/:id', async (c) => {
  need(c, 'leads.edit')
  const lead = await getLead(c, c.req.param('id')), d = await body(c, leadFields)
  if (d.brand_id && d.brand_id !== lead.brand_id) needBrand(c, d.brand_id)
  return c.json(await c.get('db').tx((q) => applyPatch(q, c.get('me'), lead, d)))
})
leads.delete('/:id', async (c) => {
  need(c, 'leads.delete'); const lead = await getLead(c, c.req.param('id'))
  await c.get('db').query('DELETE FROM leads WHERE id = $1', [lead.id]); await audit(c, 'Deleted lead', `#${lead.ref} ${lead.name}`); return c.json({ ok: true })
})
leads.post('/:id/activities', async (c) => {
  need(c, 'leads.edit')
  const lead = await getLead(c, c.req.param('id')), me = c.get('me')
  const d = await body(c, z.object({ type: z.enum(['note', 'call', 'whatsapp', 'email', 'meeting', 'no_answer']), body: z.string().trim().max(4000).default('') }))
  if (d.type === 'note' && !d.body) fail(400, 'Write a note first.')
  await c.get('db').tx(async (q) => {
    await log(q, lead.id, me.id, d.type, d.body)
    if (d.type === 'note') await q.query('UPDATE leads SET last_activity_at = now() WHERE id = $1', [lead.id])
    else {
      if (d.type === 'call' || d.type === 'meeting') await stopPlans(q, lead.id) // They spoke, so the canned steps no longer fit.
      await respond(q, lead.id); if (lead.status === 'new' && d.type !== 'no_answer') await applyPatch(q, me, { ...lead, first_response_at: lead.first_response_at || new Date() }, { status: 'contacted' })
    }
  })
  return c.json({ ok: true })
})

/* ---------- follow-ups ---------- */
export const tasks = router()
tasks.get('/', async (c) => {
  const me = c.get('me'), q = c.req.query(), w = new Where()
  if (q.owner === 'all' && can(me, 'leads.view_all')) { if (!me.all_brands) w.and(`(COALESCE(l.brand_id, b.brand_id) IS NULL OR COALESCE(l.brand_id, b.brand_id) = ANY(${w.p(me.brand_ids)}))`) } else w.and(`t.owner_id = ${w.p(me.id)}`)
  w.and(q.done ? 't.done_at > now() - interval \'14 days\'' : 't.done_at IS NULL')
  return c.json({ tasks: (await c.get('db').query(`SELECT t.*, COALESCE(b.customer, l.name) AS lead_name, COALESCE(NULLIF(b.phone, ''), l.phone) AS lead_phone, COALESCE(b.brand_id, l.brand_id) AS brand_id, COALESCE(NULLIF(b.destination, ''), l.destination) AS destination, l.status AS lead_status FROM tasks t LEFT JOIN leads l ON l.id = t.lead_id LEFT JOIN bookings b ON b.id = t.booking_id ${w.sql} ORDER BY ${q.done ? 't.done_at DESC' : 't.due_at'} LIMIT 300`, w.params)).rows })
})
tasks.post('/', async (c) => {
  need(c, 'leads.edit'); const d = await body(c, taskSchema.required({ title: true, due_at: true })), me = c.get('me'), db = c.get('db')
  const lead = d.lead_id ? await getLead(c, d.lead_id) : null
  const owner = d.owner_id && can(me, 'leads.assign') ? d.owner_id : me.id
  if (lead) await needOwner(db, owner, lead.brand_id)
  return c.json(await insert(db, 'tasks', { id: uid(), lead_id: lead?.id || null, owner_id: owner, title: d.title, type: d.type || 'call', due_at: d.due_at }))
})
async function getTask(c: Parameters<typeof getLead>[0], id: string) {
  const t = (await c.get('db').query('SELECT t.*, COALESCE(l.brand_id, b.brand_id) AS brand_id FROM tasks t LEFT JOIN leads l ON l.id = t.lead_id LEFT JOIN bookings b ON b.id = t.booking_id WHERE t.id = $1', [id])).rows[0], me = c.get('me')
  if (!t || (t.owner_id !== me.id && !(can(me, 'leads.view_all') && (!t.brand_id || canBrand(me, t.brand_id))))) fail(404, 'This follow-up no longer exists.')
  return t
}
tasks.patch('/:id', async (c) => {
  need(c, 'leads.edit'); const t = await getTask(c, c.req.param('id')), d = await body(c, taskSchema), me = c.get('me'), p: Row = { title: d.title, type: d.type, due_at: d.due_at }
  if (d.done !== undefined) p.done_at = d.done ? new Date() : null
  const w = new Where(), set = setClause(w, p, ['title', 'type', 'due_at', 'done_at']); if (!set.length) return c.json(t)
  const r = await c.get('db').tx(async (q) => {
    const x = (await q.query(`UPDATE tasks SET ${set.join(', ')} WHERE id = ${w.p(t.id)} RETURNING *`, w.params)).rows[0]
    if (d.done && !t.done_at && t.lead_id) { await log(q, t.lead_id, me.id, 'task_done', t.title); await q.query('UPDATE leads SET last_activity_at = now() WHERE id = $1', [t.lead_id]) }
    if (d.done && !t.done_at) await nextStep(q, t)
    // Undo also takes back the step that finishing this one made.
    if (d.done === false && t.done_at && t.lead_id && ['lead', 'quote'].includes(t.plan)) await q.query('DELETE FROM tasks WHERE lead_id = $1 AND plan = $2 AND done_at IS NULL AND id <> $3', [t.lead_id, t.plan, t.id])
    return x
  })
  return c.json(r)
})
tasks.delete('/:id', async (c) => { need(c, 'leads.edit'); const t = await getTask(c, c.req.param('id')); await c.get('db').query('DELETE FROM tasks WHERE id = $1', [t.id]); return c.json({ ok: true }) })

/* ---------- messages ---------- */
export const follow = router()
/** Everything a message can mention: the guest, their latest priced quote and their booking. */
follow.get('/facts', async (c) => {
  const db = c.get('db'), b = c.req.query('booking') ? await getBooking(c, c.req.query('booking')!) : null
  const lead = c.req.query('lead') ? await getLead(c, c.req.query('lead')!) : b?.lead_id ? (await db.query('SELECT * FROM leads WHERE id = $1', [b.lead_id])).rows[0] : null
  if (!b && !lead) fail(400, 'Choose a lead or a booking.')
  const bk = b || (await db.query(`SELECT b.*, COALESCE((SELECT sum(amount) FROM payments p WHERE p.booking_id = b.id), 0) AS paid FROM bookings b WHERE b.lead_id = $1 AND b.status <> 'cancelled' ORDER BY b.created_at DESC LIMIT 1`, [lead!.id])).rows[0]
  const it = (await db.query(`SELECT id, title, destination, total, currency, status, share_token, view_count, doc->>'valid_till' AS valid_till, doc->>'start_date' AS start_date FROM itineraries WHERE NOT is_template AND ${bk?.itinerary_id ? 'id = $1' : 'lead_id = $1'} ORDER BY (status <> 'draft') DESC, updated_at DESC LIMIT 1`, [bk?.itinerary_id || lead?.id || ''])).rows[0]
  return c.json({ lead: lead && { id: lead.id, name: lead.name, phone: lead.phone, email: lead.email, destination: lead.destination, brand_id: lead.brand_id, status: lead.status, travel_date: lead.travel_date },
    booking: bk ? { id: bk.id, ref: bk.ref, customer: bk.customer, phone: bk.phone, email: bk.email, destination: bk.destination, brand_id: bk.brand_id, start_date: bk.start_date, end_date: bk.end_date, currency: bk.currency, total: bk.total, paid: +bk.paid, schedule: bk.schedule, status: bk.status, itinerary_id: bk.itinerary_id } : null, it: it || null })
})
/** Records a message that was sent, finishes its reminder and makes the next one. */
follow.post('/sent', async (c) => {
  need(c, 'leads.edit'); const me = c.get('me'), d = await body(c, z.object({ task_id: z.string().max(40).optional(), lead_id: z.string().max(40).nullish(), channel: z.enum(['whatsapp', 'sms', 'email', 'call', 'no_answer']), text: z.string().trim().max(4000), next_at: z.string().datetime({ offset: true }).nullish() }))
  const t = d.task_id ? await getTask(c, d.task_id) : null, lead = t?.lead_id ? (await c.get('db').query('SELECT * FROM leads WHERE id = $1', [t.lead_id])).rows[0] : d.lead_id ? await getLead(c, d.lead_id) : null
  return c.json(await c.get('db').tx(async (q) => {
    if (lead) {
      await log(q, lead.id, me.id, d.channel === 'sms' ? 'whatsapp' : d.channel, d.channel === 'sms' ? `SMS\n${d.text}` : d.text); await respond(q, lead.id)
      if (lead.status === 'new' && d.channel !== 'no_answer') await applyPatch(q, me, { ...lead, first_response_at: lead.first_response_at || new Date() }, { status: 'contacted' })
    }
    if (t && !t.done_at) await q.query('UPDATE tasks SET done_at = now() WHERE id = $1', [t.id])
    // Speaking to the guest ends the canned steps. A missed call moves to the next one.
    if (d.channel === 'call' && lead) await stopPlans(q, lead.id)
    if (d.next_at) { await insert(q, 'tasks', { id: uid(), lead_id: lead?.id || null, booking_id: t?.booking_id || null, owner_id: t?.owner_id || me.id, title: 'Follow up', type: 'call', due_at: d.next_at }); return { next: true } }
    return { next: t && d.channel !== 'call' ? await nextStep(q, t) : false }
  }))
})
