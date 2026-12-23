import { z } from 'zod'
import { allow, token } from './auth'
import { audit, body, brandOut, can, fail, getBooking, getItinerary, getLead, log, need, needBrand, router, type C } from './ctx'
import { insert, Where, type Q, type Row } from './db'
import { mailFrom, sendMail } from './mail'
import { emailsSchema, formsSchema, invoiceSchema, mailSchema, plansSchema, textsSchema } from './schemas'
import { replanBookings } from './follow'
import { DEFAULT_SETTINGS, type Settings } from '../shared/types'
import { invoiceProblem, invoiceSum, sellerOf, seriesOf, type InvoiceKind } from '../shared/invoice'
import { formsOf, readAnswers } from '../shared/feedback'
import { payFor, payIn } from '../shared/pay'
import { roundTo } from '../shared/currency'
import { money, phoneDigits, todayIST, uid } from '../shared/format'

const settings = async (q: Q): Promise<Settings> => ({ ...DEFAULT_SETTINGS, ...(await q.query('SELECT data FROM settings WHERE id = 1')).rows[0]?.data })
const getBrand = async (q: Q, id: string) => brandOut((await q.query('SELECT * FROM brands WHERE id = $1', [id])).rows[0] || fail(404, 'This website no longer exists.'))
const ip = (c: C) => c.req.header('x-nf-client-connection-ip') || c.req.header('x-forwarded-for')?.split(',')[0].trim() || 'local'
/** What a guest may see about a website. */
const face = (b: ReturnType<typeof brandOut>, pay: Settings['pay'] = []) => ({ name: b.name, slug: b.slug, domain: b.domain, tagline: b.tagline, color: b.color, accent: b.accent, logo_id: b.logo_id, scene: b.scene, phone: b.phone, whatsapp: b.whatsapp, email: b.email, address: b.address, gstin: b.gstin, terms: '', quote_prefix: b.quote_prefix, pay })

/* ---------- invoices ---------- */
export const invoices = router()
const I = `i.*, i.doc->'buyer'->>'name' AS customer`
/** People see invoices of bookings they can open. Invoices without a booking need the wider view. */
function invoiceScope(c: C) {
  const me = c.get('me'), w = new Where(); if (!me.all_brands) w.and(`i.brand_id = ANY(${w.p(me.brand_ids)})`)
  if (!can(me, 'leads.view_all')) w.and(`EXISTS (SELECT 1 FROM bookings b WHERE b.id = i.booking_id AND b.owner_id = ${w.p(me.id)})`)
  return w
}
async function getInvoice(c: C, id: string): Promise<Row> { const w = invoiceScope(c); w.and(`i.id = ${w.p(id)}`); return (await c.get('db').query(`SELECT ${I} FROM invoices i ${w.sql}`, w.params)).rows[0] || fail(404, 'This invoice does not exist, or you do not have access to it.') }
invoices.get('/', async (c) => {
  const w = invoiceScope(c), q = c.req.query(), day = /^\d{4}-\d\d-\d\d$/
  if (q.brand) w.and(`i.brand_id = ${w.p(q.brand)}`); if (q.kind) w.and(`i.kind = ${w.p(q.kind)}`); if (q.booking) w.and(`i.booking_id = ${w.p(q.booking)}`)
  if (day.test(q.from || '')) w.and(`i.issued_on >= ${w.p(q.from)}`); if (day.test(q.to || '')) w.and(`i.issued_on <= ${w.p(q.to)}`)
  if (q.q) { const like = w.p(`%${q.q.replace(/[\\%_]/g, '\\$&')}%`); w.and(`(i.number ILIKE ${like} OR i.doc->'buyer'->>'name' ILIKE ${like} OR i.doc->'buyer'->>'gstin' ILIKE ${like})`) }
  return c.json({ invoices: (await c.get('db').query(`SELECT ${I} FROM invoices i ${w.sql} ORDER BY i.issued_on DESC, i.created_at DESC LIMIT 2000`, w.params)).rows })
})
invoices.get('/:id', async (c) => c.json(await getInvoice(c, c.req.param('id'))))

const sums = (doc: Parameters<typeof invoiceSum>[0]) => { const { taxable, cgst, sgst, igst, tcs, total } = invoiceSum(doc); return { taxable, cgst, sgst, igst, tcs, total } }
async function check(c: C) {
  need(c, 'invoices.manage'); const d = await body(c, invoiceSchema); needBrand(c, d.brand_id)
  const db = c.get('db'), bk = d.booking_id ? await getBooking(c, d.booking_id) : null; if (bk && bk.brand_id !== d.brand_id) fail(400, 'The booking belongs to another website.')
  if (!bk) need(c, 'leads.view_all')
  const brand = await getBrand(db, d.brand_id)
  // Who is billing always comes from the admin settings, never from the form.
  d.doc.seller = sellerOf(brand, await settings(db)); if (d.doc.buyer.gstin && !d.doc.buyer.state) d.doc.buyer.state = d.doc.buyer.gstin.slice(0, 2)
  const p = invoiceProblem(d.kind, d.doc); if (p) fail(400, p)
  if (d.issued_on > todayIST()) fail(400, 'The invoice date cannot be in the future.')
  return { d, bk, brand }
}
invoices.post('/', async (c) => {
  const { d, bk, brand } = await check(c), me = c.get('me'), sample = !!bk?.is_sample
  const r = await c.get('db').tx(async (q) => {
    // Practice invoices for sample bookings have their own numbers, so real ones stay in sequence.
    const series = sample ? 'SAMPLE/' : seriesOf(d.kind, brand.quote_prefix, d.issued_on)
    await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`inv:${series}`])
    const last = (await q.query('SELECT max(seq) AS n, max(issued_on) AS day FROM invoices WHERE series = $1', [series])).rows[0], seq = (last.n || 0) + 1
    if (!sample && d.kind !== 'proforma' && last.day && d.issued_on < last.day) fail(400, `The last number in this series is dated ${last.day.split('-').reverse().join('/')}. Use that date or later, so numbers and dates stay in order.`)
    if (d.kind === 'credit') {
      const a = (await q.query(`SELECT * FROM invoices WHERE number = $1 AND kind = 'tax' AND brand_id = $2`, [d.doc.against, d.brand_id])).rows[0]; if (!a) fail(400, 'No invoice has that number.'); if (a!.status !== 'issued') fail(400, 'That invoice is already cancelled.')
      const used = +(await q.query(`SELECT COALESCE(sum(total),0) AS n FROM invoices WHERE kind = 'credit' AND status = 'issued' AND doc->>'against' = $1`, [d.doc.against])).rows[0].n
      if ((a!.doc.currency || 'INR') !== d.doc.currency) fail(400, `That invoice is in ${a!.doc.currency || 'INR'}. Use the same currency.`)
      if (roundTo(invoiceSum(d.doc).total + used - a!.total, d.doc.currency) > 0) fail(400, `This is more than the invoice. Up to ${money(a!.total - used, d.doc.currency)} can still be credited.`); d.doc.against_date = a!.issued_on
    }
    const x = await insert(q, 'invoices', { id: uid(), kind: d.kind, series, seq, number: `${series}${String(seq).padStart(4, '0')}`, brand_id: d.brand_id, booking_id: d.booking_id, issued_on: d.issued_on, doc: JSON.stringify(d.doc), ...sums(d.doc), token: token(16), user_id: me.id, is_sample: sample })
    if (bk?.lead_id) await log(q, bk.lead_id, me.id, 'invoice', `${({ proforma: 'Proforma invoice', tax: 'Invoice', credit: 'Credit note' } as Record<InvoiceKind, string>)[d.kind]} ${x.number} for ${money(x.total, d.doc.currency)}`)
    await audit(c, d.kind === 'credit' ? 'Issued credit note' : d.kind === 'tax' ? 'Issued invoice' : 'Made proforma invoice', `${x.number} ${d.doc.buyer.name} ${money(x.total, d.doc.currency)}`, q); return x
  }); return c.json(r)
})
invoices.patch('/:id', async (c) => {
  const x = await getInvoice(c, c.req.param('id')), { d } = await check(c)
  if (x.kind !== 'proforma' || d.kind !== 'proforma') fail(400, 'An issued invoice cannot be edited. Cancel it, or make a credit note.'); if (x.status !== 'issued') fail(400, 'This invoice is cancelled.')
  if (d.brand_id !== x.brand_id || d.booking_id !== x.booking_id) fail(400, 'A proforma stays with its booking. Make a new one instead.')
  const s = sums(d.doc)
  return c.json((await c.get('db').query('UPDATE invoices SET issued_on = $1, doc = $2, taxable = $3, cgst = $4, sgst = $5, igst = $6, tcs = $7, total = $8 WHERE id = $9 RETURNING *', [d.issued_on, JSON.stringify(d.doc), s.taxable, s.cgst, s.sgst, s.igst, s.tcs, s.total, x.id])).rows[0])
})
invoices.post('/:id/cancel', async (c) => {
  need(c, 'invoices.manage'); const x = await getInvoice(c, c.req.param('id')), d = await body(c, z.object({ reason: z.string().trim().min(3, 'Say why it is cancelled.').max(300) }))
  if (x.status !== 'issued') fail(400, 'This invoice is already cancelled.')
  await c.get('db').tx(async (q) => {
    if (x.kind === 'tax' && (await q.query(`SELECT 1 FROM invoices WHERE kind = 'credit' AND status = 'issued' AND doc->>'against' = $1`, [x.number])).rows[0]) fail(400, 'This invoice has a credit note. Cancel the credit note first.')
    await q.query(`UPDATE invoices SET status = 'cancelled', cancel_reason = $1 WHERE id = $2`, [d.reason, x.id]); await audit(c, 'Cancelled invoice', `${x.number} ${x.customer} ${money(x.total, x.doc.currency)}: ${d.reason}`, q)
  }); return c.json({ ok: true })
})

export const publicInvoice = router()
publicInvoice.get('/:token', async (c) => {
  const db = c.get('db'), x = (await db.query('SELECT * FROM invoices WHERE token = $1', [c.req.param('token')])).rows[0] || fail(404, 'This link is not right. Please ask us for a new one.')
  const s = await settings(db), b = await getBrand(db, x!.brand_id), { kind, number, status, issued_on, doc, is_sample } = x!
  return c.json({ invoice: { kind, number, status, issued_on, doc, is_sample }, brand: face(b, doc.show_pay && status === 'issued' && kind !== 'credit' ? payIn(payFor(s.pay, b.pay_ids), doc.currency) : []) })
})

/* ---------- feedback ---------- */
export const feedback = router()
function feedbackScope(c: C) {
  const me = c.get('me'), w = new Where(); if (!me.all_brands) w.and(`f.brand_id = ANY(${w.p(me.brand_ids)})`)
  if (!can(me, 'leads.view_all')) { const p = w.p(me.id); w.and(`(f.user_id = ${p} OR EXISTS (SELECT 1 FROM bookings b WHERE b.id = f.booking_id AND b.owner_id = ${p}) OR EXISTS (SELECT 1 FROM leads l WHERE l.id = f.lead_id AND l.owner_id = ${p}))`) }
  return w
}
feedback.get('/', async (c) => {
  const w = feedbackScope(c), q = c.req.query(); if (q.brand) w.and(`f.brand_id = ${w.p(q.brand)}`); if (q.booking) w.and(`f.booking_id = ${w.p(q.booking)}`); if (q.form) w.and(`f.form_id = ${w.p(q.form)}`)
  return c.json({ feedback: (await c.get('db').query(`SELECT f.*, COALESCE(b.destination, l.destination, '') AS destination FROM feedback f LEFT JOIN bookings b ON b.id = f.booking_id LEFT JOIN leads l ON l.id = f.lead_id ${w.sql} ORDER BY COALESCE(f.done_at, f.created_at) DESC LIMIT 1000`, w.params)).rows })
})
feedback.post('/link', async (c) => {
  const d = await body(c, z.object({ booking_id: z.string().max(40).nullable().default(null), lead_id: z.string().max(40).nullable().default(null), form_id: z.string().max(40) })), db = c.get('db'), me = c.get('me')
  const bk = d.booking_id ? await getBooking(c, d.booking_id) : null, l = bk?.lead_id ? { id: bk.lead_id } : d.lead_id ? await getLead(c, d.lead_id) : null, from = bk || l; if (!from) fail(400, 'Choose a booking or a lead.')
  const form = formsOf((await settings(db)).forms).find((f) => f.id === d.form_id) || fail(404, 'This form no longer exists.')
  const old = (await db.query('SELECT * FROM feedback WHERE form_id = $1 AND booking_id IS NOT DISTINCT FROM $2 AND ($2::text IS NOT NULL OR lead_id = $3) ORDER BY created_at DESC LIMIT 1', [form!.id, bk?.id || null, l?.id || null])).rows[0]; if (old && !old.done_at) return c.json(old)
  const src = (bk || l) as Row
  return c.json(await insert(db, 'feedback', { id: uid(), token: token(16), form_id: form!.id, form_name: form!.name, brand_id: src.brand_id, booking_id: bk?.id || null, lead_id: l?.id || null, customer: bk ? bk.customer : src.name, phone: src.phone, user_id: me.id, is_sample: !!src.is_sample }))
})
feedback.delete('/:id', async (c) => {
  need(c, 'templates.manage'); const w = feedbackScope(c); w.and(`f.id = ${w.p(c.req.param('id'))}`); const r = (await c.get('db').query(`SELECT f.* FROM feedback f ${w.sql}`, w.params)).rows[0] || fail(404, 'This feedback no longer exists.')
  await c.get('db').query('DELETE FROM feedback WHERE id = $1', [r!.id]); await audit(c, 'Deleted feedback', `${r!.customer}${r!.rating ? `, ${r!.rating} of 5` : ''}`); return c.json({ ok: true })
})

export const publicFeedback = router()
/** Either one guest’s own link, or a website’s open link: form id, a tilde, website name. */
async function openForm(c: C) {
  const t = c.req.param('token')!, db = c.get('db'), forms = formsOf((await settings(db)).forms), gone = () => fail(404, 'This link is no longer active. Please ask us for a new one.')
  if (t.includes('~')) {
    const [fid, slug] = t.split('~'), b = (await db.query('SELECT * FROM brands WHERE slug = $1 AND active', [slug])).rows[0] || gone(), form = forms.find((f) => f.id === fid) || gone()
    return { row: null as Row | null, brand: brandOut(b!), form: form! }
  }
  const row = (await db.query('SELECT * FROM feedback WHERE token = $1', [t])).rows[0] || gone(), form = forms.find((f) => f.id === row!.form_id) || gone()
  return { row: row as Row | null, brand: await getBrand(db, row!.brand_id), form: form! }
}
publicFeedback.get('/:token', async (c) => {
  const { row, brand, form } = await openForm(c)
  if (row && !row.opened_at && !/(?:^|;\s*)sid=/.test(c.req.header('cookie') || '')) await c.get('db').query('UPDATE feedback SET opened_at = now() WHERE id = $1', [row.id])
  return c.json({ form, brand: { ...face(brand), review_url: form.review ? brand.review_url || '' : '' }, name: row ? row.customer.trim().split(/\s+/)[0] : '', open: !row, done: !!row?.done_at })
})
publicFeedback.post('/:token', async (c) => {
  const db = c.get('db'); if (!(await allow(db, `fb:${ip(c)}`, 20, 60))) fail(429, 'Too many answers from this connection. Please try again later.')
  const { row, brand, form } = await openForm(c), d = await body(c, z.object({ answers: z.record(z.string().max(40), z.unknown()), publish: z.boolean().default(false), name: z.string().trim().max(120).default(''), phone: z.string().trim().max(30).default(''), website_url: z.string().max(200).default('') }))
  if (d.website_url) return c.json({ ok: true }); if (row?.done_at) fail(409, 'You have already answered. Thank you!')
  const r = readAnswers(form, d.answers); if (r.problem) fail(400, r.problem); if (!row && !d.name) fail(400, 'Please add your name.')
  const s = { answers: JSON.stringify(r.answers), rating: r.rating, nps: r.nps, publish: d.publish && form.consent, done_at: new Date() }
  await db.tx(async (q) => {
    let lead: Row | null = null, bk: Row | null = null
    if (row) {
      const ok = (await q.query('UPDATE feedback SET answers = $1, rating = $2, nps = $3, publish = $4, done_at = $5, opened_at = COALESCE(opened_at, now()) WHERE id = $6 AND done_at IS NULL RETURNING id', [s.answers, s.rating, s.nps, s.publish, s.done_at, row.id])).rows[0]; if (!ok) fail(409, 'You have already answered. Thank you!')
      if (row.lead_id) lead = (await q.query('SELECT id, owner_id FROM leads WHERE id = $1', [row.lead_id])).rows[0]; if (row.booking_id) bk = (await q.query('SELECT owner_id FROM bookings WHERE id = $1', [row.booking_id])).rows[0]
    } else {
      const norm = phoneDigits(d.phone); if (norm.length > 9) lead = (await q.query('SELECT id, owner_id FROM leads WHERE brand_id = $1 AND phone_norm = $2 ORDER BY created_at DESC LIMIT 1', [brand.id, norm])).rows[0] || null
      await insert(q, 'feedback', { id: uid(), token: token(16), form_id: form.id, form_name: form.name, brand_id: brand.id, lead_id: lead?.id || null, customer: d.name, phone: d.phone, opened_at: new Date(), ...s })
    }
    const said = [r.rating && `${r.rating} of 5 stars`, ...r.answers.filter((a) => a.kind === 'text').map((a) => `${a.q} ${a.v}`)].filter(Boolean).join('\n')
    if (lead) { await log(q, lead.id, null, 'feedback', said.slice(0, 1500)); await q.query('UPDATE leads SET last_activity_at = now() WHERE id = $1', [lead.id]) }
    const owner = bk?.owner_id || lead?.owner_id || row?.user_id
    if (r.rating && r.rating <= 3 && owner) await insert(q, 'tasks', { id: uid(), lead_id: lead?.id || null, owner_id: owner, title: `Call ${row?.customer || d.name}: gave ${r.rating} of 5 stars`, type: 'call', due_at: new Date() })
  })
  return c.json({ ok: true })
})

/* ---------- email ---------- */
export const mail = router()
mail.post('/send', async (c) => {
  const d = await body(c, mailSchema), db = c.get('db'), me = c.get('me'); needBrand(c, d.brand_id)
  const bk = d.booking_id ? await getBooking(c, d.booking_id) : null, l = d.lead_id ? await getLead(c, d.lead_id) : null, it = d.itinerary_id ? await getItinerary(c, d.itinerary_id) : null
  if (!bk && !l && !it) fail(400, 'Open a lead, itinerary or booking to send an email.'); if ([bk, l, it].some((x) => x && x.brand_id !== d.brand_id)) fail(400, 'This email belongs to another website.')
  if (d.files.reduce((n, f) => n + f.data.length, 0) > 5.4e6) fail(413, 'The attachments are too large. Send the link instead.')
  const b = await getBrand(db, d.brand_id); if (!mailFrom(b.slug)) fail(503, 'Sending is not set up yet. Use Gmail or your email app for now.')
  if (!(await allow(db, `mail:${me.id}`, 60, 60))) fail(429, 'You have sent a lot of emails this hour. Please wait a little.')
  try { await sendMail({ slug: b.slug, name: b.name, to: d.to, replyTo: b.email || me.email, subject: d.subject, html: d.html, text: d.text, files: d.files }) }
  catch (e) { console.error('mail', e); const m = String((e as Row)?.code || ''); fail(502, m === 'EAUTH' ? 'The mail server refused the sign-in. An admin should check SMTP_URL in Netlify.' : m === 'EENVELOPE' ? 'The mail server refused this address. Please check it.' : 'The email could not be sent. Nothing was delivered. Try again, or use Gmail.') }
  const lead = l?.id || bk?.lead_id || it?.lead_id
  if (lead) await log(db, lead, me.id, 'email', `${d.subject}\nTo ${d.to.join(', ')}${d.files.length ? `, with ${d.files.map((f) => f.name).join(', ')}` : ''}`); else await audit(c, 'Sent email', `${d.subject}, to ${d.to.join(', ')}`)
  return c.json({ ok: true })
})

/* ---------- templates and forms ---------- */
export const templates = router()
const save = async (c: C, d: object, what: string) => { await c.get('db').query('UPDATE settings SET data = data || $1::jsonb WHERE id = 1', [JSON.stringify(d)]); await audit(c, what); return c.json({ ok: true }) }
templates.put('/emails', async (c) => { need(c, 'templates.manage'); return save(c, await body(c, emailsSchema), 'Changed email templates') })
templates.put('/texts', async (c) => { need(c, 'templates.manage'); return save(c, await body(c, textsSchema), 'Changed follow-up messages') })
templates.put('/plans', async (c) => { need(c, 'templates.manage'); const r = await save(c, await body(c, plansSchema), 'Changed follow-up plans'); await c.get('db').tx(replanBookings); return r })
templates.put('/forms', async (c) => { need(c, 'templates.manage'); const d = await body(c, formsSchema); if (new Set(d.forms.map((f) => f.id)).size !== d.forms.length || d.forms.some((f) => new Set(f.questions.map((x) => x.id)).size !== f.questions.length)) fail(400, 'Two items share the same id. Please reload and try again.'); return save(c, d, 'Changed feedback forms') })
