import { z } from 'zod'
import { insert, setClause, Where, type Q, type Row } from './db'
import { audit, body, can, canBrand, fail, getLead, log, need, needBrand, router, scope } from './ctx'
import { leadFields, leadNew, taskSchema } from './schemas'
import { STAGE_LABEL, type Me } from '../shared/types'
import { phoneDigits, uid } from '../shared/format'

const EDITABLE = ['brand_id', 'name', 'phone', 'phone_norm', 'email', 'city', 'destination', 'travel_date', 'service', 'nights', 'adults', 'children', 'budget', 'status', 'priority', 'source', 'message', 'owner_id', 'lost_reason', 'value', 'first_response_at', 'closed_at'] as const
const NEXT = `(SELECT due_at FROM tasks t WHERE t.lead_id = l.id AND t.done_at IS NULL ORDER BY due_at LIMIT 1) AS next_task_at,
  (SELECT title FROM tasks t WHERE t.lead_id = l.id AND t.done_at IS NULL ORDER BY due_at LIMIT 1) AS next_task_title, (SELECT count(*)::int FROM itineraries i WHERE i.lead_id = l.id) AS itinerary_count`

/** One state per lead, as described in LEAD_STATES. Money comes first, then a lost lead, then how keen they are. */
export const STATE = `CROSS JOIN LATERAL (SELECT CASE
    WHEN m.live > 0 AND m.paid > 0 THEN CASE WHEN m.paid >= m.total THEN 'paid' ELSE 'part' END
    WHEN l.status = 'lost' OR (m.live = 0 AND m.gone > 0) THEN 'lost'
    WHEN m.live > 0 OR l.status = 'won' OR v.accepted THEN 'about'
    WHEN l.priority = 'hot' OR v.opened > now() - interval '3 days' THEN 'hot'
    WHEN l.priority = 'cold' THEN 'cold'
    WHEN l.status = 'new' THEN 'new'
    WHEN l.status = 'negotiation' THEN 'hot'
    WHEN l.last_activity_at < now() - interval '14 days' THEN 'cold'
    ELSE 'warm' END AS state, m.paid, CASE WHEN m.live > 0 THEN GREATEST(m.total - m.paid, 0) ELSE l.value END AS due
  FROM (SELECT count(*) FILTER (WHERE b.status <> 'cancelled') AS live, count(*) FILTER (WHERE b.status = 'cancelled') AS gone, COALESCE(sum(b.total) FILTER (WHERE b.status <> 'cancelled'), 0) AS total,
      COALESCE(sum((SELECT sum(p.amount) FROM payments p WHERE p.booking_id = b.id)) FILTER (WHERE b.status <> 'cancelled'), 0) AS paid FROM bookings b WHERE b.lead_id = l.id) m,
    (SELECT COALESCE(bool_or(i.status = 'accepted'), false) AS accepted, max(i.last_viewed_at) AS opened FROM itineraries i WHERE i.lead_id = l.id) v) st`

function filters(me: Me, q: Record<string, string | undefined>) {
  const w = scope(new Where(), me, 'l', 'leads.view_all')
  if (q.brand) w.and(`l.brand_id = ${w.p(q.brand)}`)
  if (q.owner) w.and(q.owner === 'none' ? 'l.owner_id IS NULL' : `l.owner_id = ${w.p(q.owner === 'me' ? me.id : q.owner)}`)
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

const cell = (v: unknown) => { let s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v); if (/^[=+\-@\t]/.test(s) && !/^\+?[\d\s-]+$/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s }
leads.get('/export', async (c) => {
  need(c, 'leads.export')
  const w = filters(c.get('me'), c.req.query())
  const { rows } = await c.get('db').query(`SELECT l.ref, b.name AS website, l.name, l.phone, l.email, l.city, l.destination, l.service, l.travel_date, l.nights, l.adults, l.children, l.budget, l.status, st.state, l.priority, l.source, l.utm_campaign, u.name AS owner, l.value, l.lost_reason, l.message, l.created_at
    FROM leads l JOIN brands b ON b.id = l.brand_id LEFT JOIN users u ON u.id = l.owner_id ${STATE} ${w.sql} ORDER BY l.created_at DESC LIMIT 20000`, w.params)
  await audit(c, 'Exported leads', `${rows.length} leads`)
  const head = ['ref', 'website', 'name', 'phone', 'email', 'city', 'destination', 'service', 'travel_date', 'nights', 'adults', 'children', 'budget', 'status', 'state', 'priority', 'source', 'utm_campaign', 'owner', 'value', 'lost_reason', 'message', 'created_at']
  return c.body('\ufeff' + [head.join(','), ...rows.map((r) => head.map((h) => cell(r[h])).join(','))].join('\r\n'), 200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="leads.csv"' })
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
    await log(q, r.id, me.id, 'created', `Added by ${me.name}`); return r
  })
  return c.json(row)
})

leads.post('/import', async (c) => {
  need(c, 'leads.import')
  const d = await body(c, z.object({ brand_id: z.string(), owner_id: z.string().nullable(), rows: z.array(leadFields).max(2000) })), me = c.get('me')
  needBrand(c, d.brand_id); await needOwner(c.get('db'), d.owner_id, d.brand_id)
  let added = 0, skipped = 0
  await c.get('db').tx(async (q) => {
    const known = new Set((await q.query('SELECT phone_norm FROM leads WHERE brand_id = $1', [d.brand_id])).rows.map((r) => r.phone_norm))
    for (const r of d.rows) {
      const norm = phoneDigits(r.phone || '')
      if (!r.name || (norm && known.has(norm))) { skipped++; continue }
      if (norm) known.add(norm)
      const l = await insert(q, 'leads', { source: 'Import', ...r, id: uid(), brand_id: d.brand_id, owner_id: d.owner_id, phone_norm: norm })
      await log(q, l.id, me.id, 'created', 'Imported from CSV'); added++
    }
    await audit(c, 'Imported leads', `${added} added, ${skipped} skipped`, q)
  })
  return c.json({ added, skipped })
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
  return (await q.query(`UPDATE leads SET ${set.join(', ')}, updated_at = now()${moved ? ', last_activity_at = now()' : ''} WHERE id = ${w.p(lead.id)} RETURNING *`, w.params)).rows[0]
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
  const [a, t, i, b, o, st] = await Promise.all([
    db.query('SELECT * FROM activities WHERE lead_id = $1 ORDER BY created_at DESC, id LIMIT 200', [lead.id]),
    db.query('SELECT * FROM tasks WHERE lead_id = $1 ORDER BY done_at IS NOT NULL, due_at', [lead.id]),
    db.query('SELECT id, ref, brand_id, title, destination, status, theme, total, share_token, view_count, last_viewed_at, updated_at, created_at, doc->>\'nights\' AS nights FROM itineraries WHERE lead_id = $1 ORDER BY updated_at DESC', [lead.id]),
    db.query('SELECT id, ref, total, status FROM bookings WHERE lead_id = $1', [lead.id]),
    db.query(`SELECT l.id, l.ref, l.name, l.destination, l.status, l.brand_id, l.created_at FROM leads l ${dup.sql} ORDER BY l.created_at DESC LIMIT 10`, dup.params),
    db.query(`SELECT st.state, st.due FROM leads l ${STATE} WHERE l.id = $1`, [lead.id]),
  ])
  return c.json({ lead: { ...lead, ...st.rows[0] }, activities: a.rows, tasks: t.rows, itineraries: i.rows, bookings: b.rows, others: o.rows })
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
    else { await respond(q, lead.id); if (lead.status === 'new' && d.type !== 'no_answer') await applyPatch(q, me, { ...lead, first_response_at: lead.first_response_at || new Date() }, { status: 'contacted' }) }
  })
  return c.json({ ok: true })
})

/* ---------- follow-ups ---------- */
export const tasks = router()
tasks.get('/', async (c) => {
  const me = c.get('me'), q = c.req.query(), w = new Where()
  if (q.owner === 'all' && can(me, 'leads.view_all')) { if (!me.all_brands) w.and(`(l.brand_id IS NULL OR l.brand_id = ANY(${w.p(me.brand_ids)}))`) } else w.and(`t.owner_id = ${w.p(me.id)}`)
  w.and(q.done ? 't.done_at > now() - interval \'14 days\'' : 't.done_at IS NULL')
  return c.json({ tasks: (await c.get('db').query(`SELECT t.*, l.name AS lead_name, l.phone AS lead_phone, l.brand_id, l.destination, l.status AS lead_status FROM tasks t LEFT JOIN leads l ON l.id = t.lead_id ${w.sql} ORDER BY ${q.done ? 't.done_at DESC' : 't.due_at'} LIMIT 300`, w.params)).rows })
})
tasks.post('/', async (c) => {
  need(c, 'leads.edit'); const d = await body(c, taskSchema.required({ title: true, due_at: true })), me = c.get('me'), db = c.get('db')
  const lead = d.lead_id ? await getLead(c, d.lead_id) : null
  const owner = d.owner_id && can(me, 'leads.assign') ? d.owner_id : me.id
  if (lead) await needOwner(db, owner, lead.brand_id)
  return c.json(await insert(db, 'tasks', { id: uid(), lead_id: lead?.id || null, owner_id: owner, title: d.title, type: d.type || 'call', due_at: d.due_at }))
})
async function getTask(c: Parameters<typeof getLead>[0], id: string) {
  const t = (await c.get('db').query('SELECT t.*, l.brand_id FROM tasks t LEFT JOIN leads l ON l.id = t.lead_id WHERE t.id = $1', [id])).rows[0], me = c.get('me')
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
    return x
  })
  return c.json(r)
})
tasks.delete('/:id', async (c) => { need(c, 'leads.edit'); const t = await getTask(c, c.req.param('id')); await c.get('db').query('DELETE FROM tasks WHERE id = $1', [t.id]); return c.json({ ok: true }) })
