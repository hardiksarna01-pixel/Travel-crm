import { dateOrder, readDate, readMoment, readMoney, type Order } from './dates'
import { currencyIn, currencyForPhone, isForeign } from './currency'
import { fmtDate, money, pax, phoneDigits, plural } from './format'
import { KINDS, serviceFrom } from './kinds'
import { PRIORITIES, STAGE_LABEL, STAGES, STATE_LABEL, type Kind, type LeadState, type Priority, type Stage } from './types'
import type { Cell } from './xlsx'

/** Everything a column in someone else's file can become. `extra` keeps an unknown column as a line in the lead's message, so nothing is lost. */
export const TARGETS = [
  ['name', 'Name'], ['first', 'First name'], ['last', 'Last name'], ['phone', 'Phone'], ['phone2', 'Second phone'], ['email', 'Email'], ['city', 'City'],
  ['destination', 'Destination'], ['service', 'What they need'], ['travel_date', 'Travel date'], ['nights', 'Nights'], ['adults', 'Adults'], ['children', 'Children'], ['budget', 'Budget'], ['currency', 'Currency'],
  ['status', 'Stage'], ['priority', 'Priority'], ['source', 'Source'], ['website', 'Website'], ['owner', 'Assigned to'], ['created_at', 'Date received'], ['value', 'Deal value'], ['lost_reason', 'Lost reason'],
  ['utm_campaign', 'Campaign'], ['utm_source', 'UTM source'], ['utm_medium', 'UTM medium'], ['page_url', 'Page'], ['message', 'Message'], ['extra', 'Keep in the message'], ['', 'Leave out'],
] as const
export type Target = (typeof TARGETS)[number][0]

const HEADS: [Target, RegExp][] = [
  ['', /^(ref|lead no|lead id|id|record id|prospect id|ad id|adset id|ad set id|campaign id|form id|page id|gcl ?id|gclid|fbclid|google click id|status now|balance due( inr)?|is organic|unique query id|query id|modified (time|by|date)|last (modified|activity).*|updated.*|converted.*|tag|zip|zip ?code|postal ?code|pin ?code|photo|labels?|company( name)?|salutation|title|country( name)?|.* label|.* type|lifecycle stage)$/],
  ['utm_campaign', /campaign( name)?$/], ['utm_source', /^utm source$/], ['utm_medium', /^utm medium$/],
  ['extra', /^(ad|ad ?set|form)( name)?$/],
  ['first', /^(first|given)( ?name)?$|^fn$/], ['last', /^(last|family|sur)( ?name)?$|^surname$|^ln$/],
  ['email', /e ?mail/], ['owner', /owner|assigned|agent|salesperson|sales person|executive|handled by|counsell?or/],
  ['phone2', /(alternate|alt|second|other|home|work).*(phone|mobile|number)|^(phone|mobile) ?2|phone 2 value/], ['phone', /phone|mobile|whats ?app|contact (no|num)|^(contact|cell|tel|telephone|sender mobile|number|ph no|mob no)$/],
  ['created_at', /^(created?( (at|on|time|date))?|date received|received( (on|at))?|(lead|enquiry|inquiry|query|submi\w+|creation) (date|time|created?)|time ?stamp|date added|added on|query time|lead submit time|create date|date)$/],
  ['travel_date', /travel|depart(ure)? date|check ?in|start date|journey|tour date|trip date|when/],
  ['destination', /destination|package|place|query product|product|tour( name)?$|location interested|country interested|where/],
  ['service', /service|looking for|what they need|requirement type|enquiry (type|for)|interested in|category/], ['nights', /night|duration/], ['adults', /adult|^pax$|no of (people|persons?|pax|travell?ers)|travell?ers|guests?$|persons?$|people/], ['children', /child|kids?|infant/],
  ['currency', /^currency( code)?$|^budget currency$/], ['value', /deal value|quot(e|ed) (value|amount)|amount|^value$|deal size/], ['budget', /budget|price range/],
  ['lost_reason', /(lost|junk|reject\w*) reason|reason/], ['priority', /priority|rating|temperature|lead quality/], ['status', /stage|status|disposition/],
  ['source', /source|platform|channel|medium/], ['website', /website|brand|business unit|portal/], ['page_url', /url|landing|page|referr?er/],
  ['city', /city|town|^ct$|departing from|^from$|location/], ['message', /message|note|comment|remark|requirement|description|enquiry|inquiry|query|details/],
  ['name', /^(full |customer |guest |client |contact |lead |sender |your |display |traveller )?name$|contact person|file as/],
]
export const norm = (h: string) => h.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export function guessTargets(headers: string[]): Target[] {
  const used = new Set<Target>()
  const t = headers.map((h): Target => {
    const k = HEADS.find(([, r]) => r.test(norm(h)))?.[0] ?? (norm(h) ? 'extra' : '')
    if (k === 'extra' || k === '' || !used.has(k)) { used.add(k); return k }
    if (k === 'phone' && !used.has('phone2')) { used.add('phone2'); return 'phone2' }
    return 'extra'
  })
  return t
}
/** Names the platform a file came from by the columns only that platform writes. */
export function detectPlatform(headers: string[]): string {
  const h = new Set(headers.map(norm)), has = (...k: string[]) => k.every((x) => h.has(x))
  if (has('lead no', 'website', 'status now')) return 'Travel CRM'
  if (h.has('sender name') || h.has('query product name') || h.has('unique query id')) return 'IndiaMART'
  if (has('form id', 'platform') || has('ad id', 'form id') || has('is organic', 'platform')) return 'Meta lead ads'
  if (h.has('gcl id') || h.has('google click id') || h.has('gclid') || h.has('lead submit time')) return 'Google Ads lead forms'
  if (h.has('prospect id') || has('lead stage', 'lead number')) return 'LeadSquared'
  if (h.has('lifecycle stage') || h.has('contact owner') || h.has('hubspot owner')) return 'HubSpot'
  if (h.has('lead owner') && (h.has('record id') || h.has('lead id') || h.has('created time'))) return 'Zoho CRM'
  if (has('company account') || (has('lead id', 'lead status') && h.has('company'))) return 'Salesforce'
  if (h.has('phone 1 value')) return 'Google Contacts'
  return ''
}

export function readStage(v: string): { status?: Stage; priority?: Priority } {
  const s = norm(v); if (!s) return {}
  const exact = STAGES.find((k) => k === s || norm(STAGE_LABEL[k]) === s); if (exact) return { status: exact }
  if (/lost|junk|spam|not interested|dead|unqualified|not qualified|disqualified|drop|reject|cancel|duplicate|not converted|bad timing/.test(s)) return { status: 'lost' }
  if (/not contacted|uncontacted|^open$|fresh|^new|^created$|untouched|unassigned|^raw|intake/.test(s)) return { status: 'new' }
  if (/won|convert|customer|booked|confirmed|closed|paid|success|sale done/.test(s)) return { status: 'won' }
  if (/negotiat|about to|ready to book|payment|final/.test(s)) return { status: 'negotiation' }
  if (/quot|proposal|itinerary|package sent|qualified|opportunity|open deal/.test(s)) return { status: 'quoted' }
  if (/hot/.test(s)) return { status: 'contacted', priority: 'hot' }
  if (/cold/.test(s)) return { status: 'contacted', priority: 'cold' }
  if (/contact|attempt|connect|working|progress|follow|call|interested|warm|no answer|not (reachable|picking|responding)|ringing|assigned|nurtur|future/.test(s)) return { status: 'contacted' }
  return {}
}
export function readSource(v: string): string {
  const s = v.trim(), t = s.toLowerCase(); if (!s) return ''
  if (/^(fb|ig|meta|msg|an)$|facebook|instagram|meta ads/.test(t)) return 'Meta Ads'
  if (/google|adwords/.test(t)) return /organic|search$|contacts/.test(t) ? 'Website' : 'Google Ads'
  if (/whats ?app/.test(t)) return 'WhatsApp'
  if (/^(web|web ?site|website form|landing page|organic( search)?|direct( traffic)?|offline sources)$/.test(t)) return 'Website'
  if (/referr?al|reference|word of mouth/.test(t)) return 'Referral'
  if (/walk ?-?in/.test(t)) return 'Walk-in'
  if (/^(phone|call|phone (call|inquiry|enquiry)|cold call|incoming call|ivr)$/.test(t)) return 'Phone call'
  if (/repeat|existing (customer|guest)/.test(t)) return 'Repeat guest'
  return s.slice(0, 40)
}

export interface ReadLead { name: string; phone: string; email: string; city: string; destination: string; service?: Kind; travel_date: string | null; nights: number | null; adults?: number; children?: number; budget: number | null; /** Set when the file says so, or the phone number is from abroad. */ currency?: string; value?: number; status?: Stage; priority?: Priority; source: string; lost_reason: string; utm_source: string; utm_medium: string; utm_campaign: string; page_url: string; message: string; created_at?: string }
export interface ReadRow { lead: ReadLead; website: string; owner: string; stage: string; notes: string[]; empty: boolean }

/** Turns one row of a file into a lead. Values that do not fit their field go into the message and are listed in `notes`, never dropped. */
export function readRow(cells: unknown[], map: Target[], headers: string[], opt: { travel?: Order; created?: Order; stages?: Record<string, Stage>; /** Rupees for one unit of a currency. */ rate?: (c: string) => number } = {}): ReadRow {
  const raw: Partial<Record<Target, unknown>> = {}, extra: string[] = [], notes: string[] = []
  map.forEach((k, i) => {
    const v = cells[i]; if (v === null || v === undefined || String(v).trim() === '') return
    if (k === 'extra') extra.push(`${headers[i].replace(/_/g, ' ').replace(/\s+/g, ' ').trim()}: ${v instanceof Date ? fmtDate(v.toISOString()) : String(v).trim().replace(/_/g, ' ')}`)
    else if (k) raw[k] = v
  })
  const t = (k: Target, max = 120) => { const v = raw[k]; return v === undefined ? '' : (v instanceof Date ? v.toISOString().slice(0, 10) : String(v)).trim().replace(/^'(?=[=+\-@])/, '').slice(0, max) }
  const phone = (k: Target) => {
    const all = t(k, 200).replace(/^[a-z]{1,2}:(?=\s*[+\d])/i, '')
    if (/\de\+\d/i.test(all)) { notes.push('Excel shortened this phone number, so it was left out'); return ['', '']}
    const parts = all.split(/[,;/|\n]| or | ::: /).map((x) => x.trim()).filter((x) => x.replace(/\D/g, '').length >= 5); return [parts[0]?.slice(0, 30) || '', parts.slice(1).join(', ')]
  }
  const int = (k: Target, max: number) => { const m = /\d+/.exec(t(k)); return m && +m[0] <= max ? +m[0] : null }
  const [p, more] = phone('phone'), [p2] = phone('phone2'), others = [p ? p2 : '', more].filter(Boolean).join(', ')
  const travel = raw.travel_date === undefined ? null : readDate(raw.travel_date, opt.travel), created = raw.created_at === undefined ? null : readMoment(raw.created_at, opt.created)
  const stageText = t('status'), st = opt.stages?.[stageText] ? { status: opt.stages[stageText], priority: undefined } : readStage(stageText)
  const budget = raw.budget === undefined ? null : readMoney(raw.budget), email = t('email', 160).split(/[,;\s]+/).find((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)) || ''
  const said = currencyIn(t('currency', 40)) || currencyIn(t('budget')), cur = said || (raw.budget === undefined ? currencyForPhone(p) : 'INR')
  const pr = norm(t('priority')), priority = PRIORITIES.find((x) => pr.includes(x)) || (/high/.test(pr) ? 'hot' : /low/.test(pr) ? 'cold' : /medium|normal/.test(pr) ? 'warm' : st.priority)
  const digits = phoneDigits(p), called = t('name') || [t('first', 60), t('last', 60)].filter(Boolean).join(' ')
  if (raw.travel_date !== undefined && !travel) notes.push(`Travel date “${t('travel_date', 40)}” is not an exact day, so it is kept in the message`)
  if (raw.created_at !== undefined && !created) notes.push(`Date received “${t('created_at', 40)}” could not be read`)
  if (t('email', 160) && !email) notes.push(`“${t('email', 60)}” is not an email address`)
  if (p && (digits.length < 8 || digits.length > 15)) notes.push(`Check the phone number ${p}`)
  if (!p && !email) notes.push('No phone or email')
  const lead: ReadLead = {
    name: called || (p || email ? 'Name not given' : ''), phone: p, email, city: t('city', 80), destination: t('destination').replace(/_/g, ' '), travel_date: travel, nights: int('nights', 90), budget, source: readSource(t('source')), lost_reason: st.status === 'lost' ? t('lost_reason', 80) : '',
    utm_source: t('utm_source'), utm_medium: t('utm_medium'), utm_campaign: t('utm_campaign', 160), page_url: t('page_url', 500),
    message: [t('message', 3000), others && `Other phone: ${others}`, raw.travel_date !== undefined && !travel && `Travel date: ${t('travel_date', 80).replace(/_/g, ' ')}`, raw.budget !== undefined && budget === null && `Budget: ${t('budget', 80).replace(/_/g, ' ')}`, t('email', 160) && !email && `Email given: ${t('email', 160)}`, ...extra].filter(Boolean).join('\n').slice(0, 4000),
  }
  if (raw.service !== undefined) { const s = t('service'); lead.service = (Object.keys(KINDS) as Kind[]).find((k) => KINDS[k].name.toLowerCase() === s.toLowerCase()) || serviceFrom(s) }
  const a = int('adults', 500), ch = int('children', 200), val = raw.value === undefined ? null : readMoney(raw.value)
  if (a !== null) lead.adults = a; if (ch !== null) lead.children = ch; if (val !== null) lead.value = val
  if (cur !== 'INR' || said) lead.currency = cur
  // Deal values are kept in rupees. One in another currency is converted, or kept in the message when there is no rate.
  const at = map.indexOf('value'), vc = currencyIn(t('value')) || (/inr|rupee/i.test(headers[at] || '') ? 'INR' : said)
  if (val !== null && isForeign(vc)) { const f = opt.rate?.(vc); if (f) lead.value = Math.round(val * f); else { delete lead.value; lead.message = [lead.message, `Deal value: ${money(val, vc)}`].filter(Boolean).join('\n'); notes.push(`No exchange rate for ${vc}, so the deal value is kept in the message`) } }
  if (st.status) lead.status = st.status; if (priority) lead.priority = priority; if (created && +new Date(created) <= Date.now() + 6e4) lead.created_at = created
  return { lead, website: t('website'), owner: t('owner'), stage: stageText, notes, empty: !lead.name && !p && !email }
}
export const orders = (rows: unknown[][], map: Target[]) => ({ travel: dateOrder(rows.map((r) => r[map.indexOf('travel_date')])), created: dateOrder(rows.map((r) => r[map.indexOf('created_at')])) })
/** Finds the heading row, which is not always the first line of an Excel sheet. */
export function headerRow(rows: unknown[][]): number {
  let best = 0, score = -1
  rows.slice(0, 8).forEach((r, i) => { const s = guessTargets(r.map((x) => String(x ?? ''))).filter((k) => k && k !== 'extra').length; if (s > score) { best = i; score = s } })
  return score > 0 ? best : 0
}

/* ---------- Export ---------- */
export interface OutLead {
  ref: number; website: string; name: string; phone: string; phone_norm: string; email: string; city: string; destination: string; service: Kind; travel_date: string | null; nights: number | null; adults: number; children: number
  budget: number | null; currency: string; status: Stage; state: LeadState; due: number; priority: Priority; source: string; utm_source: string; utm_medium: string; utm_campaign: string; page_url: string; owner: string; owner_email: string; value: number; lost_reason: string; message: string; created_at: string
}
const plus = (l: OutLead) => l.phone_norm.length >= 8 ? `+${l.phone_norm}` : ''
const names = (n: string): [string, string] => { const p = n.trim().replace(/^(mr|mrs|ms|dr)\.?\s+/i, '').split(/\s+/); return p.length > 1 ? [p.slice(0, -1).join(' '), p[p.length - 1]] : [p[0] || '', ''] }
const COUNTRY: [string, string][] = [['971', 'AE'], ['966', 'SA'], ['974', 'QA'], ['968', 'OM'], ['965', 'KW'], ['973', 'BH'], ['977', 'NP'], ['880', 'BD'], ['91', 'IN'], ['44', 'GB'], ['61', 'AU'], ['65', 'SG'], ['60', 'MY'], ['64', 'NZ'], ['49', 'DE'], ['33', 'FR'], ['94', 'LK']]
const country = (l: OutLead) => COUNTRY.find(([c]) => l.phone_norm.startsWith(c))?.[1] || ''
const istTime = (s: string) => new Date(+new Date(s) + 5.5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')
const trip = (l: OutLead) => [[KINDS[l.service].name, l.destination].filter(Boolean).join(': '), pax(l.adults, l.children), l.travel_date && `travel ${fmtDate(l.travel_date)}`, l.nights && plural(l.nights, 'night'), l.budget && `budget ${money(l.budget, l.currency)}`].filter(Boolean).join(', ')
const about = (l: OutLead) => [trip(l), l.message].filter(Boolean).join('\n')
type Col = [string, (l: OutLead) => Cell]
const F: Col = ['First Name', (l) => names(l.name)[0]], L: Col = ['Last Name', (l) => names(l.name)[1] || names(l.name)[0]]
const TRIP: Col[] = [['Destination', (l) => l.destination], ['Travel Date', (l) => l.travel_date], ['Nights', (l) => l.nights], ['Adults', (l) => l.adults], ['Children', (l) => l.children], ['Budget', (l) => l.budget], ['Budget Currency', (l) => (l.budget ? l.currency : '')], ['Stage', (l) => STAGE_LABEL[l.status]], ['Website', (l) => l.website]]
const pick = (m: Record<Stage, string>) => (l: OutLead) => m[l.status]

export interface Layout { key: string; name: string; sub: string; formats: ('xlsx' | 'csv' | 'vcf')[]; cols: Col[]; /** Leaves out leads the platform cannot use. */ keep?: (l: OutLead) => boolean; note?: string }
const reach = (l: OutLead) => !!(plus(l) || l.email)
export const LAYOUTS: Layout[] = [
  { key: 'full', name: 'Every column', sub: 'For Excel, Google Sheets, or bringing leads back into this CRM', formats: ['xlsx', 'csv'], cols: [
    ['Lead no.', (l) => l.ref], ['Name', (l) => l.name], ['Phone', (l) => l.phone], ['Email', (l) => l.email], ['City', (l) => l.city], ['Destination', (l) => l.destination], ['What they need', (l) => KINDS[l.service].name], ['Travel date', (l) => l.travel_date], ['Nights', (l) => l.nights], ['Adults', (l) => l.adults], ['Children', (l) => l.children], ['Budget', (l) => l.budget], ['Currency', (l) => l.currency],
    ['Stage', (l) => STAGE_LABEL[l.status]], ['Status now', (l) => STATE_LABEL[l.state]], ['Balance due (INR)', (l) => l.due || null], ['Priority', (l) => l.priority], ['Source', (l) => l.source], ['Website', (l) => l.website], ['Assigned to', (l) => l.owner], ['Deal value (INR)', (l) => l.value || null], ['Lost reason', (l) => l.lost_reason], ['Campaign', (l) => l.utm_campaign], ['UTM source', (l) => l.utm_source], ['UTM medium', (l) => l.utm_medium], ['Page', (l) => l.page_url], ['Message', (l) => l.message], ['Date received', (l) => istTime(l.created_at)]] },
  { key: 'zoho', name: 'Zoho CRM', sub: 'Leads module', formats: ['csv', 'xlsx'], note: 'Zoho matches the standard columns itself. Trip details are also in Description, so you can skip the last columns or map them to custom fields.', cols: [F, L, ['Email', (l) => l.email], ['Mobile', plus], ['City', (l) => l.city], ['Lead Source', (l) => l.source], ['Lead Status', pick({ new: 'Not Contacted', contacted: 'Contacted', quoted: 'Pre-Qualified', negotiation: 'Pre-Qualified', won: 'Pre-Qualified', lost: 'Lost Lead' })], ['Description', about], ...TRIP] },
  { key: 'hubspot', name: 'HubSpot', sub: 'Contacts', formats: ['csv', 'xlsx'], note: 'Import as contacts. The last columns need custom properties, or choose not to import them: trip details are also in Message.', cols: [F, L, ['Email', (l) => l.email], ['Phone Number', plus], ['City', (l) => l.city], ['Lifecycle Stage', pick({ new: 'Lead', contacted: 'Lead', quoted: 'Opportunity', negotiation: 'Opportunity', won: 'Customer', lost: 'Lead' })], ['Lead Status', pick({ new: 'New', contacted: 'Connected', quoted: 'In Progress', negotiation: 'Open Deal', won: 'Connected', lost: 'Unqualified' })], ['Message', about], ['Lead Source', (l) => l.source], ...TRIP] },
  { key: 'salesforce', name: 'Salesforce', sub: 'Lead object', formats: ['csv'], note: 'Salesforce requires a company, so it is filled with “Individual”.', cols: [F, L, ['Company', () => 'Individual'], ['Email', (l) => l.email], ['Phone', plus], ['City', (l) => l.city], ['Lead Source', (l) => l.source], ['Lead Status', pick({ new: 'Open - Not Contacted', contacted: 'Working - Contacted', quoted: 'Working - Contacted', negotiation: 'Working - Contacted', won: 'Closed - Converted', lost: 'Closed - Not Converted' })], ['Description', about], ...TRIP] },
  { key: 'leadsquared', name: 'LeadSquared', sub: 'Leads', formats: ['csv'], note: 'Match Lead Stage and the trip columns to your own fields when LeadSquared asks.', cols: [F, L, ['Email', (l) => l.email], ['Phone', plus], ['City', (l) => l.city], ['Lead Source', (l) => l.source], ['Lead Stage', (l) => STAGE_LABEL[l.status]], ['Notes', about], ...TRIP.filter(([k]) => k !== 'Stage')] },
  { key: 'whatsapp', name: 'WhatsApp broadcast', sub: 'Name and number for WATI, Interakt, AiSensy and similar', formats: ['csv', 'xlsx'], keep: (l) => !!plus(l), note: 'Send only to guests who agreed to hear from you on WhatsApp.', cols: [['Name', (l) => names(l.name)[0]], ['Phone', (l) => l.phone_norm], ['Destination', (l) => l.destination], ['Travel date', (l) => fmtDate(l.travel_date)], ['Website', (l) => l.website]] },
  { key: 'contacts', name: 'Phone contacts', sub: 'Opens in Google Contacts, iPhone and Android', formats: ['vcf'], keep: reach, cols: [] },
  { key: 'meta', name: 'Meta custom audience', sub: 'Customer list for Facebook and Instagram ads', formats: ['csv'], keep: reach, note: 'Use for lookalikes, or to stop showing ads to people who already booked.', cols: [['email', (l) => l.email.toLowerCase()], ['phone', (l) => l.phone_norm], ['fn', (l) => names(l.name)[0].toLowerCase()], ['ln', (l) => names(l.name)[1].toLowerCase()], ['ct', (l) => l.city.toLowerCase()], ['country', country]] },
  { key: 'google', name: 'Google Ads customer match', sub: 'Customer list for Google Ads', formats: ['csv'], keep: reach, cols: [['Email', (l) => l.email.toLowerCase()], ['Phone', plus], ['First Name', (l) => names(l.name)[0]], ['Last Name', (l) => names(l.name)[1]], ['Country', country], ['Zip', () => '']] },
]
export const table = (layout: Layout, rows: OutLead[]): Cell[][] => [layout.cols.map(([h]) => h), ...rows.filter(layout.keep || (() => true)).map((l) => layout.cols.map(([, f]) => f(l)))]
export function toVcf(rows: OutLead[]): string {
  const e = (s: string) => s.replace(/[\\,;]/g, '\\$&').replace(/\r?\n/g, '\\n')
  return rows.filter(reach).map((l) => { const [f, n] = names(l.name); return ['BEGIN:VCARD', 'VERSION:3.0', `N:${e(n)};${e(f)};;;`, `FN:${e(l.name)}`, plus(l) && `TEL;TYPE=CELL:${plus(l)}`, l.email && `EMAIL:${e(l.email)}`, `NOTE:${e([`Lead ${l.ref}`, l.website, trip(l)].filter(Boolean).join('. '))}`, 'END:VCARD'].filter(Boolean).join('\r\n') }).join('\r\n') + '\r\n'
}
