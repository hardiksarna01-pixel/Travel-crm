import type { Context } from 'hono'
import { insert, setClause, Where, type Q, type Row } from './db'
import { allow, sha } from './auth'
import { fail, log, nextOwner, router, type C, type Env } from './ctx'
import { startPlan, stopPlans } from './follow'
import { MESSAGE_MAX, readIntake, type Intake } from '../shared/intake'
import { phoneDigits, uid } from '../shared/format'

/** Public. The key in the address says which website an enquiry belongs to; nothing in the enquiry itself can change that. */
export const capture = router()
export const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, GET, OPTIONS' }
export const ip = (c: Context<Env>) => c.req.header('x-nf-client-connection-ip') || c.req.header('x-forwarded-for')?.split(',')[0].trim() || 'local'
const MAX_TEXT = 100_000, AGAIN = 10 // minutes in which the same enquiry, sent without an id, counts as one

const bad = (c: C, status: 400 | 404 | 413 | 429, error: string, more: Row = {}, headers: Record<string, string> = {}) => c.json({ error, ...more }, status, { ...CORS, ...headers })
const brandOf = async (c: C) => (await c.get('db').query('SELECT * FROM brands WHERE capture_key = $1 AND active', [c.req.param('key')])).rows[0]
/** The same enquiry always gives the same text, whatever order its fields came in. */
const steady = (v: unknown): string => Array.isArray(v) ? `[${v.map(steady).join()}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${steady((v as Row)[k])}`).join()}}` : JSON.stringify(v)

/** The enquiry as fields, or a sentence saying why it could not be read. */
async function open(c: C): Promise<{ raw: Row; form: boolean } | string> {
  if ((c.req.header('content-type') || '').includes('form')) {
    const all = await c.req.parseBody({ all: true }).catch(() => null)
    return all ? { raw: all as Row, form: true } : 'The form could not be read.'
  }
  let raw: unknown; try { raw = JSON.parse(await c.req.text()) } catch { return 'The enquiry is not valid JSON.' }
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? { raw: raw as Row, form: false } : 'Send one enquiry at a time, as a JSON object.'
}

/** Saves one enquiry. Runs one at a time for each website, so two copies arriving together cannot both be new. */
async function save(q: Q, brand: Row, x: Intake) {
  const { lead: f } = x, given = steady(x.given), hash = sha(given), id = x.submission_id || null, norm = phoneDigits(f.phone)
  await q.query('SELECT pg_advisory_xact_lock(727274, hashtext($1))', [brand.id])
  // The id and the content must both match. A form that reuses one id for different guests still gets every guest saved.
  const seen = (await q.query(id ? 'SELECT repeat FROM enquiries WHERE brand_id = $1 AND hash = $2 AND submission_id = $3 LIMIT 1' : `SELECT repeat FROM enquiries WHERE brand_id = $1 AND hash = $2 AND submission_id IS NULL AND created_at > now() - interval '${AGAIN} minutes' ORDER BY created_at DESC LIMIT 1`, id ? [brand.id, hash, id] : [brand.id, hash])).rows[0]
  if (seen) return { repeat: seen.repeat as boolean, duplicate: true }
  const keep = (lead_id: string, repeat: boolean) => insert(q, 'enquiries', { id: uid(), brand_id: brand.id, lead_id, submission_id: id, hash, repeat, consent: x.consent, consent_text: x.consent_text, given })

  const old = norm || f.email ? (await q.query(`SELECT * FROM leads WHERE brand_id = $1 AND ${norm ? 'phone_norm = $2' : `email <> '' AND lower(email) = $2`} AND status NOT IN ('won','lost') AND created_at > now() - interval '90 days' ORDER BY created_at DESC LIMIT 1`, [brand.id, norm || f.email.toLowerCase()])).rows[0] : null
  if (old) {
    await keep(old.id, true); await log(q, old.id, null, 'reenquiry', `Enquired again\n${x.details}`)
    // Blanks in the trip are filled. What is there stays, and so do the phone and email: the form is public, so only staff change where quotes are sent.
    const fill: Row = {}; for (const k of ['city', 'destination', 'travel_date', 'nights'] as const) if (!old[k] && f[k]) fill[k] = f[k]
    if (old.budget === null && f.budget !== null) { fill.budget = f.budget; fill.currency = f.currency }
    if (/^website visitor$/i.test(old.name) && f.name !== old.name) fill.name = f.name
    const w = new Where(), set = setClause(w, fill, Object.keys(fill))
    await q.query(`UPDATE leads SET ${[...set, 'last_activity_at = now()', 'updated_at = now()', `priority = 'hot'`].join(', ')} WHERE id = ${w.p(old.id)}`, w.params)
    if (old.owner_id) { await stopPlans(q, old.id); await insert(q, 'tasks', { id: uid(), lead_id: old.id, owner_id: old.owner_id, title: 'Enquired again: call now', type: 'call', due_at: new Date() }) }
    return { repeat: true, duplicate: false }
  }
  const owner = await nextOwner(q, brand), l = await insert(q, 'leads', { id: uid(), brand_id: brand.id, ...f, phone_norm: norm, owner_id: owner })
  await keep(l.id, false); await startPlan(q, 'lead', l as never)
  await log(q, l.id, null, 'created', [`Enquiry from ${brand.name}${f.utm_campaign ? `, campaign ${f.utm_campaign}` : ''}`, x.consent !== null && `Contact consent: ${x.consent ? 'Yes' : 'No'}`, x.text.length > MESSAGE_MAX && x.text].filter(Boolean).join('\n'))
  return { repeat: false, duplicate: false }
}

capture.options('/:key', (c) => c.body(null, 204, CORS))
capture.get('/:key', async (c) => { const b = await brandOf(c) || fail(404, 'Unknown form key.'); return c.json({ name: b.name, color: b.data.color }, 200, CORS) })
capture.post('/:key', async (c) => {
  const db = c.get('db'), brand = await brandOf(c); if (!brand) return bad(c, 404, 'Unknown form key.')
  if (!(await allow(db, `cap:${brand.id}:${ip(c)}`, 120, 10))) return bad(c, 429, 'Too many enquiries. Please try again in a few minutes.', {}, { 'retry-after': '600' })
  const got = await open(c); if (typeof got === 'string') return bad(c, 400, got)
  const { raw, form } = got
  if (raw.website_url || raw._gotcha) return c.json({ ok: true }, 200, CORS) // honeypot filled by a bot
  const x = readIntake(raw, c.req.header('idempotency-key') || '')
  if (JSON.stringify(x.given).length > MAX_TEXT) return bad(c, 413, 'This enquiry is too long.')
  const wrong = Object.values(x.problems); if (wrong.length) return bad(c, 400, wrong.join(' '), { fields: x.problems })
  if (!x.lead.phone && !x.lead.email) return bad(c, 400, 'Send a phone number or an email.', { fields: { phone: 'Send a phone number or an email.' } })
  const r = await db.tx((q) => save(q, brand, x))
  // Only redirect to the website that owns the form.
  const back = form && typeof raw.redirect === 'string' && /^https?:\/\//.test(raw.redirect) && URL.canParse(raw.redirect) ? raw.redirect : ''
  if (back && new URL(back).hostname.replace(/^www\./, '') === brand.domain.replace(/^www\./, '')) return c.redirect(back, 303)
  return c.json({ ok: true, repeat: r.repeat, ...(r.duplicate ? { duplicate: true } : {}), ...(x.warnings.length ? { warnings: x.warnings } : {}) }, 200, CORS)
})
