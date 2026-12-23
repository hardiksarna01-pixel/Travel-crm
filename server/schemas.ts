import { z } from 'zod'
import { gstinProblem, placeName, stateName } from '../shared/invoice'
import { CURRENCIES, isForeign } from '../shared/currency'
import { payName, payProblem } from '../shared/pay'
import { KIND_KEYS, PART_KEYS } from '../shared/kinds'
import { ALL_PERMISSIONS, PRIORITIES, STAGES, type Kind, type Part } from '../shared/types'

const s = (max: number) => z.string().trim().max(max)
const txt = (max: number) => s(max).default('')
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().or(z.literal('').transform(() => null))
const int = (min: number, max: number) => z.coerce.number().int().min(min).max(max)
const amt = z.coerce.number().min(0).max(1e10)
const currency = z.enum(CURRENCIES as [string, ...string[]])
const rate = z.coerce.number().min(0).max(10000)
const NO_RATE = 'Add the exchange rate for this currency.'

export const leadFields = z.object({
  brand_id: s(40).min(1), name: s(120).min(1, 'Enter the guest’s name'), phone: s(30), email: s(160), city: s(80), destination: s(120),
  travel_date: date, service: z.enum(KIND_KEYS as [Kind, ...Kind[]]), nights: int(0, 90).nullable(), adults: int(0, 500), children: int(0, 200), budget: amt.nullable(), currency,
  status: z.enum(STAGES), priority: z.enum(PRIORITIES), source: s(40), message: s(4000), owner_id: s(40).nullable(),
  lost_reason: s(80), value: amt, utm_source: s(120), utm_medium: s(120), utm_campaign: s(160), page_url: s(500),
}).partial()
export const leadNew = leadFields.required({ brand_id: true, name: true })

const id = s(40)
const strs = (n: number, len = 400) => z.array(s(len)).max(n).default([])
const row = { id, label: txt(160), amount: amt.default(0) }
export const fileSchema = z.object({ id, name: txt(160), kind: z.enum(['pdf', 'image']), pages: int(1, 60) })
export const docSchema = z.object({
  kind: z.enum(KIND_KEYS as [Kind, ...Kind[]]).default('package'), tour: z.enum(['private', 'group']).default('private'),
  group: z.object({
    code: txt(40), min: int(0, 500).default(0), leader: txt(120), pickup: txt(300), rates: z.array(z.object(row)).max(12).default([]),
    departures: z.array(z.object({ id, date: txt(10), seats: int(0, 1000).default(0), price: amt.default(0), booked: int(0, 100000).optional() })).max(60).default([]),
  }).optional(),
  title: txt(160), subtitle: txt(240), customer: txt(120), destination: txt(120),
  scene: z.enum(['dubai', 'jungle', 'kerala', 'rajasthan', 'himalaya', 'beach', 'kashmir', 'temple', 'city', 'alps', 'taj', 'voyage']).default('voyage'),
  cover_media_id: id.nullable().default(null), start_date: txt(10), valid_till: txt(10),
  nights: int(0, 90).default(1), adults: int(0, 500).default(2), children: int(0, 200).default(0), international: z.boolean().default(false),
  intro: txt(3000), highlights: strs(20),
  days: z.array(z.object({
    id, title: txt(160), city: txt(80), text: txt(3000), activities: strs(20),
    meals: z.object({ b: z.boolean(), l: z.boolean(), d: z.boolean() }).default({ b: false, l: false, d: false }), stay: txt(160), transfer: txt(300), media_id: id.nullable().default(null), pics: z.record(z.string().max(400), id).optional(),
  })).max(60).default([]),
  options: z.array(z.object({
    id, name: txt(60), adult: amt.default(0), child: amt.default(0), total: amt.default(0), lines: z.array(z.object(row)).max(30).optional(),
    hotels: z.array(z.object({ id, city: txt(80), name: txt(160), stars: int(0, 7).default(0), nights: int(0, 90).default(1), room: txt(120), meal: txt(120) })).max(30).default([]),
  })).min(1).max(5),
  flights: z.array(z.object({ id, from: txt(60), to: txt(60), airline: txt(60), number: txt(20), date: txt(10), depart: txt(10), arrive: txt(10), by: z.enum(['flight', 'train', 'bus']).optional(), cabin: s(40).optional(), bag: s(80).optional(), stops: s(60).optional() })).max(20).default([]),
  cabs: z.array(z.object({ id, date: txt(10), time: txt(10), type: txt(60), vehicle: txt(80), from: txt(120), to: txt(120), days: int(1, 90).default(1), note: txt(300) })).max(40).default([]),
  sights: z.array(z.object({ id, date: txt(10), time: txt(10), title: txt(400), place: txt(120), hours: txt(60), text: txt(1200), pic: id.optional() })).max(60).default([]),
  visas: z.array(z.object({ id, country: txt(80), type: txt(80), entry: txt(60), stay: txt(60), processing: txt(80), docs: strs(30, 300), note: txt(600) })).max(10).default([]),
  files: z.array(fileSchema).max(20).default([]), order: z.array(z.enum(PART_KEYS as [Part, ...Part[]])).max(6).default([]),
  inclusions: strs(40), exclusions: strs(40), notes: strs(40), payment_terms: txt(3000), cancellation: txt(3000),
  pictures: z.enum(['photo', 'art']).default('photo'), credits: z.record(id, s(300)).optional(),
  currency: currency.default('INR'), rate: rate.default(1),
  price_mode: z.enum(['per_person', 'total', 'items']).default('per_person'), discount: amt.default(0), gst_mode: z.enum(['extra', 'included', 'none']).default('extra'),
  gst_pct: z.coerce.number().min(0).max(50).default(5), tcs_pct: z.coerce.number().min(0).max(50).default(0),
  show: z.object({ price: z.boolean(), breakup: z.boolean(), hotels: z.boolean(), flights: z.boolean(), terms: z.boolean(), bank: z.boolean(), dayArt: z.boolean() }),
}).refine((d) => !isForeign(d.currency) || d.rate > 0, NO_RATE)
export const costingSchema = z.object({ items: z.array(z.object({ id, label: txt(120), amount: amt.default(0) })).max(60), markup_pct: z.coerce.number().min(-100).max(500) })
export const theme = z.enum(['essential', 'postcard', 'signature', 'maharaja', 'wilderness'])

const gstin = s(20).transform((x) => x.toUpperCase().replace(/\s/g, '')).superRefine((x, c) => { const p = x && gstinProblem(x); if (p) c.addIssue({ code: 'custom', message: p }) })
const weburl = s(400).refine((x) => !x || /^https:\/\/[^\s]+\.[^\s]+$/.test(x), 'Paste a full link that starts with https://')
const stateCode = s(2).refine((x) => !x || !!stateName(x), 'Choose a state from the list.')
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #7A1F4F')
export const brandSchema = z.object({
  name: s(80).min(1), domain: s(160), tagline: s(160), color: hex, accent: hex, logo_id: id.nullable(), scene: docSchema.shape.scene.unwrap(), theme,
  phone: s(40), whatsapp: s(40), email: s(160), address: s(400), gstin, legal_name: s(120), review_url: weburl, pay_ids: z.array(id).max(60), quote_prefix: s(8),
  payment_terms: s(3000), cancellation: s(3000), terms: s(3000), assign_mode: z.enum(['round_robin', 'manual']), assign_user_ids: z.array(id).max(200), active: z.boolean(),
}).partial()

export const userSchema = z.object({
  name: s(80).min(1), email: z.string().trim().toLowerCase().email('Enter a valid email'), phone: s(30), role: s(40), all_brands: z.boolean(), brand_ids: z.array(id).max(500),
  active: z.boolean(), monthly_target: amt,
}).partial()
export const roleSchema = z.object({ name: s(40).min(1), description: s(200).default(''), permissions: z.array(z.enum(ALL_PERMISSIONS as [string, ...string[]])) })
export const settingsSchema = z.object({
  company_name: s(80).min(1), gst_pct: z.coerce.number().min(0).max(50), tcs_pct: z.coerce.number().min(0).max(50), quote_valid_days: int(1, 180), first_response_mins: int(1, 10000),
  legal_name: s(120), gstin, address: s(400), state: stateCode, sac: s(8), invoice_note: s(600),
}).partial()
const payMethod = z.object({ id, kind: z.enum(['bank', 'upi', 'link', 'other']), label: txt(60), on: z.boolean(), holder: txt(120), bank: txt(80), branch: txt(80), account: txt(40), type: txt(40), ifsc: txt(20), swift: txt(20), upi: txt(80), url: txt(400), note: txt(400), iban: txt(42), abroad: z.boolean().default(false) }).superRefine((m, c) => { const e = payProblem(m); if (e) c.addIssue({ code: 'custom', message: `${payName(m)}: ${e}` }) })
export const paySchema = z.object({ pay: z.array(payMethod).max(40) })
export const taskSchema = z.object({ lead_id: id.nullable(), owner_id: id, title: s(200).min(1), type: s(20), due_at: z.string().datetime({ offset: true }), done: z.boolean() }).partial()
export const bookingSchema = z.object({
  lead_id: id.nullable(), itinerary_id: id.nullable(), brand_id: id, owner_id: id.nullable(), customer: s(120).min(1), phone: s(30), email: s(160), destination: s(120), start_date: date, end_date: date,
  currency, fx: rate.refine((n) => n > 0, NO_RATE), total: amt, cost: amt, status: z.enum(['confirmed', 'travelling', 'completed', 'cancelled']), notes: s(4000),
  travellers: z.array(z.object({ id, name: txt(120), born: txt(10), passport: txt(20), expires: txt(10), note: txt(200), ok: z.boolean().default(false) })).max(100), bills: z.array(z.object({ id, vendor: txt(120), item: txt(160), amount: amt, due: txt(10), paid_on: txt(10), ref: txt(80) })).max(60),
  schedule: z.array(z.object({ id, label: txt(80), amount: amt, due: txt(10) })).max(12),
}).partial()
export const paymentSchema = z.object({ amount: z.coerce.number().positive('Enter an amount').max(1e10), inr: amt.optional(), mode: s(40), account: txt(80), reference: txt(80), paid_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), note: txt(300) })
export const campaignSchema = z.object({ brand_id: id, name: s(120).min(1), utm_campaign: s(160).min(1), platform: s(40), spend: amt, start_date: date, end_date: date, active: z.boolean() }).partial()
export const password = z.string().min(8, 'Use at least 8 characters').max(200)

const place = s(2).refine((x) => !x || !!placeName(x), 'Choose a place from the list.')
const party = z.object({ name: txt(160), address: txt(500), state: place.default(''), gstin: gstin.default(''), phone: txt(40), email: txt(160) })
export const invoiceSchema = z.object({
  kind: z.enum(['proforma', 'tax', 'credit']), brand_id: id, booking_id: id.nullable(), issued_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the invoice date.'),
  doc: z.object({
    seller: party, buyer: party, lines: z.array(z.object({ id, label: txt(200), detail: txt(400), sac: txt(8), qty: z.coerce.number().min(0).max(1e5), rate: z.coerce.number().min(0).max(1e10) })).max(40), currency: currency.default('INR'), rate: rate.default(1), discount: amt,
    gst_mode: z.enum(['included', 'extra', 'none']), gst_pct: z.coerce.number().min(0).max(50), tcs_pct: z.coerce.number().min(0).max(50), trip: txt(300), note: txt(1000), due_on: txt(10), received: amt, show_pay: z.boolean(), against: txt(40), against_date: txt(10),
  }),
})
const words = z.object({ subject: s(200), body: s(8000), button: s(60) })
export const emailsSchema = z.object({ emails: z.array(z.object({ id, name: s(80).min(1, 'Give the template a name.'), use: z.enum(['lead', 'quote', 'booking', 'invoice', 'feedback']), on: z.boolean(), photo: z.boolean(), link: z.enum(['none', 'trip', 'invoice', 'feedback', 'website', 'whatsapp']), en: words, hi: words })).max(60) })
export const formsSchema = z.object({ forms: z.array(z.object({
  id: z.string().regex(/^[a-z0-9]{2,40}$/), name: s(80).min(1, 'Give the form a name.'), title: s(160).min(1, 'Give the form a heading.'), intro: s(600), thanks: s(600), consent: z.boolean(), review: z.boolean(),
  questions: z.array(z.object({ id: z.string().regex(/^[a-z0-9]{2,40}$/), label: s(200).min(1, 'Every question needs text.'), kind: z.enum(['stars', 'scale', 'choice', 'yesno', 'text']), options: z.array(s(100).min(1)).max(12), required: z.boolean() }).refine((x) => x.kind !== 'choice' || x.options.length > 1, 'A pick-one question needs at least two choices.')).min(1, 'Add at least one question.').max(25),
})).max(20) })
export const mailSchema = z.object({
  brand_id: id, lead_id: id.nullable().default(null), booking_id: id.nullable().default(null), itinerary_id: id.nullable().default(null),
  to: z.array(z.string().trim().email('Check the email address.')).min(1, 'Add an email address.').max(5), subject: s(200).min(1, 'Add a subject.'), html: z.string().min(1).max(200000), text: z.string().max(40000), label: txt(80),
  files: z.array(z.object({ name: s(120).min(1), data: z.string().max(6e6).regex(/^[A-Za-z0-9+/=]*$/) })).max(3).default([]),
})

/** Rupees for one unit: what we pay vendors, and what we count when a guest pays us. */
const rates = z.record(z.string().max(3), rate).transform((r) => Object.fromEntries(Object.entries(r).filter(([k, v]) => k !== 'INR' && v > 0 && CURRENCIES.includes(k))))
export const ratesSchema = z.object({ fx: rates, fx_in: rates.optional(), markup: z.coerce.number().min(0).max(300).optional() })
export const textsSchema = z.object({ texts: z.array(z.object({ id, name: s(80).min(1), use: z.enum(['lead', 'quote', 'pay', 'trip', 'after']), on: z.boolean(), en: s(2000).min(1), hi: s(2000) })).max(120) })
export const plansSchema = z.object({ plans: z.array(z.object({ id: z.enum(['lead', 'quote', 'booking']), on: z.boolean(), steps: z.array(z.object({ id, days: int(-365, 730), type: z.enum(['call', 'whatsapp', 'email']), text: txt(60), title: s(120).min(1), from: z.enum(['due', 'start', 'end']).optional() })).max(20) })).max(3) })
