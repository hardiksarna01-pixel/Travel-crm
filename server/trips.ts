import { payFor, payIn } from '../shared/pay'
import { inCurrency, rupees } from '../shared/currency'
import { z } from 'zod'
import { insert, setClause, Where, type Q, type Row } from './db'
import { audit, body, brandOut, can, fail, getBooking, getItinerary, getLead, log, need, needBrand, router, scope, type C } from './ctx'
import { bookingSchema, costingSchema, docSchema, fileSchema, paymentSchema, theme } from './schemas'
import { worth } from '../shared/pricing'
import type { Brand, Costing, DocFile, ItineraryDoc, Settings } from '../shared/types'
import { combine } from '../shared/combine'
import { emptyDoc } from '../shared/destinations'
import { KIND_KEYS } from '../shared/kinds'
import { readPdf } from './files'
import { money, moneyBoth, uid } from '../shared/format'
import { allow, token } from './auth'
import { planBooking, startPlan, stopPlans } from './follow'
import { fetchPhoto, searchPhotos } from './photos'

const strip = (c: C, r: Row) => { const { is_sample, ...x } = r; void is_sample; if (!can(c.get('me'), 'costing.view')) delete x.costing; return x }

export const itineraries = router()
itineraries.get('/', async (c) => {
  const me = c.get('me'), q = c.req.query(), w = new Where()
  if (!me.all_brands) w.and(`i.brand_id = ANY(${w.p(me.brand_ids)})`)
  w.and(q.templates ? 'i.is_template' : 'NOT i.is_template')
  if (!q.templates && !can(me, 'itineraries.view_all')) { const p = w.p(me.id); w.and(`(i.owner_id = ${p} OR l.owner_id = ${p})`) }
  if (q.brand) w.and(`i.brand_id = ${w.p(q.brand)}`)
  if (q.status) w.and(`i.status = ${w.p(q.status)}`)
  if (q.lead) w.and(`i.lead_id = ${w.p(q.lead)}`)
  if (KIND_KEYS.includes(q.kind as never)) w.and(`i.doc->>'kind' = ${w.p(q.kind)}`)
  if (q.tour === 'group' || q.tour === 'private') w.and(`i.doc->>'tour' = ${w.p(q.tour)}`)
  if (q.q) { const like = w.p(`%${q.q.replace(/[\\%_]/g, '\\$&')}%`); w.and(`(i.title ILIKE ${like} OR i.destination ILIKE ${like} OR l.name ILIKE ${like} OR i.doc->>'customer' ILIKE ${like})`) }
  const { rows } = await c.get('db').query(`SELECT i.id, i.ref, i.brand_id, i.lead_id, i.owner_id, i.title, i.destination, i.status, i.theme, i.total, i.currency, i.fx, i.share_token, i.view_count, i.last_viewed_at, i.updated_at, i.created_at, i.is_template,
    i.doc->>'scene' AS scene, i.doc->>'cover_media_id' AS cover_media_id, i.doc->>'pictures' AS pictures, (i.doc->>'nights')::int AS nights, i.doc->>'start_date' AS start_date, i.doc->>'kind' AS kind, i.doc->>'tour' AS tour, i.doc->>'customer' AS customer, l.name AS lead_name
    FROM itineraries i LEFT JOIN leads l ON l.id = i.lead_id ${w.sql} ORDER BY i.updated_at DESC LIMIT 200`, w.params)
  return c.json({ itineraries: rows })
})
itineraries.get('/:id', async (c) => { const r = await getItinerary(c, c.req.param('id')); return c.json(strip(c, { ...r, doc: await withSeats(c.get('db'), r.doc) })) })
/** Fills in how many seats are taken on each date of a group tour. Every itinerary with the same tour code shares its seats. */
async function withSeats(q: Q, doc: ItineraryDoc): Promise<ItineraryDoc> {
  if (doc.tour !== 'group' || !doc.group?.code || !doc.group.departures.length) return doc
  const { rows } = await q.query(`SELECT b.start_date AS d, sum((i.doc->>'adults')::int + (i.doc->>'children')::int)::int AS n FROM bookings b JOIN itineraries i ON i.id = b.itinerary_id
    WHERE i.doc->>'tour' = 'group' AND i.doc->'group'->>'code' = $1 AND b.status <> 'cancelled' GROUP BY 1`, [doc.group.code])
  const n = new Map(rows.map((r) => [r.d, r.n]))
  return { ...doc, group: { ...doc.group, departures: doc.group.departures.map((d) => ({ ...d, booked: n.get(d.date) || 0 })) } }
}

const save = z.object({ brand_id: z.string(), lead_id: z.string().nullable().default(null), theme, doc: docSchema, costing: costingSchema.optional(), is_template: z.boolean().default(false) })
async function check(c: C, d: z.infer<typeof save>) {
  need(c, 'itineraries.create'); needBrand(c, d.brand_id)
  if (d.is_template) need(c, 'templates.manage')
  if (d.lead_id) await getLead(c, d.lead_id)
}
itineraries.post('/', async (c) => {
  const d = await body(c, save), me = c.get('me'); await check(c, d)
  const row: Row = { id: uid(), brand_id: d.brand_id, lead_id: d.is_template ? null : d.lead_id, owner_id: me.id, title: d.doc.title, destination: d.doc.destination, theme: d.theme, doc: JSON.stringify(d.doc), ...worth(d.doc as ItineraryDoc), is_template: d.is_template }
  if (d.costing && can(me, 'costing.view')) row.costing = JSON.stringify(d.costing)
  const r = await c.get('db').tx(async (q) => {
    const x = await insert(q, 'itineraries', row)
    if (x.lead_id) await log(q, x.lead_id, me.id, 'itinerary', `Started itinerary “${x.title || 'Untitled'}”`)
    return x
  })
  return c.json(strip(c, r))
})
/** Makes one itinerary out of several. Costs are merged here because the person combining may not be allowed to see them. */
itineraries.post('/combine', async (c) => {
  const d = await body(c, z.object({ ids: z.array(z.string()).max(12), files: z.array(fileSchema).max(20).default([]), brand_id: z.string(), lead_id: z.string().nullable().default(null), theme, title: z.string().trim().max(200).default('') })), me = c.get('me'), db = c.get('db')
  need(c, 'itineraries.create'); needBrand(c, d.brand_id); if (!d.ids.length) fail(400, 'Add at least one quote.')
  const lead = d.lead_id ? await getLead(c, d.lead_id) : null, rows: Row[] = []
  for (const id of new Set(d.ids)) rows.push(await getItinerary(c, id))
  const brand = brandOut((await db.query('SELECT * FROM brands WHERE id = $1', [d.brand_id])).rows[0]) as unknown as Brand, settings = (await db.query('SELECT data FROM settings WHERE id = 1')).rows[0].data as Settings
  const base = inCurrency(emptyDoc(brand, settings), lead?.currency, settings); if (lead) Object.assign(base, { customer: lead.name, adults: lead.adults, children: lead.children, start_date: lead.travel_date || '', destination: lead.destination })
  const made = combine(rows.map((r) => ({ doc: docSchema.parse(r.doc) as ItineraryDoc, costing: r.costing as Costing })), base, d.files as DocFile[]); if (d.title) made.doc.title = d.title
  const doc = docSchema.parse(made.doc) as ItineraryDoc
  const r = await db.tx(async (q) => {
    const x = await insert(q, 'itineraries', { id: uid(), brand_id: d.brand_id, lead_id: d.lead_id, owner_id: me.id, title: doc.title, destination: doc.destination, theme: d.theme, doc: JSON.stringify(doc), costing: JSON.stringify(made.costing), ...worth(doc), is_template: false })
    if (x.lead_id) await log(q, x.lead_id, me.id, 'itinerary', `Combined ${rows.length} quotes into “${doc.title || 'Untitled'}”`)
    return x
  })
  return c.json({ id: r.id, checks: made.checks })
})
itineraries.put('/:id', async (c) => {
  const cur = await getItinerary(c, c.req.param('id')), d = await body(c, save.extend({ version: z.number().int() })); await check(c, d)
  if (cur.is_template) need(c, 'templates.manage')
  const w = new Where()
  const p: Row = { brand_id: d.brand_id, lead_id: d.lead_id, title: d.doc.title, destination: d.doc.destination, theme: d.theme, doc: JSON.stringify(d.doc), ...worth(d.doc as ItineraryDoc) }
  if (d.costing && can(c.get('me'), 'costing.view')) p.costing = JSON.stringify(d.costing)
  const set = setClause(w, p, ['brand_id', 'lead_id', 'title', 'destination', 'theme', 'doc', 'total', 'currency', 'fx', 'costing'])
  const { rows } = await c.get('db').query(`UPDATE itineraries SET ${set.join(', ')}, version = version + 1, updated_at = now() WHERE id = ${w.p(cur.id)} AND version = ${w.p(d.version)} RETURNING version, updated_at, total, currency, fx`, w.params)
  if (!rows[0]) fail(409, 'Someone else changed this itinerary while you had it open. Reload to see their version.')
  return c.json(rows[0])
})
itineraries.delete('/:id', async (c) => {
  need(c, 'itineraries.create'); const r = await getItinerary(c, c.req.param('id')); if (r.is_template) need(c, 'templates.manage')
  await c.get('db').query('DELETE FROM itineraries WHERE id = $1', [r.id]); await audit(c, 'Deleted itinerary', `#${r.ref} ${r.title}`); return c.json({ ok: true })
})
itineraries.post('/:id/copy', async (c) => {
  need(c, 'itineraries.create')
  const d = await body(c, z.object({ as_template: z.boolean().default(false), lead_id: z.string().nullable().optional(), brand_id: z.string().optional() })), r = await getItinerary(c, c.req.param('id')), me = c.get('me')
  if (d.as_template) need(c, 'templates.manage')
  if (d.brand_id) needBrand(c, d.brand_id)
  const lead = d.lead_id ? await getLead(c, d.lead_id) : null
  let doc = docSchema.parse(r.doc) as ItineraryDoc
  if (d.as_template || r.is_template) Object.assign(doc, { customer: lead?.name || '', start_date: lead?.travel_date || '' })
  if (lead) Object.assign(doc, { customer: lead.name, adults: lead.adults, children: lead.children, start_date: lead.travel_date || '' })
  // The copy is for this guest, so it takes their currency.
  if (lead) doc = inCurrency(doc, lead.currency, (await c.get('db').query('SELECT data FROM settings WHERE id = 1')).rows[0]?.data || {})
  if (!d.as_template && !r.is_template && !lead) doc.title = `${doc.title} (copy)`
  const x = await insert(c.get('db'), 'itineraries', { id: uid(), brand_id: d.brand_id || lead?.brand_id || r.brand_id, lead_id: d.as_template ? null : lead?.id || (r.is_template ? null : r.lead_id), owner_id: me.id, title: doc.title, destination: r.destination, theme: r.theme, doc: JSON.stringify(doc), costing: JSON.stringify(r.costing), ...worth(doc), is_template: d.as_template })
  return c.json(strip(c, x))
})
/** Marks a quote as sent, moves the lead forward and books a follow-up. */
async function markSent(q: Q, c: C, r: Row, channel: string) {
  const me = c.get('me')
  await q.query(`UPDATE itineraries SET status = 'sent' WHERE id = $1 AND status = 'draft'`, [r.id])
  if (!r.lead_id) return
  const recent = (await q.query(`SELECT 1 FROM activities WHERE lead_id = $1 AND type = 'sent' AND body LIKE $2 AND created_at > now() - interval '10 minutes'`, [r.lead_id, `%${channel}%`])).rows[0]
  if (!recent) await log(q, r.lead_id, me.id, 'sent', `Sent “${r.title}” by ${channel}`)
  const l = (await q.query('SELECT status, name, owner_id FROM leads WHERE id = $1', [r.lead_id])).rows[0]
  if (l.status === 'new' || l.status === 'contacted') { await q.query(`UPDATE leads SET status = 'quoted' WHERE id = $1`, [r.lead_id]); await log(q, r.lead_id, me.id, 'stage', 'Moved to Quote sent') }
  await q.query(`UPDATE leads SET value = CASE WHEN $2 > 0 THEN $2 ELSE value END, first_response_at = COALESCE(first_response_at, now()), last_activity_at = now(), updated_at = now() WHERE id = $1`, [r.lead_id, rupees(r.total, r.fx)])
  if (!recent && ['new', 'contacted', 'quoted'].includes(l.status)) await startPlan(q, 'quote', { id: r.lead_id, owner_id: l.owner_id }, me.id)
}
itineraries.post('/:id/sent', async (c) => {
  need(c, 'itineraries.create'); const r = await getItinerary(c, c.req.param('id')), d = await body(c, z.object({ channel: z.enum(['WhatsApp', 'PDF', 'link', 'email']) }))
  if (!r.is_template) await c.get('db').tx((q) => markSent(q, c, r, d.channel)); return c.json({ ok: true })
})
itineraries.post('/:id/share', async (c) => {
  need(c, 'itineraries.create'); const r = await getItinerary(c, c.req.param('id')), d = await body(c, z.object({ on: z.boolean() }))
  const t = d.on ? r.share_token || token(12) : null
  await c.get('db').query('UPDATE itineraries SET share_token = $1 WHERE id = $2', [t, r.id]); return c.json({ share_token: t })
})

/* ---------- guest-facing trip page: no login, never includes costing ---------- */
export const publicTrip = router()
async function trip(c: C) {
  const t = c.req.param('token')!
  return (await c.get('db').query(`SELECT i.*, b.data AS bdata, b.name AS bname, b.domain AS bdomain, b.slug, b.active AS bactive, u.name AS agent, u.phone AS agent_phone FROM itineraries i JOIN brands b ON b.id = i.brand_id LEFT JOIN users u ON u.id = i.owner_id WHERE i.share_token = $1`, [t])).rows[0] || fail(404, 'This link is no longer active. Please ask your travel expert for a new one.')
}
publicTrip.get('/:token', async (c) => {
  const r = await trip(c), staff = /(?:^|;\s*)sid=/.test(c.req.header('cookie') || '')
  if (!staff) {
    const first = !r.last_viewed_at || Date.now() - +new Date(r.last_viewed_at) > 30 * 6e4
    if (first) await c.get('db').tx(async (q) => {
      await q.query(`UPDATE itineraries SET view_count = view_count + 1, last_viewed_at = now(), status = CASE WHEN status IN ('draft','sent') THEN 'viewed' ELSE status END WHERE id = $1`, [r.id])
      if (r.lead_id) { await log(q, r.lead_id, null, 'viewed', `Guest opened “${r.title}”`); await q.query('UPDATE leads SET last_activity_at = now() WHERE id = $1', [r.lead_id]) }
    })
  }
  const b = brandOut({ id: '', slug: r.slug, name: r.bname, domain: r.bdomain, data: r.bdata, active: true })
  const doc = await withSeats(c.get('db'), { ...docSchema.parse(r.doc) } as ItineraryDoc)
  if (!doc.show.price) Object.assign(doc, { options: doc.options.map((o) => ({ ...o, adult: 0, child: 0, total: 0, lines: [] })), discount: 0, group: doc.group && { ...doc.group, rates: [], departures: doc.group.departures.map((x) => ({ ...x, price: 0 })) } })
  const pub = { name: b.name, domain: b.domain, tagline: b.tagline, color: b.color, accent: b.accent, logo_id: b.logo_id, scene: b.scene, phone: b.phone, whatsapp: b.whatsapp, email: b.email, address: b.address, gstin: b.gstin, terms: b.terms, quote_prefix: b.quote_prefix, pay: doc.show.bank ? payIn(payFor((await c.get('db').query('SELECT data FROM settings WHERE id = 1')).rows[0]?.data.pay, b.pay_ids), doc.currency) : [] }
  return c.json({ ref: r.ref, theme: r.theme, status: r.status, accepted_at: r.accepted_at, doc, brand: pub, agent: { name: r.agent || '', phone: r.agent_phone || '' } })
})
publicTrip.post('/:token/respond', async (c) => {
  const r = await trip(c), d = await body(c, z.object({ action: z.enum(['accept', 'change']), message: z.string().trim().max(1000).default(''), option: z.string().max(60).default('') })), db = c.get('db')
  if (!(await allow(db, `respond:${r.id}`, 10, 60))) fail(429, 'Too many replies in a short time. Please call us instead.')
  await db.tx(async (q) => {
    if (d.action === 'accept') await q.query(`UPDATE itineraries SET status = 'accepted', accepted_at = COALESCE(accepted_at, now()) WHERE id = $1`, [r.id])
    if (!r.lead_id) return
    await log(q, r.lead_id, null, d.action === 'accept' ? 'accepted' : 'change_request', [d.action === 'accept' ? `Guest accepted “${r.title}”` : 'Guest asked for changes', d.option && `Option: ${d.option}`, d.message].filter(Boolean).join('\n'))
    await q.query(`UPDATE leads SET last_activity_at = now(), updated_at = now(), priority = 'hot', status = CASE WHEN status IN ('new','contacted','quoted') THEN 'negotiation' ELSE status END WHERE id = $1`, [r.lead_id])
    await stopPlans(q, r.lead_id)
    const o = (await q.query('SELECT owner_id FROM leads WHERE id = $1', [r.lead_id])).rows[0]?.owner_id || r.owner_id
    if (o) await insert(q, 'tasks', { id: uid(), lead_id: r.lead_id, owner_id: o, title: d.action === 'accept' ? 'Quote accepted: collect the advance' : 'Guest asked for changes to the quote', type: 'call', due_at: new Date() })
  })
  return c.json({ ok: true })
})

/* ---------- photos ---------- */
export const media = router()
media.get('/', async (c) => c.json({ media: (await c.get('db').query(`SELECT id, name, credit, created_at FROM media WHERE kind = 'photo' ORDER BY created_at DESC LIMIT 200`)).rows }))
media.post('/', async (c) => {
  const k = c.req.query('kind'), kind = k === 'logo' || k === 'scan' ? k : 'photo'; need(c, kind === 'logo' ? 'admin.brands' : 'itineraries.create')
  const b = Buffer.from(await c.req.arrayBuffer()); if (b.length > 3e6) fail(413, 'That image is too large. Please use one under 3 MB.')
  const mime = b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b.subarray(0, 4).toString('hex') === '89504e47' ? 'image/png' : fail(400, 'Please upload a JPG or PNG image.')
  const id = uid() + uid()
  await insert(c.get('db'), 'media', { id, name: (c.req.query('name') || '').slice(0, 120), mime, bytes: b, kind, user_id: c.get('me').id }); return c.json({ id })
})
/** Tickets, vouchers and forms that are added to the end of an itinerary PDF. */
media.post('/file', async (c) => {
  need(c, 'itineraries.create'); const b = Buffer.from(await c.req.arrayBuffer()), name = (c.req.query('name') || 'File').replace(/\.[a-z0-9]{2,4}$/i, '').slice(0, 120); if (b.length > 4.2e6) fail(413, 'That file is over 4 MB. Please use a smaller one.')
  const pages = await readPdf(b).catch((e: Error) => fail(400, e.message)), id = uid() + uid()
  await insert(c.get('db'), 'media', { id, name, mime: 'application/pdf', bytes: b, kind: 'file', user_id: c.get('me').id }); return c.json({ id, name, kind: 'pdf', pages })
})
media.get('/find', async (c) => {
  need(c, 'itineraries.create'); const q = (c.req.query('q') || '').trim().slice(0, 120); if (q.length < 2) return c.json({ photos: [] })
  if (!(await allow(c.get('db'), `find:${c.get('me').id}`, 200, 10))) fail(429, 'That is a lot of searches. Please wait a few minutes.')
  try { return c.json({ photos: await searchPhotos(q) }) } catch (e) { console.error('photo search', e); return fail(502, 'Photo search is not answering right now. Try again, or upload your own photo.') }
})
media.post('/import', async (c) => {
  need(c, 'itineraries.create'); const d = await body(c, z.object({ title: z.string().regex(/^File:.{3,240}$/) })), db = c.get('db')
  const had = (await db.query(`SELECT id, name, credit FROM media WHERE source = $1 AND kind = 'photo'`, [d.title])).rows[0]; if (had) return c.json(had)
  const got = await fetchPhoto(d.title).catch((e) => { console.error('photo import', e); return fail(502, 'This photo could not be downloaded. Please try another one.') })
  if (!got || got.bytes.length > 3e6) fail(400, 'This photo cannot be used. Please try another one.')
  const { found, bytes } = got!, mime = bytes[0] === 0xff ? 'image/jpeg' : bytes.subarray(0, 4).toString('hex') === '89504e47' ? 'image/png' : fail(400, 'This photo cannot be used. Please try another one.')
  const r = { id: uid() + uid(), name: found.name.slice(0, 120), credit: `${found.by} (${found.lic})` }
  await insert(db, 'media', { ...r, mime, bytes, kind: 'photo', source: d.title, user_id: c.get('me').id }); return c.json(r)
})
media.delete('/:id', async (c) => { need(c, 'templates.manage'); await c.get('db').query('DELETE FROM media WHERE id = $1', [c.req.param('id')]); await audit(c, 'Deleted photo'); return c.json({ ok: true }) })

/* ---------- bookings and payments ---------- */
export const bookings = router()
const bOut = (c: C, r: Row) => { const { is_sample, ...x } = r; void is_sample; if (!can(c.get('me'), 'costing.view')) { delete x.cost; delete x.bills } return x }
bookings.get('/', async (c) => {
  const w = scope(new Where(), c.get('me'), 'b', 'leads.view_all'), q = c.req.query()
  if (q.brand) w.and(`b.brand_id = ${w.p(q.brand)}`)
  if (q.status) w.and(`b.status = ${w.p(q.status)}`)
  if (q.q) { const like = w.p(`%${q.q.replace(/[\\%_]/g, '\\$&')}%`); w.and(`(b.customer ILIKE ${like} OR b.destination ILIKE ${like} OR b.phone ILIKE ${like})`) }
  const { rows } = await c.get('db').query(`SELECT b.*, COALESCE((SELECT sum(amount) FROM payments p WHERE p.booking_id = b.id),0) AS paid FROM bookings b ${w.sql} ORDER BY b.created_at DESC LIMIT 500`, w.params)
  // Passport numbers stay on the booking itself.
  return c.json({ bookings: rows.map((r) => bOut(c, { ...r, travellers: r.travellers.map((t: Row) => ({ ...t, passport: t.passport ? 'on file' : '' })) })) })
})
bookings.get('/:id', async (c) => { const b = await getBooking(c, c.req.param('id')); if (!b.email && b.lead_id) b.email = (await c.get('db').query('SELECT email FROM leads WHERE id = $1', [b.lead_id])).rows[0]?.email || ''; return c.json({ ...bOut(c, b), payments: (await c.get('db').query('SELECT * FROM payments WHERE booking_id = $1 ORDER BY paid_at DESC, created_at DESC', [b.id])).rows }) })
bookings.post('/', async (c) => {
  need(c, 'bookings.manage'); const d = await body(c, bookingSchema.required({ brand_id: true, customer: true, total: true })), me = c.get('me'); needBrand(c, d.brand_id)
  const lead = d.lead_id ? await getLead(c, d.lead_id) : null; if (d.itinerary_id) await getItinerary(c, d.itinerary_id)
  if (!can(me, 'costing.view')) {
    // Take cost from the itinerary so margin reports stay right even when the agent cannot see it.
    const it = d.itinerary_id ? (await c.get('db').query('SELECT costing FROM itineraries WHERE id = $1', [d.itinerary_id])).rows[0] : null
    delete d.bills
    d.cost = (it?.costing?.items || []).reduce((s: number, i: Row) => s + (+i.amount || 0), 0)
  }
  const cur = d.currency || 'INR', fx = cur === 'INR' ? 1 : d.fx || fail(400, 'Add the exchange rate for this booking.')
  const r = await c.get('db').tx(async (q) => {
    const x = await insert(q, 'bookings', { ...d, currency: cur, fx, id: uid(), owner_id: lead?.owner_id || me.id, schedule: JSON.stringify(d.schedule || []), travellers: JSON.stringify(d.travellers || []), bills: JSON.stringify(d.bills || []) })
    if (lead) {
      await stopPlans(q, lead.id)
      await q.query(`UPDATE leads SET status = 'won', value = $2, closed_at = now(), last_activity_at = now(), updated_at = now(), first_response_at = COALESCE(first_response_at, now()) WHERE id = $1`, [lead.id, rupees(d.total, fx)])
      await log(q, lead.id, me.id, 'booked', `Booking confirmed for ${moneyBoth(d.total, cur, fx)}`)
    }
    if (d.itinerary_id) await q.query(`UPDATE itineraries SET status = 'accepted', accepted_at = COALESCE(accepted_at, now()) WHERE id = $1`, [d.itinerary_id])
    await planBooking(q, x.id); return x
  })
  return c.json({ ...bOut(c, r), paid: 0 })
})
bookings.patch('/:id', async (c) => {
  need(c, 'bookings.manage'); const b = await getBooking(c, c.req.param('id')), d = await body(c, bookingSchema), w = new Where(), p: Row = { ...d, schedule: d.schedule && JSON.stringify(d.schedule), travellers: d.travellers && JSON.stringify(d.travellers), bills: d.bills && JSON.stringify(d.bills) }
  if (!can(c.get('me'), 'costing.view')) { delete p.cost; delete p.bills }
  // Payments are counted in the booking's currency, so it stays as booked. Only the exchange rate can change.
  if (b.currency === 'INR') delete p.fx
  const set = setClause(w, p, ['customer', 'phone', 'email', 'destination', 'start_date', 'end_date', 'total', 'fx', 'cost', 'status', 'notes', 'schedule', 'travellers', 'bills']); if (!set.length) return c.json(bOut(c, b))
  const r = await c.get('db').tx(async (q) => { const x = (await q.query(`UPDATE bookings SET ${set.join(', ')} WHERE id = ${w.p(b.id)} RETURNING *`, w.params)).rows[0]; await planBooking(q, b.id); return x })
  if (d.status === 'cancelled' && b.status !== 'cancelled') await audit(c, 'Cancelled booking', `#${b.ref} ${b.customer}`)
  return c.json({ ...bOut(c, r), paid: b.paid })
})
bookings.post('/:id/payments', async (c) => {
  need(c, 'payments.record'); const b = await getBooking(c, c.req.param('id')), d = await body(c, paymentSchema), me = c.get('me')
  const r = await c.get('db').tx(async (q) => {
    const inr = b.currency === 'INR' ? d.amount : d.inr ?? rupees(d.amount, b.fx), x = await insert(q, 'payments', { ...d, inr, id: uid(), booking_id: b.id, user_id: me.id })
    if (b.lead_id) await log(q, b.lead_id, me.id, 'payment', `Received ${money(d.amount, b.currency)}${b.currency === 'INR' ? '' : ` (${money(inr)})`} by ${d.mode}`)
    await planBooking(q, b.id); return x
  }); return c.json(r)
})
bookings.delete('/:id/payments/:pid', async (c) => {
  need(c, 'payments.record'); const b = await getBooking(c, c.req.param('id'))
  const r = (await c.get('db').query('DELETE FROM payments WHERE id = $1 AND booking_id = $2 RETURNING amount', [c.req.param('pid'), b.id])).rows[0]
  if (r) await planBooking(c.get('db'), b.id)
  if (r) await audit(c, 'Removed payment', `${money(r.amount, b.currency)} from booking #${b.ref} ${b.customer}`); return c.json({ ok: true })
})
