import { timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { insert, type Q, type Row } from './db'
import { sha } from './auth'
import { log, nextOwner } from './ctx'
import { startPlan, stopPlans } from './follow'
import { CURRENCIES } from '../shared/currency'
import { KIND_KEYS } from '../shared/kinds'
import { phoneDigits, uid } from '../shared/format'
import type { Kind } from '../shared/types'

/* ---------- what every enquiry goes through ---------- */

/** Enquiries for one website are saved one after another, so two at the same moment cannot both create the lead. */
export const lockBrand = async (q: Q, id: string, key: string): Promise<Row | undefined> => (await q.query('SELECT * FROM brands WHERE id = $1 AND capture_key = $2 AND active FOR UPDATE', [id, key])).rows[0]
const OPEN = `brand_id = $1 AND status NOT IN ('won','lost') AND created_at > now() - interval '90 days'`
export const openByPhone = async (q: Q, brand: string, norm: string): Promise<Row | undefined> => (norm ? (await q.query(`SELECT * FROM leads WHERE ${OPEN} AND phone_norm = $2 ORDER BY created_at DESC LIMIT 1`, [brand, norm])).rows[0] : undefined)

export async function askedAgain(q: Q, old: Row, text: string) {
  await log(q, old.id, null, 'reenquiry', text)
  await q.query(`UPDATE leads SET last_activity_at = now(), updated_at = now(), priority = 'hot' WHERE id = $1`, [old.id])
  if (old.owner_id) { await stopPlans(q, old.id); await insert(q, 'tasks', { id: uid(), lead_id: old.id, owner_id: old.owner_id, title: 'Enquired again: call now', type: 'call', due_at: new Date() }) }
}
export async function newLead(q: Q, brand: Row, fields: Row, text: string, receipts: boolean) {
  const owner_id = await nextOwner(q, brand, receipts), l = await insert(q, 'leads', { id: uid(), brand_id: brand.id, ...fields, owner_id })
  await startPlan(q, 'lead', l as never); await log(q, l.id, null, 'created', text); return l
}

/* ---------- version 1: sent by a website's own server, safe to send again ---------- */

/** The forms that may send enquiries. A new form on a website is added here first. */
export const FORM_KINDS = ['contact', 'get_quote', 'homepage_quote', 'habibi_popup', 'inline_form', 'floating_quote', 'exit_popup', 'itinerary_builder_save', 'itinerary_builder_pdf', 'itinerary_builder_quote', 'package_itinerary_email', 'package_booking', 'safari_booking', 'safari_plan'] as const
export const MAX_BODY = 48 * 1024
export const tokenName = (slug: string) => `CAPTURE_TOKEN_${slug.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`
export const tokenFor = (slug: string) => process.env[tokenName(slug)]?.trim() || ''
/** Why this website's token cannot be used yet. Never includes the token. */
export function tokenProblem(b: Row, all: Row[]) {
  const t = tokenFor(b.slug)
  if (!t) return 'missing'
  if (t.length < 32) return 'short'
  if (all.some((x) => x.capture_key === t)) return 'public'
  return all.some((x) => x.id !== b.id && tokenFor(x.slug) === t) ? 'shared' : ''
}
const bearer = (h?: string) => /^Bearer\s+(\S+)$/i.exec(h || '')?.[1] || ''
export const tokenMatches = (slug: string, header?: string) => { const want = tokenFor(slug), got = bearer(header); return !!want && !!got && timingSafeEqual(Buffer.from(sha(want)), Buffer.from(sha(got))) }
/** Anything that looks like version 1 is held to its rules. It never falls back to the open form, which cannot tell a resend from a new enquiry. */
export const isSigned = (raw: Row, slug: string, header?: string) => raw?.integration_version !== undefined || raw?.submission_key !== undefined || tokenMatches(slug, header)

/** Half an emoji, left when a website cuts a long message, would be refused by the database. */
const text = (max: number) => z.string().trim().min(1).max(max).refine((v) => !v.includes('\0')).overwrite((v) => v.replace(/\p{Surrogate}/gu, '\uFFFD'))
/** The address and path only. Search strings and fragments can hold personal details. */
const page = text(500).transform((v, c) => { try { const u = new URL(v); if (/^https?:$/.test(u.protocol)) return u.origin + u.pathname } catch { /* not an address */ } c.addIssue({ code: 'custom', message: 'Not a web address' }); return z.NEVER })
const day = z.string().refine((v) => /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(+new Date(v)) && new Date(v).toISOString().slice(0, 10) === v)
const touch = z.strictObject({ utm_source: text(120), utm_medium: text(120), utm_campaign: text(160), gclid: text(160), fbclid: text(160), landing_url: page }).partial()
const PRIVATE = /pass(port|word)|aadha+r|\bpan\b|permit|(credit|debit) card|card (no|num)|\bcvv\b|\botp\b|token|secret/i
const answer = z.union([text(500), z.number().finite(), z.boolean(), z.array(z.union([text(120), z.number().finite()])).min(1).max(20)])
export const signed = z.strictObject({
  integration_version: z.literal(1), submission_key: z.uuid().transform((v) => v.toLowerCase()), occurred_at: z.iso.datetime({ offset: true }).transform((v) => new Date(v).toISOString()),
  form_kind: z.enum(FORM_KINDS), form_source: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}$/i),
  name: text(120).optional(), phone: text(30).optional(), email: text(160).pipe(z.email()).optional(), city: text(80).optional(), destination: text(120).optional(),
  service: z.enum(KIND_KEYS as [Kind, ...Kind[]]).optional(), message: text(3800).optional(), travel_date: day.optional(), nights: z.number().int().min(0).max(90).optional(), adults: z.number().int().min(1).max(500).optional(), children: z.number().int().min(0).max(200).optional(),
  budget: z.number().min(1).max(1e10).optional(), currency: z.enum(CURRENCIES as [string, ...string[]]).optional(),
  utm_source: text(120).optional(), utm_medium: text(120).optional(), utm_campaign: text(160).optional(), gclid: text(160).optional(), fbclid: text(160).optional(), page_url: page.optional(),
  first_touch: touch.optional(), last_touch: touch.optional(),
  qualification: z.record(z.string().regex(/^[a-z][a-z0-9_]{0,39}$/).refine((k) => !PRIVATE.test(k.replaceAll('_', ' '))), answer).refine((o) => Object.keys(o).length <= 40).optional(),
}).superRefine((d, c) => {
  const bad = (path: string, message: string) => c.addIssue({ code: 'custom', path: [path], message })
  if (!d.email && !usable(phoneDigits(d.phone || ''))) bad('phone', 'Send a phone number or an email')
  if (d.budget !== undefined && !d.currency) bad('currency', 'Send the currency with the budget')
  const age = Date.now() - +new Date(d.occurred_at)
  if (age < -5 * 6e4 || age > 90 * 864e5) bad('occurred_at', 'Must be within the last 90 days')
})
export type Signed = z.infer<typeof signed>
const usable = (digits: string) => digits.length >= 8 && digits.length <= 15

/** Names the field and nothing the guest typed. */
export const whatIsWrong = (e: z.ZodError) => { const i = e.issues[0]; return i.code === 'unrecognized_keys' ? `Unknown field: ${i.keys[0].slice(0, 40)}` : `Check the field: ${i.path.join('.').slice(0, 80) || 'body'}` }

const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v)
export const payloadHash = (d: Signed) => sha(JSON.stringify(sorted(d)))

const same = (a: string, b: string) => { const n = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim(); return !!n(a) && n(a) !== 'website visitor' && n(a) === n(b) }
/** The open lead this enquiry belongs to, or why a person has to decide. */
async function match(q: Q, brand: string, f: Row, norm: string): Promise<{ lead?: Row; addPhone?: boolean; review?: string }> {
  const hit = await openByPhone(q, brand, norm); if (hit || !f.email) return { lead: hit }
  const rows = (await q.query(`SELECT * FROM leads WHERE ${OPEN} AND lower(trim(email)) = $2 ORDER BY created_at DESC LIMIT 2`, [brand, f.email.toLowerCase()])).rows
  if (!rows.length) return {}
  if (rows.length > 1) return { review: 'several open leads on this website use the same email.' }
  if (!norm) return { lead: rows[0] }
  if (rows[0].phone_norm) return { review: 'another open lead on this website has the same email and a different phone number.' }
  return same(rows[0].name, f.name) ? { lead: rows[0], addPhone: true } : { review: 'another open lead on this website has the same email under a different name.' }
}

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const label = (k: string) => k[0].toUpperCase() + k.slice(1).replaceAll('_', ' ')
const say = (v: unknown) => (Array.isArray(v) ? v.join(', ') : v === true ? 'yes' : v === false ? 'no' : String(v))
const LATE = 10 * 6e4

/** Saves one signed enquiry. `fields` is what normaliseLead made of it. Call inside a transaction that already holds the website's lock. */
export async function saveSigned(q: Q, brand: Row, d: Signed, fields: Row): Promise<{ repeat: boolean; replayed: boolean } | 'conflict'> {
  const hash = payloadHash(d), had = (await q.query('SELECT payload_hash, repeat FROM capture_receipts WHERE brand_id = $1 AND submission_key = $2', [brand.id, d.submission_key])).rows[0]
  if (had) return had.payload_hash === hash ? { repeat: had.repeat, replayed: true } : 'conflict'

  const digits = phoneDigits(d.phone || ''), norm = usable(digits) ? digits : '', m = await match(q, brand.id, fields, norm), late = Date.now() - +new Date(d.occurred_at) > LATE
  const extra = [...Object.entries(d.qualification || {}).map(([k, v]) => `${label(k)}: ${say(v)}`), late && `Sent on ${when(d.occurred_at)}. It reached the CRM late.`, m.review && `Check for a duplicate: ${m.review}`]
  let lead = m.lead
  if (lead) {
    const old = lead, newPhone = d.phone && norm !== old.phone_norm && `${m.addPhone ? 'Phone added' : 'Phone given'}: ${d.phone}`, name = d.name && !same(d.name, old.name) && `Name given: ${d.name}`, email = d.email && d.email.toLowerCase() !== old.email.trim().toLowerCase() && `Email given: ${d.email}`
    if (m.addPhone) await q.query('UPDATE leads SET phone = $1, phone_norm = $2 WHERE id = $3', [d.phone, norm, old.id])
    await askedAgain(q, old, ['Enquired again', name, email, newPhone, d.destination && `Destination: ${d.destination}`, d.message, d.utm_campaign && `Campaign: ${d.utm_campaign}`, d.page_url && `Page: ${d.page_url}`, ...extra].filter(Boolean).join('\n'))
  } else {
    const at = new Date(Math.min(+new Date(d.occurred_at), Date.now()))
    lead = await newLead(q, brand, { ...fields, phone_norm: norm, created_at: at }, [`Enquiry from ${brand.name}${d.utm_campaign ? `, campaign ${d.utm_campaign}` : ''}`, ...extra, d.adults === undefined && 'The number of adults was not given, so the 2 shown is only a starting value.'].filter(Boolean).join('\n'), true)
  }
  const { utm_source, utm_medium, gclid, fbclid, page_url, first_touch, last_touch, qualification } = d
  await insert(q, 'capture_receipts', { brand_id: brand.id, submission_key: d.submission_key, payload_hash: hash, lead_id: lead!.id, repeat: !!m.lead, review: m.review || '', form_kind: d.form_kind, form_source: d.form_source, utm_campaign: d.utm_campaign || '', details: JSON.stringify({ utm_source, utm_medium, gclid, fbclid, page_url, first_touch, last_touch, qualification }), occurred_at: d.occurred_at })
  return { repeat: !!m.lead, replayed: false }
}
