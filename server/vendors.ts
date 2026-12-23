import { z } from 'zod'
import { insert, insertAll, setClause, Where, type Q, type Row } from './db'
import { audit, body, can, fail, getItinerary, getLead, log, need, needBrand, router, type C } from './ctx'
import { CURRENCIES, inCurrency } from '../shared/currency'
import { costingSchema, docSchema, ratesSchema, theme } from './schemas'
import { DEFAULT_SETTINGS, type Costing, type ItineraryDoc, type Kind, type Settings } from '../shared/types'
import { phoneDigits, todayIST, uid } from '../shared/format'
import { KIND_KEYS } from '../shared/kinds'
import { mainArea, sameArea, searchAreas } from '../shared/places'
import { worth } from '../shared/pricing'
import { addOffer, quoteFromOffer } from '../shared/offerDoc'
import { expired, inr, matchOffers, sameOffer, similarOffer, type Offer, type OfferData } from '../shared/vendor'

const s = (n: number) => z.string().trim().max(n), txt = (n: number) => s(n).default(''), cut = (n: number) => z.string().default('').transform((x) => x.trim().slice(0, n)), id = s(40)
const lines = (n: number) => z.array(cut(400)).default([]).transform((l) => l.filter(Boolean).slice(0, n))
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')).default(''), amt = z.coerce.number().min(0).max(1e9)
export const offerSchema = z.object({
  kind: z.enum(KIND_KEYS as [Kind, ...Kind[]]), tour: z.enum(['private', 'group']).default('private'), title: s(160).min(1, 'Give the package a name.'), destination: txt(120), nights: z.coerce.number().int().min(0).max(90).nullable().default(null),
  price: amt.default(0), currency: z.enum(CURRENCIES as [string, ...string[]]).default('INR'), unit: z.enum(['person', 'night', 'vehicle', 'total']).default('person'), valid_from: day, valid_to: day,
  departures: z.array(z.object({ id, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), seats: z.coerce.number().int().min(0).max(5000).nullable().default(null), price: amt.nullable().default(null), note: txt(200) })).max(200).default([]),
  days: z.array(z.object({ title: cut(160), city: cut(80), text: cut(3000), activities: lines(20), meals: z.object({ b: z.boolean(), l: z.boolean(), d: z.boolean() }) })).max(60).default([]),
  hotels: z.array(z.object({ city: cut(80), name: cut(160), stars: z.coerce.number().int().min(0).max(7).default(0), nights: z.coerce.number().int().min(0).max(90).default(0) })).max(30).default([]),
  rates: z.array(z.object({ label: cut(80), amount: amt })).max(30).default([]), inclusions: lines(40), exclusions: lines(40), notes: lines(40), from: cut(120), flight: cut(300), min: z.coerce.number().int().min(0).max(500).default(0), source: cut(160), raw: cut(20000),
})
type In = z.infer<typeof offerSchema>
const vendorSchema = z.object({ name: s(120).min(1, 'Enter the vendor’s name.'), contact: txt(120), phone: txt(40), email: txt(160), city: txt(80), notes: txt(2000), active: z.boolean().default(true) })
const DATA = ['days', 'hotels', 'rates', 'inclusions', 'exclusions', 'notes', 'from', 'flight', 'min'] as const
const sortDates = (d: In['departures']) => [...d].sort((a, b) => a.date.localeCompare(b.date))
const toRow = (d: In): Row => ({
  kind: d.kind, tour: d.tour, title: d.title, destination: d.destination, area: mainArea(`${d.destination}\n${d.title}`), nights: d.nights, price: d.price, currency: d.currency, unit: d.unit, valid_from: d.valid_from, valid_to: d.valid_to,
  departures: sortDates(d.departures), last_departure: sortDates(d.departures).at(-1)?.date || '', data: Object.fromEntries(DATA.map((k) => [k, d[k]])), source: d.source, raw: d.raw,
})
const json = (r: Row): Row => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v !== null && typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v]))
const COLS = `o.id, o.vendor_id, o.kind, o.tour, o.title, o.destination, o.nights, o.price, o.currency, o.unit, o.valid_from, o.valid_to, o.departures, o.data, o.source, o.history, o.active, o.created_at, o.updated_at, v.name AS vendor_name, u.name AS user_name`
const FROM = `FROM offers o JOIN vendors v ON v.id = o.vendor_id LEFT JOIN users u ON u.id = o.user_id`
const EMPTY: OfferData = { days: [], hotels: [], rates: [], inclusions: [], exclusions: [], notes: [], from: '', flight: '', min: 0 }
export const toOffer = (r: Row): Offer => { const { data, ...x } = r; return { ...EMPTY, ...(data as OfferData), ...x } as Offer }
/** Net prices, and the vendor's own words that repeat them, go only to people who may see costs. */
const hide = (c: C, o: Offer): Offer => can(c.get('me'), 'costing.view') ? o : { ...o, price: 0, rates: [], raw: undefined, history: [], notes: [], departures: o.departures.map((d) => ({ ...d, price: null })) }
const settings = async (q: Q): Promise<Settings> => ({ ...DEFAULT_SETTINGS, ...(await q.query('SELECT data FROM settings')).rows[0]?.data })
export const getOffer = async (c: C, oid: string) => { need(c, 'vendors.view'); return toOffer((await c.get('db').query(`SELECT ${COLS}, o.raw ${FROM} WHERE o.id = $1`, [oid])).rows[0] || fail(404, 'This package was deleted.')) }
const like = (w: Where, x: string) => w.p(`%${x.replace(/[\\%_]/g, '\\$&')}%`)

/** A row ready for the database. */
export const offerRow = (d: In) => json(toRow(d))

export const vendors = router()
vendors.get('/', async (c) => {
  need(c, 'vendors.view')
  return c.json((await c.get('db').query(`SELECT v.id, v.name, v.contact, v.phone, v.email, v.city, v.notes, v.active, v.created_at, count(o.id) FILTER (WHERE o.active)::int AS offers, max(o.updated_at) AS latest, COALESCE(array_agg(DISTINCT o.area) FILTER (WHERE o.area <> '' AND o.active), '{}') AS areas
    FROM vendors v LEFT JOIN offers o ON o.vendor_id = v.id GROUP BY v.id ORDER BY lower(v.name)`)).rows)
})
vendors.post('/', async (c) => { need(c, 'vendors.edit'); const d = await body(c, vendorSchema); const r = await insert(c.get('db'), 'vendors', { id: uid(), ...d, phone_norm: phoneDigits(d.phone) }); await audit(c, 'Added vendor', d.name); return c.json(r) })
vendors.patch('/:id', async (c) => {
  need(c, 'vendors.edit'); const d: Row = await body(c, vendorSchema.partial()), w = new Where(); if (d.phone !== undefined) d.phone_norm = phoneDigits(d.phone)
  const set = setClause(w, d, ['name', 'contact', 'phone', 'phone_norm', 'email', 'city', 'notes', 'active']); if (!set.length) fail(400, 'Nothing to change.')
  return c.json((await c.get('db').query(`UPDATE vendors SET ${set.join(', ')}, is_sample = false WHERE id = ${w.p(c.req.param('id'))} RETURNING *`, w.params)).rows[0] || fail(404, 'This vendor was deleted.'))
})
vendors.delete('/:id', async (c) => { need(c, 'vendors.edit'); const r = (await c.get('db').query('DELETE FROM vendors WHERE id = $1 RETURNING name', [c.req.param('id')])).rows[0] || fail(404, 'This vendor was deleted.'); await audit(c, 'Deleted vendor', r.name); return c.json({ ok: true }) })

/** Rates belong to whoever prices vendor packages, and to admins. */
const canRate = (c: C) => { if (!can(c.get('me'), 'admin.settings')) { need(c, 'vendors.edit'); need(c, 'costing.view') } }
/** Today's bank rates, as a starting point. The source updates once a day, so one answer is kept for six hours. */
let live: { at: number; on: string; rates: Record<string, number> } | null = null
vendors.get('/rates/today', async (c) => {
  canRate(c)
  if (!live || Date.now() - live.at > 6 * 36e5) {
    try {
      const r = await fetch('https://open.er-api.com/v6/latest/INR', { signal: AbortSignal.timeout(8000) }), d = await r.json() as Row
      if (d.result !== 'success') throw new Error(String(d['error-type'] || r.status))
      live = { at: Date.now(), on: new Date(d.time_last_update_unix * 1000).toISOString().slice(0, 10), rates: Object.fromEntries(CURRENCIES.filter((k) => k !== 'INR' && d.rates[k] > 0).map((k) => [k, +(1 / d.rates[k]).toPrecision(5)])) }
    } catch (e) { console.error('rates', e); fail(502, 'Today’s rates could not be loaded. Type them in, or try again later.') }
  }
  return c.json({ on: live!.on, rates: live!.rates })
})
vendors.put('/rates', async (c) => {
  canRate(c); const d = await body(c, ratesSchema)
  await c.get('db').query(`UPDATE settings SET data = data || $1::jsonb`, [JSON.stringify({ ...d, fx_on: todayIST() })]); await audit(c, 'Changed exchange rates and markup'); return c.json({ ok: true })
})

/* ---------- packages and rates ---------- */
vendors.get('/offers', async (c) => {
  need(c, 'vendors.view'); const q = c.req.query(), w = new Where(), today = todayIST(), page = Math.max(0, +(q.page || 0) || 0); let first = ''
  if (q.vendor) w.and(`o.vendor_id = ${w.p(q.vendor)}`)
  if (KIND_KEYS.includes(q.kind as never)) w.and(`o.kind = ${w.p(q.kind)}`)
  if (q.show !== 'old') { w.and('o.active AND v.active'); w.and(`(o.valid_to = '' OR o.valid_to >= ${w.p(today)})`); w.and(`(o.last_departure = '' OR o.last_departure >= ${w.p(today)})`) } else w.and(`(NOT o.active OR NOT v.active OR (o.valid_to <> '' AND o.valid_to < ${w.p(today)}) OR (o.last_departure <> '' AND o.last_departure < ${w.p(today)}))`)
  if (q.fixed) w.and(`o.last_departure <> ''`)
  if (q.q) { const a = searchAreas(q.q), l = like(w, q.q); first = `(o.title ILIKE ${l}) DESC, `; w.and(`(o.title ILIKE ${l} OR o.destination ILIKE ${l} OR v.name ILIKE ${l} OR o.data->>'hotels' ILIKE ${l}${a.length ? ` OR o.area = ANY(${w.p(a)})` : ''})`) }
  const { rows } = await c.get('db').query(`SELECT ${COLS} ${FROM} ${w.sql} ORDER BY ${first}o.updated_at DESC, o.title LIMIT 101 OFFSET ${w.p(page * 100)}`, w.params)
  return c.json({ offers: rows.slice(0, 100).map((r) => hide(c, toOffer(r))), more: rows.length > 100 })
})
vendors.get('/offers/:id', async (c) => c.json(hide(c, await getOffer(c, c.req.param('id')))))
vendors.post('/offers', async (c) => { need(c, 'vendors.edit'); const d = await body(c, offerSchema.extend({ vendor_id: id })); await needVendor(c.get('db'), d.vendor_id); return c.json(await insert(c.get('db'), 'offers', json({ id: uid(), vendor_id: d.vendor_id, user_id: c.get('me').id, ...toRow(d) }))) })
vendors.put('/offers/:id', async (c) => {
  need(c, 'vendors.edit'); need(c, 'costing.view'); const cur = await getOffer(c, c.req.param('id')), d = await body(c, offerSchema.extend({ vendor_id: id })), w = new Where(); await needVendor(c.get('db'), d.vendor_id)
  const p = json({ ...toRow({ ...d, raw: d.raw || cur.raw || '' }), vendor_id: d.vendor_id, history: past(cur, d) })
  await c.get('db').query(`UPDATE offers SET ${setClause(w, p, Object.keys(p)).join(', ')}, updated_at = now(), is_sample = false WHERE id = ${w.p(cur.id)}`, w.params); return c.json(hide(c, await getOffer(c, cur.id)))
})
vendors.patch('/offers/:id', async (c) => { need(c, 'vendors.edit'); const d = await body(c, z.object({ active: z.boolean() })); await c.get('db').query('UPDATE offers SET active = $1 WHERE id = $2', [d.active, c.req.param('id')]); return c.json({ ok: true }) })
vendors.delete('/offers/:id', async (c) => { need(c, 'vendors.edit'); const o = await getOffer(c, c.req.param('id')); await c.get('db').query('DELETE FROM offers WHERE id = $1', [o.id]); await audit(c, 'Deleted vendor package', `${o.vendor_name}: ${o.title}`); return c.json({ ok: true }) })
async function needVendor(q: Q, vid: string) { if (!(await q.query('SELECT 1 FROM vendors WHERE id = $1', [vid])).rows[0]) fail(404, 'This vendor was deleted.') }
const past = (o: Offer, d: { price: number; currency: string }) => !o.price || (o.price === d.price && o.currency === d.currency) ? o.history || [] : [{ at: new Date(o.updated_at).toISOString().slice(0, 10), price: o.price, currency: o.currency }, ...(o.history || [])].slice(0, 12)

/* ---------- bulk import ---------- */
const near = async (q: Q, ds: { destination: string; title: string }[], vendor = '') => { const areas = [...new Set(ds.flatMap((d) => { const a = searchAreas(`${d.destination}\n${d.title}`); return a.length ? a : [''] }))]; return (await q.query(`SELECT ${COLS} ${FROM} WHERE o.area = ANY($1) AND ($2 = '' OR o.vendor_id = $2) AND (o.active OR $2 <> '') ORDER BY o.updated_at DESC LIMIT 3000`, [areas, vendor])).rows.map(toOffer) }
/** Tells, before anything is saved, what we already hold from this vendor and what others charge for the same thing. */
vendors.post('/check', async (c) => {
  need(c, 'vendors.edit'); const d = await body(c, z.object({ items: z.array(offerSchema.extend({ vendor_id: s(40) })).max(100) })), db = c.get('db'), all = await near(db, d.items), fx = (await settings(db)).fx || {}
  return c.json(d.items.map((x) => {
    const mine = x.vendor_id ? all.find((o) => o.vendor_id === x.vendor_id && sameOffer(o, x)) : undefined, p = inr(x, fx)
    const rivals = all.filter((o) => o.vendor_id !== x.vendor_id && o.unit === x.unit && !expired(o) && similarOffer(o, x)).map((o) => ({ id: o.id, vendor_name: o.vendor_name, title: o.title, nights: o.nights, price: inr(o, fx) })).filter((o) => o.price).sort((a, b) => a.price! / (a.nights || 1) - b.price! / (b.nights || 1))
    return { same: mine ? { id: mine.id, title: mine.title, price: mine.price, currency: mine.currency, updated_at: mine.updated_at, unchanged: mine.price === x.price && mine.currency === x.currency && mine.valid_to === x.valid_to && mine.departures.map((y) => `${y.date}${y.seats}${y.price}`).join() === sortDates(x.departures).map((y) => `${y.date}${y.seats}${y.price}`).join() } : null, rivals: can(c.get('me'), 'costing.view') ? rivals.slice(0, 3) : [], count: rivals.length, inr: p }
  }))
})
vendors.post('/import', async (c) => {
  need(c, 'vendors.edit')
  const d = await body(c, z.object({ import_id: id.optional(), name: txt(200), vendor_id: id.optional(), vendor: vendorSchema.optional(), offers: z.array(offerSchema).min(1).max(100) })), me = c.get('me')
  return c.json(await c.get('db').tx(async (q) => {
    if (d.import_id && !(await q.query(`SELECT 1 FROM imports WHERE id = $1 AND user_id = $2 AND kind = 'offers' AND undone_at IS NULL`, [d.import_id, me.id])).rows[0]) fail(404, 'This import was undone or belongs to someone else.')
    const imp = d.import_id || (await insert(q, 'imports', { id: uid(), kind: 'offers', name: d.name || 'Vendor packages', user_id: me.id })).id
    let vid = d.vendor_id; if (vid) await needVendor(q, vid)
    else { if (!d.vendor) fail(400, 'Choose the vendor.'); const n = phoneDigits(d.vendor!.phone), had = (await q.query(`SELECT id FROM vendors WHERE lower(name) = lower($1) OR ($2 <> '' AND phone_norm = $2) LIMIT 1`, [d.vendor!.name, n])).rows[0]; vid = had?.id || (await insert(q, 'vendors', { id: uid(), ...d.vendor, phone_norm: n, import_id: imp })).id }
    const held = await near(q, d.offers, vid), add: Row[] = []; let updated = 0
    for (const x of d.offers) {
      const row = toRow(x), old = held.find((o) => sameOffer(o, x))
      if (!old) { add.push({ id: uid(), vendor_id: vid, user_id: me.id, import_id: imp, history: [], active: true, is_sample: false, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...row }); continue }
      // A short rate update must not wipe the day plan or inclusions saved from a fuller message.
      const data: Row = { ...row.data }; for (const k of DATA) if (Array.isArray(data[k]) ? !(data[k] as unknown[]).length : !data[k]) data[k] = old[k]
      const next = { ...row, data, price: x.price || old.price, currency: x.price ? x.currency : old.currency, departures: x.departures.length ? row.departures : old.departures, last_departure: x.departures.length ? row.last_departure : old.departures.at(-1)?.date || '', valid_to: x.valid_to || (x.departures.length ? '' : old.valid_to), history: past(old, x.price ? x : old), import_id: imp }
      const w = new Where(), p = json(next)
      await q.query(`UPDATE offers o SET before = CASE WHEN o.import_id = ${w.p(imp)} THEN o.before ELSE to_jsonb(o) - 'before' END, ${setClause(w, p, Object.keys(p)).join(', ')}, updated_at = now() WHERE id = ${w.p(old.id)}`, w.params); updated++
    }
    await insertAll(q, 'offers', add); await q.query('UPDATE imports SET added = added + $2, updated = updated + $3 WHERE id = $1', [imp, add.length, updated]); if (!d.import_id) await audit(c, 'Imported vendor packages', d.name, q)
    return { import_id: imp, vendor_id: vid, added: add.length, updated }
  }))
})
vendors.get('/imports', async (c) => { need(c, 'vendors.edit'); return c.json((await c.get('db').query(`SELECT i.*, u.name AS user_name, (SELECT count(*)::int FROM offers o WHERE o.import_id = i.id) AS here FROM imports i LEFT JOIN users u ON u.id = i.user_id WHERE i.kind = 'offers' ORDER BY i.created_at DESC LIMIT 20`)).rows) })
/** Takes back an import: new packages go, updated ones return to their earlier rate. */
vendors.delete('/imports/:id', async (c) => {
  need(c, 'vendors.edit'); const iid = c.req.param('id')
  return c.json(await c.get('db').tx(async (q) => {
    const i = (await q.query(`SELECT * FROM imports WHERE id = $1 AND kind = 'offers' AND undone_at IS NULL`, [iid])).rows[0] || fail(404, 'This import was already taken back.')
    const out = await q.query('DELETE FROM offers WHERE import_id = $1 AND before IS NULL RETURNING id', [iid]), back = await q.query('SELECT id, before FROM offers WHERE import_id = $1', [iid]), keys = ['kind', 'tour', 'title', 'destination', 'area', 'nights', 'price', 'currency', 'unit', 'valid_from', 'valid_to', 'last_departure', 'departures', 'data', 'source', 'raw', 'history', 'import_id', 'updated_at']
    for (const o of back.rows) { const w = new Where(), p = json(Object.fromEntries(keys.map((k) => [k, o.before[k] ?? null]))); await q.query(`UPDATE offers SET ${setClause(w, p, keys).join(', ')}, before = NULL WHERE id = ${w.p(o.id)}`, w.params) }
    await q.query('DELETE FROM vendors v WHERE import_id = $1 AND NOT EXISTS (SELECT 1 FROM offers o WHERE o.vendor_id = v.id)', [iid]); await q.query('UPDATE imports SET undone_at = now() WHERE id = $1', [iid]); await audit(c, 'Took back a vendor import', i.name, q)
    return { removed: out.rows.length, restored: back.rows.length }
  }))
})

/* ---------- planner ---------- */
/** Everything we already hold for a trip: vendor packages and rates, our own templates, and quotes made before. */
vendors.get('/suggest', async (c) => {
  need(c, 'itineraries.create'); const q = c.req.query(), me = c.get('me'), db = c.get('db'), kind = (KIND_KEYS.includes(q.kind as never) ? q.kind : 'package') as Kind, dest = (q.destination || '').slice(0, 200), nights = +(q.nights || 0) || null
  if (!dest.trim()) return c.json({ offers: [], ours: [] })
  const areas = searchAreas(dest), set = await settings(db), fx = set.fx || {}
  const rows = can(me, 'vendors.view') ? (await db.query(`SELECT ${COLS} ${FROM} WHERE o.active AND v.active AND (o.area = ANY($1) OR ($2 AND (o.destination ILIKE $3 OR o.title ILIKE $3))) ORDER BY o.updated_at DESC LIMIT 1000`, [areas, !areas.length, `%${dest.trim().replace(/[\\%_]/g, '\\$&')}%`])).rows.map(toOffer) : []
  const found = matchOffers({ kind, destination: dest, nights, date: /^\d{4}-\d\d-\d\d$/.test(q.date || '') ? q.date : '', pax: +(q.pax || 2) || 2, budget: +(q.budget || 0) || null }, rows, fx).filter((m) => m.score > 0 || m.offer.kind === kind), seen = can(me, 'costing.view')
  const w = new Where(); if (!me.all_brands) w.and(`i.brand_id = ANY(${w.p(me.brand_ids)})`); if (!can(me, 'itineraries.view_all')) { const p = w.p(me.id); w.and(`(i.is_template OR i.owner_id = ${p} OR l.owner_id = ${p})`) } if (q.not) w.and(`i.id <> ${w.p(q.not)}`); w.and(`COALESCE(i.doc->>'kind', 'package') = ${w.p(kind)}`); w.and(`i.destination <> ''`)
  const ours = (await db.query(`SELECT i.id, i.title, i.destination, i.status, i.total, i.currency, i.is_template, i.brand_id, i.updated_at, i.doc->>'scene' AS scene, i.doc->>'cover_media_id' AS cover_media_id, (i.doc->>'nights')::int AS nights, i.doc->>'tour' AS tour, i.doc->>'start_date' AS start_date, (i.doc->>'adults')::int AS adults, l.name AS lead_name FROM itineraries i LEFT JOIN leads l ON l.id = i.lead_id ${w.sql} ORDER BY i.is_template DESC, i.updated_at DESC LIMIT 600`, w.params)).rows
    .filter((i) => sameArea(dest, i.destination || i.title)).map((i) => ({ ...i, score: (i.is_template ? 30 : 0) + (i.status === 'accepted' ? 20 : 0) + (nights ? -Math.min(30, Math.abs((i.nights || 0) - nights) * 8) : 0) })).sort((a: Row, b: Row) => b.score - a.score).slice(0, 8)
  return c.json({ offers: found.slice(0, 30).map((m) => ({ ...m, offer: hide(c, m.offer), warn: seen ? m.warn : m.warn.filter((x) => !/budget/i.test(x)), net: seen ? inr({ price: m.departure?.price || m.offer.price, currency: m.offer.currency }, fx) : null })), ours })
})
const useSchema = z.object({ brand_id: id, lead_id: id.nullable().default(null), theme: theme.optional(), departure_id: id.optional(), start_date: day, nights: z.coerce.number().int().min(1).max(90).optional(), adults: z.coerce.number().int().min(1).max(500).default(2), children: z.coerce.number().int().min(0).max(200).default(0) })
/** Starts a quote from something a vendor sent. Built here, so staff who cannot see net rates still get a correct selling price. */
vendors.post('/offers/:id/use', async (c) => {
  need(c, 'itineraries.create'); const o = await getOffer(c, c.req.param('id')), d = await body(c, useSchema), db = c.get('db'), me = c.get('me'); needBrand(c, d.brand_id)
  const lead = d.lead_id ? await getLead(c, d.lead_id) : null, set = await settings(db), b = (await db.query('SELECT id, name, data FROM brands WHERE id = $1', [d.brand_id])).rows[0]
  const made = quoteFromOffer(o, { brand: { id: b.id, name: b.name, ...b.data }, settings: set, customer: lead?.name, adults: lead?.adults || d.adults, children: lead?.children ?? d.children, start_date: d.start_date || lead?.travel_date || '', nights: d.nights || lead?.nights, departure_id: d.departure_id, fx: set.fx || {}, markup: set.markup ?? 15 })
  const doc = docSchema.parse(inCurrency(made.doc, lead?.currency, set)) as ItineraryDoc, row = await db.tx(async (q) => {
    const x = await insert(q, 'itineraries', { id: uid(), brand_id: d.brand_id, lead_id: lead?.id || null, owner_id: me.id, title: doc.title, destination: doc.destination, theme: d.theme || (doc.kind === 'package' ? b.data.theme : 'essential') || 'essential', doc: JSON.stringify(doc), costing: JSON.stringify(costingSchema.parse(made.costing)), ...worth(doc) })
    if (lead) await log(q, lead.id, me.id, 'itinerary', `Started “${doc.title}” from a vendor package`); return x
  })
  return c.json({ id: row.id, checks: made.checks })
})
/** Adds a vendor's hotel, flight, cab, activity, visa or package cost to an open itinerary. */
vendors.post('/offers/:id/add', async (c) => {
  need(c, 'itineraries.create'); const o = await getOffer(c, c.req.param('id')), d = await body(c, z.object({ itinerary_id: id, version: z.number().int(), departure_id: id.optional() })), it = await getItinerary(c, d.itinerary_id), db = c.get('db'); if (it.is_template) need(c, 'templates.manage')
  const set = await settings(db), made = addOffer(docSchema.parse(it.doc) as ItineraryDoc, it.costing as Costing, o, { brand: {}, settings: set, departure_id: d.departure_id, fx: set.fx || {}, markup: set.markup ?? 15 }), doc = docSchema.parse(made.doc) as ItineraryDoc, w = worth(doc)
  const r = (await db.query('UPDATE itineraries SET doc = $1, costing = $2, total = $3, currency = $6, fx = $7, version = version + 1, updated_at = now() WHERE id = $4 AND version = $5 RETURNING version', [JSON.stringify(doc), JSON.stringify(costingSchema.parse(made.costing)), w.total, it.id, d.version, w.currency, w.fx])).rows[0] || fail(409, 'Someone else changed this itinerary while you had it open. Reload to see their version.')
  return c.json({ version: r.version, checks: made.checks })
})
