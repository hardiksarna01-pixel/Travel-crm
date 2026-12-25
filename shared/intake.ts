import { readDate, readMoney } from './dates'
import { currencyForPhone, currencyIn } from './currency'
import { KIND_KEYS, KINDS, serviceFrom } from './kinds'
import type { Kind } from './types'

/** Reads what a website form or webhook sent. A value is saved in its own field only when it is certain. Anything else stays in the message in the guest's own words. */

type Row = Record<string, any>
export interface Warning { field: string; message: string }
export interface IntakeLead {
  name: string; phone: string; email: string; city: string; destination: string; service: Kind; travel_date: string | null; nights: number | null; adults: number; children: number
  budget: number | null; currency: string; message: string; source: string; utm_source: string; utm_medium: string; utm_campaign: string; page_url: string
}
export interface Intake {
  lead: IntakeLead
  /** The whole message. `lead.message` is cut to what the lead can hold. */ text: string
  /** Every detail that was sent, one per line, for the lead's history. */ details: string
  /** Exactly what was sent, without form plumbing, files or anything that looks like a card, password or ID number. */ given: Row
  warnings: Warning[]; problems: Record<string, string>
  consent: boolean | null; consent_text: string; submission_id: string
  /** The phone number as it was written, even when it is not a real one. */ phone_said: string
}

export const MESSAGE_MAX = 4000
const flatKey = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, '')
/** Never stored, wherever they come from. */
const SECRET = /passw(or)?d|passcode|passport|(card|account|acc)(no|num|number)$|creditcard|debitcard|cvv|cvc|^otp$|otpcode|aadhaa?r|^pan(no|num|number|card)?$/
/** Form plumbing: means nothing to the person who calls the guest. */
const PLUMBING = /^(googlekey|apiversion|redirect|next|submit|submitbutton|action|formaction|nonce|wpnonce|wphttpreferer|wpcf7.*|grecaptcharesponse|hcaptcharesponse|cfturnstileresponse|csrf.*|xsrf.*|authenticitytoken|utf8|websiteurl|gotcha)$/
/** Kept with the enquiry, but not repeated in the message. */
const QUIET = /^(gclid|fbclid|gbraid|wbraid|msclkid|utmterm|utmcontent|utmid|submissionid|idempotencykey|leadid|leadgenid|pageurl|consenttext)$/
/** Groups that other systems wrap fields in. Any other group is kept as text, so a package's name is never taken for the guest's. */
const WRAPS = new Set(['lead', 'contact', 'customer', 'guest', 'trip', 'travel', 'enquiry', 'inquiry', 'data', 'fields', 'formdata', 'utm', 'tracking', 'attribution'])

const label = (k: string) => { const s = k.replace(/\[\]$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[^a-zA-Z0-9]+/g, ' ').trim().toLowerCase(); return s ? s[0].toUpperCase() + s.slice(1) : 'Detail' }
/** Postgres cannot store a zero byte or half an emoji. */
const tidy = (s: string) => s.replace(/\0/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '\ufffd').trim()
const isGroup = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v)

/** Removes what must not be kept. Files are left out too: a form post would otherwise carry them whole. */
function clean(v: unknown, warn: (k: string, m: string) => void, key = '', depth = 0): unknown {
  if (typeof v === 'string') return tidy(v)
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined
  if (typeof v === 'boolean') return v
  if (!v || typeof v !== 'object' || depth > 8) return undefined
  if (typeof (v as Blob).arrayBuffer === 'function') { if ((v as Blob).size) warn(key, 'Files are not accepted, so this was left out.'); return undefined }
  if (Array.isArray(v)) return v.map((x) => clean(x, warn, key, depth + 1)).filter((x) => x !== undefined && x !== '')
  return Object.fromEntries(Object.entries(v).flatMap(([k, x]) => {
    const f = flatKey(k); if (PLUMBING.test(f)) return []
    if (SECRET.test(f)) { if (x) warn(k, 'Left out because it looks like a password, card or ID number.'); return [] }
    const y = clean(x, warn, k, depth + 1); return y === undefined ? [] : [[tidy(k), y]]
  }))
}
/** Nested details, such as a day-by-day plan, as lines a person can read. */
function say(v: unknown, deep = false): string {
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (Array.isArray(v)) return v.some((x) => typeof x === 'object') ? v.map((x) => `\n- ${say(x, true)}`).join('') : v.map((x) => say(x)).join(', ')
  if (isGroup(v)) return Object.entries(v).map(([k, x]) => [k, say(x, true)] as const).filter(([, x]) => x).map(([k, x]) => (deep ? `${label(k)}: ${x}` : `\n- ${label(k)}: ${x}`)).join(deep ? ', ' : '')
  return v === null || v === undefined ? '' : String(v)
}

/** The number in "4" or "4 adults", or null for "2-4", "10+" and anything else that leaves room for doubt. */
export function readCount(v: string, max: number): number | null {
  const m = /^(\d{1,4})\s*(?:adults?|pax|persons?|people|travell?ers?|passengers?|guests?|child(?:ren)?|kids?)?\.?$/i.exec(v.trim()); return m && +m[1] <= max ? +m[1] : null
}
/** "5", "5 nights", "5N/6D" and "6 Days / 5 Nights" are all 5. "6 days" is 5 too. A range, or nights in several cities, is null. */
export function readNights(v: string): number | null {
  const s = v.trim(), ok = (n: number) => (n >= 0 && n <= 90 ? n : null); if (/^\d{1,3}$/.test(s)) return ok(+s)
  if (/(^|\d)\s*(-|–|\bto\b|\bor\b)\s*\d|\d[.,]\d/i.test(s)) return null
  const all = (r: RegExp) => [...s.matchAll(r)].map((m) => +m[1]), n = all(/(\d{1,3})\s*(?:nights?|nts?|n)(?![a-z])/gi), d = all(/(\d{1,3})\s*(?:days?|d)(?![a-z])/gi)
  if (n.length > 1 || d.length > 1) return null
  return n.length ? ok(n[0]) : d.length && d[0] > 0 ? ok(d[0] - 1) : null
}
/** Rupees (or the currency named) from "1.5 lakh", "₹85,000/-" or "50k". A range gives its first figure. Null when it is not clearly one amount. */
export function readBudget(v: string): number | null {
  const m = /^([^\d-]{0,24})(\d[\d,]*(?:\.\d+)?\s*(?:crores?|cr\b|lakhs?|lacs?|l\b|k\b|thousand)?)(.*)$/is.exec(v.trim()); if (!m) return null
  if (/\b(per|pp|each|p\.p)\b|\/ ?(person|head|night|day|pax)/i.test(v)) return null // the budget is for the whole trip
  const rest = m[3].trim(), unit = /[a-z]/i.test(m[2])
  if (!/\d/.test(rest)) return /^\.|million|\bmn\b|hundred/i.test(rest) ? null : readMoney(m[2])
  const r = /^(?:-|–|to\b)[^\d]{0,6}\d[\d,]*(?:\.\d+)?\s*(crores?|cr\b|lakhs?|lacs?|l\b|k\b|thousand)?[^\d]*$/i.exec(rest)
  return r && (unit || !r[1]) ? readMoney(m[2]) : null // "1-2 lakh" does not mean one rupee
}
/** A real calendar day. A moment with a time zone, as JavaScript date pickers send, is the day it was in India. */
export function readTravelDate(v: string): string | null {
  const s = v.trim(); if (/\bor\b/i.test(s)) return null
  if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/i.test(s)) { const x = readDate(s) ? +new Date(s) : NaN; return isNaN(x) ? null : new Date(x + 5.5 * 3600e3).toISOString().slice(0, 10) }
  return /^\d+(\.\d+)?$/.test(s) ? null : readDate(s)
}
/** The phone number as it should be saved, or '' when it cannot be a real one. Numbers from abroad need their country code. */
export function readPhone(v: string): string {
  const s = v.replace(/\(?\b(whats ?app|mobile|mob|phone|ph|cell|home|office|no)\b[.:]*\)?/gi, '').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').trim().replace(/^[a-z]{1,2}:\s*(?=[+\d])/i, '').replace(/[‐‑–—]/g, '-').slice(0, 40)
  if (!/^[+(]*\s*\d[\d\s().-]*$/.test(s)) return ''
  const abroad = /^\(?\s*(\+|00)/.test(s), d = s.replace(/\D/g, '').replace(/^00/, ''), nat = d.replace(/^91(?=\d{10}$)/, '').replace(/^0/, '')
  if (/^910[1-9]\d{9}$/.test(d)) return readPhone(`+91${d.slice(3)}`) // a zero typed after +91
  if (/^(\d)\1+$/.test(nat) || d.length > 15) return ''
  if (abroad) return (d.startsWith('91') ? /^91[1-9]\d{9}$/.test(d) : d.length >= 8 && !d.startsWith('0')) ? s.slice(0, 30) : ''
  return /^0?[1-9]\d{9}$/.test(d) || (d.length >= 11 && !d.startsWith('0') && (!d.startsWith('91') || d.length === 12)) ? s.slice(0, 30) : ''
}
export const readEmail = (v: string) => v.split(/[,;\s]+/).find((x) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(x) && x.length <= 160) || ''
/** Only a plain yes or no counts. Tick boxes send "on" or "1". */
export function readConsent(v: unknown): boolean | null {
  const s = String((Array.isArray(v) ? v[v.length - 1] : v) ?? '').trim().toLowerCase() // a hidden "0" often comes before the tick box
  return /^(yes|y|true|1|on|agreed?|i agree|accepted|granted)$/.test(s) ? true : /^(no|n|false|0|off|declined?|refused|denied)$/.test(s) ? false : null
}

/** Accepts our form, Google Ads lead forms, and the field names that Zapier, Pabbly, WordPress and Meta exports commonly send. */
export function readIntake(input: Row, idHeader = ''): Intake {
  const warnings: Warning[] = [], warn = (field: string, message: string) => { warnings.push({ field, message }) }, problems: Record<string, string> = {}
  const given = clean(input, warn) as Row, google = Array.isArray(given.user_column_data), meta = Array.isArray(given.field_data)

  // One flat list of fields. The outermost value wins, and one that loses its place is still kept as text.
  const got = new Map<string, { key: string; v: unknown; s: string }>(), spare: [string, unknown][] = []
  const put = (k: string, v: unknown) => { const f = flatKey(k), s = typeof v === 'object' && !(Array.isArray(v) && v.every((x) => typeof x !== 'object')) ? '' : say(v).trim(); if (v === '' || v === null || (Array.isArray(v) && !v.length)) return; if (SECRET.test(f) || PLUMBING.test(f)) return; if (!f || got.has(f)) { if (got.get(f)?.s !== s || !s) spare.push([k, v]) } else got.set(f, { key: k, v, s }) }
  const walk = (o: Row, depth = 0) => {
    const inner: Row[] = []
    for (const [k, v] of Object.entries(o)) if (!depth && ((google && k === 'user_column_data') || (meta && k === 'field_data'))) continue; else if (isGroup(v) && WRAPS.has(flatKey(k)) && depth < 3) inner.push(v); else put(k, v)
    for (const v of inner) walk(v, depth + 1)
  }
  if (google) for (const x of given.user_column_data) if (isGroup(x)) put(String(x.column_id || x.column_name || ''), x.string_value ?? '')
  if (meta) for (const x of given.field_data) if (isGroup(x)) put(String(x.name ?? ''), Array.isArray(x.values) && x.values.length === 1 ? x.values[0] : x.values ?? '')
  if (isGroup(given.lead)) walk(given.lead, 1) // a wrapped lead has always won over the fields around it
  walk(given)

  const used = new Set<string>(), find = (...keys: string[]) => keys.find((k) => got.get(k)?.s), raw = (...keys: string[]) => { const k = find(...keys); return k ? got.get(k)!.s : '' }
  /** Takes a field. When it is too long for its column, the full text also stays in the message. */
  const g = (max: number, ...keys: string[]) => { const k = find(...keys); if (!k) return ''; const { s, key } = got.get(k)!; if (s.length <= max) used.add(k); else warn(key, 'Too long for its field, so the full text is in the message.'); return s.slice(0, max) }
  const kept: string[] = [], keep = (l: string, v: string) => { if (v) kept.push(`${l}: ${v}`) }
  /** Takes a field that has to be read. `plain` says when the saved value already tells the whole story. */
  const exact = <T,>(l: string, keys: string[], read: (s: string) => T | null, plain: RegExp, why: string): { v: T | null; said: string } => {
    const k = find(...keys); if (!k) return { v: null, said: '' }
    const { s, key } = got.get(k)!, v = read(s); used.add(k); if (v === null) warn(key, why); if (v === null || !plain.test(s)) keep(l, s); return { v, said: s }
  }

  const name = g(120, 'name', 'fullname', 'yourname', 'customername', 'guestname') || [g(60, 'firstname'), g(60, 'lastname')].filter(Boolean).join(' ')
  const phoneKeys = ['phone', 'phonenumber', 'mobile', 'mobilenumber', 'contact', 'contactnumber', 'whatsapp', 'whatsappnumber', 'tel', 'yourphone', 'userphone'], emailKeys = ['email', 'emailaddress', 'youremail', 'useremail']
  const phoneKey = find(...phoneKeys), phoneSaid = phoneKey ? got.get(phoneKey)!.s : '', parts = phoneSaid.split(/[,;/|\n&]|\bor\b/i).map((x) => x.trim()).filter(Boolean)
  const phone = readPhone(phoneSaid) || parts.map(readPhone).find(Boolean) || '', emailKey = find(...emailKeys), emailSaid = emailKey ? got.get(emailKey)!.s : '', email = readEmail(emailSaid)
  if (phoneKey) { used.add(phoneKey); if (phone && /[a-z,;/|&\n]/i.test(phoneSaid)) keep('Phone as written', phoneSaid) }
  if (emailKey) { used.add(emailKey); if (email && email !== emailSaid) keep('Email as written', emailSaid) }
  if (phoneSaid && !phone) problems.phone = 'Enter a 10-digit phone number, or start with + and the country code.'
  if (emailSaid && !email) problems.email = 'Check the email address.'
  if (phone || email) { // One good way to reach the guest is enough. The other is kept as text.
    if (problems.phone) { warn(got.get(phoneKey!)!.key, 'Not a full phone number, so it was kept as text.'); keep('Phone as written', phoneSaid) }
    if (problems.email) { warn(got.get(emailKey!)!.key, 'Not an email address, so it was kept as text.'); keep('Email as written', emailSaid) }
    delete problems.phone; delete problems.email
  }

  const day = exact('Travel date', ['traveldate', 'date', 'departuredate', 'checkin', 'startdate', 'dateoftravel', 'arrivaldate', 'tripdate'], readTravelDate, /^(\d{4}-\d{1,2}-\d{1,2}(T[\d:.]*(Z|[+-][\d:]+)?)?|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})$/i, 'Not one exact date, so it was kept as text.')
  const inNights = !!raw('nights', 'noofnights', 'numberofnights'), nights = exact(inNights ? 'Nights' : 'Duration', ['nights', 'noofnights', 'numberofnights', 'duration', 'tripduration'], readNights, inNights ? /^\d+(\s*nights?)?$/i : /^\d+\s*nights?$/i, 'Not one clear number of nights, so it was kept as text.')
  const both = /^(\d{1,3})\s*adults?\W{1,3}(?:and\s+)?(\d{1,3})\s*(?:child(?:ren)?|kids?)$/i, some = (s: string) => both.test(s) ? +both.exec(s)![1] : readCount(s, 500) || null
  const adults = exact('Adults', ['adults', 'noofadults', 'numberofadults', 'pax', 'persons', 'travellers', 'travelers', 'noofpersons', 'noofpeople', 'nooftravellers', 'passengers', 'guests'], some, /^\d+(\s*[a-z]+)?$|adults?\W+(and\s+)?\d+/i, 'Not one clear number, so it was kept as text.')
  const kids = exact('Children', ['children', 'noofchildren', 'numberofchildren', 'kids', 'noofkids', 'child', 'childs'], (s) => readCount(s, 200), /^\d+(\s*[a-z]+)?$/i, 'Not one clear number, so it was kept as text.')
  const children = kids.v ?? (both.test(adults.said) ? +both.exec(adults.said)![2] : null)
  const budget = exact('Budget', ['budget'], readBudget, /^(₹|rs\.?|inr)?\s*[\d,]+(\.\d+)?\s*(\/-)?$/i, 'Not one clear amount, so it was kept as text.')
  const money = g(20, 'currency', 'budgetcurrency'); if (money && !currencyIn(money)) keep('Currency', money)

  const destination = g(120, 'destination', 'package', 'tour', 'place', 'packagename', 'yourdestination'), pack = ['package', 'packagename', 'tour', 'itinerary', 'itineraryname', 'itinerarytitle'].some((k) => got.has(k))
  const needKey = find('service', 'services', 'need', 'needs', 'interestedin', 'lookingfor', 'enquiryfor', 'enquirytype'), need = needKey ? got.get(needKey)!.s : ''
  const message = raw('message', 'comments', 'requirement', 'requirements', 'yourmessage', 'notes', 'enquiry'), msgKey = find('message', 'comments', 'requirement', 'requirements', 'yourmessage', 'notes', 'enquiry'); if (msgKey) used.add(msgKey)
  // Words such as "good hotel" in a message do not turn a package enquiry into a hotel-only one.
  const service = need ? serviceFrom(need.slice(0, 80)) : pack || nights.v ? 'package' : serviceFrom(raw('message', 'comments', 'requirement', 'requirements').slice(0, 1500))
  if (needKey && [...KIND_KEYS, ...KIND_KEYS.map((k) => KINDS[k].name.toLowerCase()), ...KIND_KEYS.map((k) => KINDS[k].one.toLowerCase())].includes(need.toLowerCase())) used.add(needKey)

  const utm_source = g(120, 'utmsource'), utm_medium = g(120, 'utmmedium'), known = ['Google Ads', 'Meta Ads', 'WhatsApp', 'Website', 'Email', 'Referral']
  const said = raw('source', 'platform', 'leadsource').slice(0, 40), paid = /cpc|paid|ads?|ppc/i.test(utm_medium), social = /facebook|instagram|meta|^(fb|ig)$/i, named = known.find((k) => k.toLowerCase() === said.toLowerCase())
  const source = google ? 'Google Ads' : named || (social.test(said || (paid || !utm_medium ? utm_source : '')) ? 'Meta Ads' : /google/i.test(utm_source) && paid ? 'Google Ads' : got.has('gclid') ? 'Google Ads' : got.has('fbclid') ? 'Meta Ads' : 'Website')
  if (named || social.test(said)) used.add(find('source', 'platform', 'leadsource')!)
  const campaign = g(160, 'utmcampaign', 'campaign', 'campaignname'), city = g(80, 'city', 'departurecity', 'from'), page_url = g(500, 'pageurl', 'page', 'url')
  if (google && !campaign) used.add('campaignid')

  // A box called only "consent" may be about cookies or terms, so it is kept as text and not taken as leave to call.
  const consentKey = ['contactconsent', 'consenttocontact'].find((k) => got.has(k)), consent = consentKey ? readConsent(got.get(consentKey)!.v) : null
  if (consentKey) { if (consent === null) warn(got.get(consentKey)!.key, 'Send yes or no. Consent was not recorded.'); else used.add(consentKey) }
  const idKey = find('submissionid', 'idempotencykey', ...(google ? ['leadid'] : []), ...(meta ? ['leadgenid', 'id'] : [])), submission_id = (idHeader.trim() || (idKey ? got.get(idKey)!.s : ''))
  if (idKey) used.add(idKey)
  if (submission_id.length > 200) problems.submission_id = 'Use at most 200 characters.'

  for (const [k, x] of got) if (!used.has(k) && !QUIET.test(k)) keep(label(x.key), x.s || say(x.v))
  for (const [k, v] of spare) if (!QUIET.test(flatKey(k))) keep(label(k), say(v))
  const text = [message, ...kept].filter(Boolean).join('\n'), more = '\nMore in the activity below.'
  const currency = currencyIn(money) || currencyIn(budget.said.slice(0, 40)) || (budget.said ? 'INR' : currencyForPhone(phone || phoneSaid))
  const lead: IntakeLead = {
    name: name || 'Website visitor', phone, email, city, destination, service, travel_date: day.v, nights: nights.v, adults: adults.v ?? 2, children: children ?? 0, budget: budget.v, currency,
    message: text.length > MESSAGE_MAX ? text.slice(0, MESSAGE_MAX - more.length) + more : text, source, utm_source, utm_medium, utm_campaign: campaign || (google ? String(given.campaign_id ?? '') : ''), page_url,
  }
  const guests = [adults.v !== null && `${adults.v} adults`, children !== null && `${children} children`].filter(Boolean).join(', ')
  const details = ([['Destination', destination], ['Name', name], ['Phone', phone], ['Email', email], ['City', city], ['Needs', need && KINDS[service].one], ['Travel date', day.v], ['Nights', nights.v], ['Guests', guests], ['Budget', budget.v === null ? '' : `${currency} ${budget.v}`],
    ['Contact consent', consent === null ? '' : consent ? 'Yes' : 'No'], ['Source', source], ['Campaign', [lead.utm_campaign, utm_source, utm_medium].filter(Boolean).join(', ')], ['Page', page_url]] as [string, unknown][]).filter(([, v]) => v !== '' && v !== null && v !== undefined).map(([k, v]) => `${k}: ${v}`).concat(text || []).join('\n')
  return { lead, text, details, given, warnings, problems, consent, consent_text: consent === null ? '' : raw('consenttext').slice(0, 1000), submission_id, phone_said: phoneSaid.slice(0, 30) }
}

/** The same, for callers that only need the lead. An unusable phone number is returned as it was written. */
export function normaliseLead(raw: Row): IntakeLead { const r = readIntake(raw); return { ...r.lead, phone: r.lead.phone || r.phone_said } }
