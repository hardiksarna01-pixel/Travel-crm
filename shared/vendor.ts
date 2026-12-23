import { readDate, readMoney, iso, MONTH, monthNo } from './dates'
import { fmtDate, money, phoneDigits, plural, todayIST, uid } from './format'
import { serviceFrom } from './kinds'
import { areaOf, sameArea, titleCase } from './places'
import type { ID, Kind } from './types'

export type Unit = 'person' | 'night' | 'vehicle' | 'total'
export const UNITS: Record<Unit, string> = { person: 'per person', night: 'per room, per night', vehicle: 'per vehicle', total: 'for the whole booking' }
export const CURRENCIES = ['INR', 'USD', 'AED', 'EUR', 'THB', 'SGD', 'GBP', 'MYR', 'NPR', 'LKR'] as const
export interface Vendor { id: ID; name: string; contact: string; phone: string; email: string; city: string; notes: string; active: boolean; created_at: string; offers?: number; latest?: string | null; areas?: string[] }
export interface OfferDeparture { id: ID; date: string; seats: number | null; price: number | null; note: string }
export interface OfferDay { title: string; city: string; text: string; activities: string[]; meals: { b: boolean; l: boolean; d: boolean } }
export interface OfferHotel { city: string; name: string; stars: number; nights: number }
/** What a vendor sells us, at net rates. Never shown to guests. */
export interface OfferData {
  days: OfferDay[]; hotels: OfferHotel[]; rates: { label: string; amount: number }[]; inclusions: string[]; exclusions: string[]; notes: string[]
  from: string; /** Airline and route as the vendor wrote it. */ flight: string; min: number
}
export interface Offer extends OfferData {
  id: ID; vendor_id: ID; vendor_name?: string; kind: Kind; tour: 'private' | 'group'; title: string; destination: string; nights: number | null
  price: number; currency: string; unit: Unit; valid_from: string; valid_to: string; departures: OfferDeparture[]
  source: string; raw?: string; active: boolean; created_at: string; updated_at: string; user_name?: string | null
  /** Earlier net rates, newest first. */ history?: { at: string; price: number; currency: string }[]
}
export type Draft = Omit<Offer, 'id' | 'vendor_id' | 'created_at' | 'updated_at' | 'active' | 'history'> & { raw: string }
export interface Sender { name: string; phone: string; email: string }
export const blankOffer = (p: Partial<Draft> = {}): Draft => ({ kind: 'package', tour: 'private', title: '', destination: '', nights: null, price: 0, currency: 'INR', unit: 'person', valid_from: '', valid_to: '', departures: [], days: [], hotels: [], rates: [], inclusions: [], exclusions: [], notes: [], from: '', flight: '', min: 0, source: '', raw: '', ...p })

/* ---------- reading ---------- */
const clean = (l: string) => l.replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/[*_~`]+/g, '').replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\ufe0f\u20e3]/gu, ' ').replace(/^[\s•●▪◦‣➢➤►✓✔☑✗✘○◆◇■□·>|–—-]+/, '').replace(/\s+/g, ' ').trim()
const bullet = (l: string) => /^\s*[*_]*\s*([•●▪◦‣➢➤►✓✔☑✗✘○◆·>-]|\d{1,2}[.)]\s|✅|❌|👉|🔸|🔹)/u.test(l)
const N = '(\\d{1,2})\\s*(?:n\\b|nts?\\b|nights?|nite?s?)', D = '(\\d{1,2})\\s*(?:d\\b|days?)'
const DUR = [new RegExp(`${N}\\s*(?:/|-|&|and|\\+|,|\\s)?\\s*${D}`, 'i'), new RegExp(`${D}\\s*(?:/|-|&|and|\\+|,|\\s)?\\s*${N}`, 'i')]
export function duration(l: string): number | null {
  let m = DUR[0].exec(l); if (m && +m[2] - +m[1] >= 0 && +m[2] - +m[1] <= 2) return +m[1]
  m = DUR[1].exec(l); if (m && +m[1] - +m[2] >= 0 && +m[1] - +m[2] <= 2) return +m[2]
  return null
}
const CUR = '(₹|rs\\.?|inr|usd|us\\$|\\$|aed|eur|€|thb|sgd|gbp|£|myr|npr|lkr)', AMT = '(\\d[\\d,]*(?:\\.\\d+)?)\\s*(k\\b|lakhs?|lacs?)?'
const PRICE = [new RegExp(`${CUR}\\s*\\.?\\s*${AMT}`, 'i'), new RegExp(`${AMT}\\s*(?:/-|/=)?\\s*${CUR}(?![a-z])`, 'i'), new RegExp(`${AMT}\\s*/-`, 'i'), new RegExp(`(?:@|price|rate|cost|starting|only|at|[:=–-])\\s*${AMT}(?=\\s*(?:$|per|pp|p\\.?p|/|net|only|\\+))`, 'i'), new RegExp(`${AMT}\\s*(?:per\\b|pp\\b|p/p|net\\b|/\\s*(?:pax|person|night))`, 'i')]
const SYM: Record<string, string> = { '₹': 'INR', rs: 'INR', inr: 'INR', $: 'USD', us$: 'USD', '€': 'EUR', '£': 'GBP' }
export function priceIn(l: string): { amount: number; currency: string; at: number } | null {
  const t = l.replace(/\b(?:19|20)\d{2}\b(?!\s*\/-)/g, (y) => ' '.repeat(y.length))
  for (let i = 0; i < PRICE.length; i++) {
    const m = PRICE[i].exec(t); if (!m) continue
    const cur = i === 0 ? m[1] : i === 1 ? m[3] : '', num = i === 0 ? m[2] + (m[3] || '') : m[1] + (m[2] || ''), amount = readMoney(num.replace(/(k|lakhs?|lacs?)$/i, ' $1')), currency = SYM[cur.toLowerCase().replace('.', '')] || cur.toUpperCase() || 'INR'
    if (amount && (currency === 'INR' ? amount >= 300 : amount >= 10)) return { amount, currency, at: m.index }
  }
  return null
}
const HEAD: [keyof typeof SECT, RegExp][] = [
  ['exc', /^((package |tour |cost |price )?(does )?(exclusions?|excludes?|excluded|exclusive of)|not? included?|(cost |price |package )?(does )?not includ\w+)\b/i], ['inc', /^((package |tour |cost |price |our )?(inclusions?|includes?|included|inclusive of)|what('?s| is) included)\b/i],
  ['dep', /^((fixed |group |available |confirmed |tour |upcoming )*(departures?|travel dates?|dates?)( dates?)?( available)?|fd dates?|fixed departures?)\b/i], ['days', /^((detailed |tour |short |brief |day ?wise |day by day )*itinerary)\b/i], ['hotels', /^((proposed |selected |your )?(hotels?|accommodation|stay)( details| options| used| list| plan)?)\s*[:-]?$/i],
  ['rates', /^((package |tour |net |b2b |special |land )*(rates?|costs?|prices?|pricing|tariff)( per person| details| in inr)?)\s*[:-]?$/i], ['flight', /^(flights?|air ?fare|airline)( details?| schedule)?\s*[:-]?$/i], ['notes', /^(notes?|important( notes?)?|terms( and| &)? conditions?|t ?& ?c|cancellation( policy)?|payment( policy| terms)?|remarks?)\b/i],
]
const SECT = { inc: 1, exc: 1, dep: 1, days: 1, hotels: 1, rates: 1, flight: 1, notes: 1 }
const heading = (l: string): [keyof typeof SECT, string] | null => {
  for (const [k, r] of HEAD) { const m = r.exec(l); if (!m) continue; const rest = l.slice(m[0].length).replace(/^\s*(\(.*?\))?\s*[:\-–—]*\s*/, ''); if (rest && !/[:\-–—]/.test(l.slice(m[0].length, m[0].length + 3)) && k !== 'dep') continue; return [k, rest] }
  return null
}
const RATE = /triple|quad|single|child|cwb|cnb|cwob|cweb|cnmb|infant|extra (bed|person|adult|mattress)|without bed|with bed|\d ?(star|\*)|standard|deluxe|premium|luxury|budget|land (only|part|package)|sharing|double|twin|(\d+\s*(?:-|to)\s*)?\d+ (pax|adults?|persons?)|sedan|innova|tempo|weekday|weekend/i
const YEAR = /\b(20[2-9]\d)\b/

/** Every departure date written in a line: "12, 19, 26 Jan", "Jan: 12, 19", "12-Jan-27", "12/01/2027". Years left out mean the next time that month comes. */
export function datesIn(line: string, today: string, year = 0): string[] {
  const out: string[] = [], guess = (m: number, d: number, y = 0) => { const t = today.slice(0, 10); y = y ? (y < 100 ? 2000 + y : y) : year; let r = iso(y || +t.slice(0, 4), m, d); if (r && !y && r < t) r = iso(+t.slice(0, 4) + 1, m, d); if (r && !out.includes(r)) out.push(r) }
  let s = line.replace(/\d[\d,]*\s*\/-/g, ' ').replace(/(₹|rs\.?|inr)\s*[\d,]+/gi, ' ').replace(/\b\d{1,3}\s*\+?\s*(seats?|pax|left|available|avl)\b/gi, ' ')
  s = s.replace(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g, (_, d, m, y) => { guess(+m, +d, +y); return ' ' })
  s = s.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_, y, m, d) => { guess(+m, +d, +y); return ' ' })
  const DAYS = '((?:\\d{1,2}(?:st|nd|rd|th)?\\s*(?:,|&|/|and|\\+|\\||;|\\s)\\s*)*\\d{1,2})(?:st|nd|rd|th)?', Y = `(?:[\\s,'’-]*(20\\d{2})|['’\\s-]{1,2}(\\d{2})(?!\\d|,|st|nd|rd|th|\\s*${MONTH}))?`, add = (l: string, m: string, y?: string) => { for (const d of l.match(/\d{1,2}/g) || []) guess(monthNo(m), +d, y ? +y : 0) }
  // "Jan: 12, 19" is read before "12 Jan" so a list after a month is never taken for the month before it.
  s = s.replace(new RegExp(`\\b${MONTH}\\b\\.?${"(?:[\\s,'’-]*(20\\d{2}))?"}\\s*(?:[:=–—-]|\\s-\\s)\\s*${DAYS}(?!\\d|\\s*(?:st|nd|rd|th)?\\s*${MONTH}(?!\\s*[:=]))`, 'gi'), (_a, m, y, l) => { add(l, m, y); return ' ' })
  s = s.replace(new RegExp(`\\b${DAYS}\\s*(?:of\\s+)?[-\\s]*${MONTH}\\b\\.?${Y}`, 'gi'), (_a, l, m, y, y2) => { add(l, m, y || y2); return ' ' })
  s.replace(new RegExp(`\\b${MONTH}\\b\\.?\\s+${DAYS}(?:\\s*,\\s*(20\\d{2}))?`, 'gi'), (_a, m, l, y) => { add(l, m, y); return ' ' })
  return out.sort()
}
const seatsIn = (l: string) => { const m = /(\d{1,3})\s*(?:\+\s*)?(?:seats?|pax|available|avl|left)\b|(?:seats?|avl|available)\s*[:\-–]?\s*(\d{1,3})\b/i.exec(l); return /sold ?out|full\b|closed/i.test(l) ? 0 : m ? +(m[1] || m[2]) : null }
const mealsIn = (s: string) => { const c = /\(([bld](?:\s*[,/&+]\s*[bld])*)\)/i.exec(s)?.[1].toLowerCase() || ''; return { b: c.includes('b') || /\bbreakfast\b/i.test(s), l: c.includes('l') || /\blunch\b/i.test(s), d: c.includes('d') || /\bdinner\b/i.test(s) } }
const PHONE = /(?:\+?\d{1,3}[\s-]?)?(?:\d[\s-]?){9}\d(?!\d)/, MAIL = /[^\s@<>(),:]+@[^\s@<>(),]+\.[a-z]{2,}/i

const FIRM = /\b(dmc|holidays?|travels?|tours|vacations?|tourism|voyages?|journeys?|hospitality|destinations?|resorts?|llp)\b/i
export function senderIn(text: string): Sender {
  const lines = text.split(/\r?\n/).map(clean).filter(Boolean), tail = lines.slice(-10), email = MAIL.exec(text)?.[0] || ''
  const ph = [...tail, ...lines.slice(0, 5)].map((l) => /₹|rs\.?\s*\d|\/-/i.test(l) ? null : PHONE.exec(l)).find((m) => m && phoneDigits(m[0]).length >= 11)?.[0].trim() || ''
  const firm = [...lines.slice(0, 3), ...tail].filter((l) => !/\b(day|city|island|half|full)[ -](trip|tour)/i.test(l)).map((l) => l.replace(PHONE, '').replace(MAIL, '')).map((l) => /^(?:(?:warm |best |kind |thanks (?:and|&) )?regards|team|from|by|thanks|contact)?[\s,:-]*([\p{L}&.' ]{2,40}\b(?:dmc|holidays?|travels?|tours(?: (?:and|&) travels?)?|vacations?|tourism|trips?|voyages?|journeys?|hospitality|destinations?|pvt\.? ?ltd\.?|llp|resorts?))\s*$/iu.exec(l.trim())?.[1]).find((x) => x && duration(x) === null && !/^(package|group|fixed|holiday|family|honeymoon)/i.test(x))
  return { name: firm ? titleCase(firm.trim()) : '', phone: ph, email }
}

/** Reads one package or rate. */
export function readOffer(text: string, today = todayIST()): Draft {
  const rawLines = text.split(/\r?\n/), o = blankOffer({ raw: text.trim() }), year = +(YEAR.exec(rawLines.slice(0, 8).join(' '))?.[1] || 0), prices: { label: string; amount: number; currency: string; line: string }[] = []
  let sec: keyof typeof SECT | '' = '', title = '', fixed = false
  const day = () => o.days[o.days.length - 1]
  for (const rl of rawLines) {
    const l = clean(rl); if (!l || /^[=\-_.\s]+$/.test(l)) continue
    const dm = /^day\s*[-:]?\s*0?(\d{1,2})\s*(?:[-–—:.)|/]+\s*)?(.*)$/i.exec(l)
    if (dm && duration(l) === null) { sec = 'days'; const m = mealsIn(dm[2]); o.days.push({ title: titleCase(dm[2].replace(/\s*\([bld,/&+\s]+\)\s*/i, ' ').trim()).slice(0, 160), city: '', text: '', activities: [], meals: m }); continue }
    const h = heading(l); let body = l
    if (h) { sec = h[0]; if (!h[1]) continue; body = h[1] }
    const dur = duration(l), p = priceIn(l), dates = (sec === 'dep' || /depart|date|batch|travel(l)?ing on|seats?/i.test(l) || (!sec && !p && dur === null)) && sec !== 'inc' && sec !== 'exc' && sec !== 'days' && sec !== 'notes' ? datesIn(sec === 'dep' ? body : l, today, year) : []
    if (dur !== null && o.nights === null && sec !== 'days') o.nights = dur
    const valid = /valid|till|until|upto|up to|period/i.test(l) && sec !== 'dep' ? datesIn(l, today, year) : []
    if (valid.length && /valid|period/i.test(l)) { o.valid_to = valid[valid.length - 1]; if (valid.length > 1) o.valid_from = valid[0]; continue }
    if (dates.length && (sec === 'dep' || !sec || sec === 'rates')) { const seats = seatsIn(l); fixed ||= sec === 'dep' || seats !== null; for (const date of dates) if (!o.departures.some((x) => x.date === date)) o.departures.push({ id: uid(), date, seats, price: p && dates.length < 4 && p.amount > 999 ? p.amount : null, note: '' }); if (p && !sec) prices.push({ label: '', amount: p.amount, currency: p.currency, line: l }); continue }
    if (!title && dur !== null || !title && !sec && !p && areaOf(l) && l.length < 90) { title = l }
    const flightLine = /\b(ex[\s-]|flights?\b|airways|airlines?|indigo|air india|vistara|vietjet|emirates|spicejet|akasa|scoot|airasia|flydubai|air arabia|thai lion)/i.test(l)
    const ex = /\bex[\s-]+([A-Z][A-Za-z]+(?:\s*(?:\/|&|,|and)\s*[A-Z][A-Za-z]+)*)/.exec(l) || /\bfrom\s+(Delhi|Mumbai|Bangalore|Bengaluru|Kolkata|Chennai|Hyderabad|Ahmedabad|Pune|Kochi|Lucknow|Jaipur|Amritsar|Chandigarh|Indore)\b/i.exec(l); if (ex && !o.from) o.from = titleCase(ex[1].toUpperCase() === ex[1] ? ex[1] : ex[1].trim())
    if (sec === 'flight' || (!sec && flightLine && !p)) { if (!o.flight) o.flight = body.slice(0, 200); if (sec === 'flight') continue }
    if (p && sec !== 'inc' && sec !== 'exc' && sec !== 'notes' && !(sec === 'days' && !RATE.test(l) && !/per person|\bpp\b/i.test(l))) {
      // One line can hold several rates: "Twin 28,500 | Triple 27,000".
      const parts = l.split(/\s*[|;]\s*|\s{2,}|\s*,\s+(?=[a-z])/i), many = parts.map((x) => [x, priceIn(x)] as const).filter(([, q]) => q)
      for (const [x, q] of many.length > 1 ? many : [[l, p] as const]) prices.push({ label: x.slice(0, q!.at).replace(/[\s:=@\-–—(]+$/, '').replace(/^(price|cost|rate)s?\b[:\s-]*/i, '').trim(), amount: q!.amount, currency: q!.currency, line: x })
      if (sec === 'days') sec = ''; continue
    }
    if (sec === 'inc' || sec === 'exc' || sec === 'notes') { const list = sec === 'inc' ? o.inclusions : sec === 'exc' ? o.exclusions : o.notes; for (const x of /[,;]/.test(body) && h ? body.split(/\s*[,;]\s*/) : [body.replace(/^\d{1,2}[.)]\s*/, '')]) if (x && x.length < 400) list.push(x[0].toUpperCase() + x.slice(1)) }
    else if (sec === 'days' && o.days.length) {
      const d = day(), m = mealsIn(l), night = /(?:overnight|night)\s*(?:stay)?\s*(?:at|in)?\s*(?:hotel\s*(?:at|in)?)?\s*[:-]?\s*([A-Z][A-Za-z ]{2,24}?)(?:[.,]|\s*hotel|$)/i.exec(l)
      d.meals = { b: d.meals.b || m.b, l: d.meals.l || m.l, d: d.meals.d || m.d }; if (night && !/^(the|your|hotel)$/i.test(night[1].trim())) d.city = titleCase(night[1].trim())
      if (!d.title) d.title = titleCase(l).slice(0, 160); else if (bullet(rl) && l.length < 90 && !/overnight|breakfast at|check ?out/i.test(l)) d.activities.push(l.replace(/^\d{1,2}[.)]\s*/, '')); else if (!/^meals?\s*[:-]/i.test(l) && !/^overnight/i.test(l)) d.text = [d.text, l].filter(Boolean).join(' ').slice(0, 1500)
    } else {
      const stays = [...l.matchAll(/(\d{1,2})\s*(?:[nN]\b|[nN][tT][sS]?\b|[nN]ights?|NIGHTS?)\s*(?:in |at |stay in |stay at )?([A-Z][A-Za-z]+(?: [A-Z][a-z]+)?)/g)].filter((m) => !/^(Days?|And|Stay|Package|Tour)$/i.test(m[2])); if (stays.length && dur === null || stays.length > 1) { if (!o.hotels.length) o.hotels = stays.map((m) => ({ city: titleCase(m[2]), name: '', stars: 0, nights: +m[1] })); continue }
      if (sec === 'hotels') { const star = /(\d)\s*(?:\*|star)/i.exec(rl.replace(/^[\s*_]+/, '')), [a, b] = body.split(/\s*[:–—]\s*|\s+-\s+/), name = (b || a).replace(/\(?\d\s*(\*|star)\)?/i, '').replace(/\s*\(?or similar\)?\.?/i, '').trim(), city = b ? a.replace(/\(?\d+\s*n(ights?)?\)?/i, '').trim() : ''; const nt = /(\d+)\s*n/i.exec(b ? a : '')?.[1]; const have = city && o.hotels.find((x) => x.city.toLowerCase() === city.toLowerCase() && !x.name); if (have) Object.assign(have, { name, stars: star ? +star[1] : 0 }); else if (name) o.hotels.push({ city: titleCase(city), name, stars: star ? +star[1] : 0, nights: nt ? +nt : 0 }) }
    }
  }
  /* The headline rate is the twin sharing one when it is named, else the first. */
  const main = prices.find((x) => /twin|double|couple|per person|\bpp\b|per pax|starting/i.test(x.line) && !/child|cwb|cnb|cwob|triple|infant|single|extra/i.test(x.line)) || prices.find((x) => !/child|cwb|cnb|cwob|infant|extra|single|suppl/i.test(x.line)) || prices[0]
  if (main) { o.price = main.amount; o.currency = main.currency }
  o.rates = prices.filter((x) => x !== main && x.label && x.currency === o.currency).map((x) => ({ label: titleCase(x.label).slice(0, 80), amount: x.amount })).slice(0, 14)
  const flat = clean(text.replace(/\n/g, ' ')), service = o.nights !== null || o.days.length > 1 ? 'package' : serviceFrom(flat.slice(0, 400)), perNight = /per (room )?(per )?night|\/\s*night|pr?pn|per room/i.test(flat)
  o.kind = service === 'package' && perNight && o.nights === null ? 'hotels' : service
  o.unit = perNight && o.kind === 'hotels' ? 'night' : /per (vehicle|car|cab|jeep|gypsy|canter|boat|coach)\b|\/\s*(cab|car|vehicle|jeep|gypsy)\b/i.test(flat) || o.kind === 'cabs' ? 'vehicle' : /(for|total)[^.]{0,20}(couple|\d+ (pax|adults?|persons?))/i.test(main?.line || '') && !/per person|\bpp\b/i.test(main?.line || '') ? 'total' : 'person'
  if (fixed || o.departures.length > 1 || /fixed departure|group (tour|departure)|\bfd\b|\bgit\b/i.test(flat)) o.tour = 'group'
  o.departures.sort((a, b) => a.date.localeCompare(b.date)); o.min = +(/min(?:imum)?\.?\s*(\d{1,2})\s*(?:pax|persons?|people)/i.exec(flat)?.[1] || 0)
  const t = clean(title || rawLines.map(clean).find((l) => l.length > 3) || ''); let name = t; const pr = priceIn(name); if (pr) name = name.slice(0, pr.at)
  for (const r of DUR) name = name.replace(r, ' ')
  name = name.replace(/\b(20[2-9]\d)\b|\(\s*\)|\bex[\s-]+[a-z]+\b/gi, ' ').replace(/[|:/@,–—-]+\s*$/, '').replace(/^[\s|:/,–—-]+/, '').replace(/\s+/g, ' ').trim()
  const area = areaOf(name) || areaOf(rawLines.map(clean).slice(0, 12).join('\n')) || areaOf(flat); o.destination = area ? area.area : ''
  o.title = titleCase(name.length > 2 ? name : `${o.destination || 'Package'}`).slice(0, 120)
  if (o.nights === null && o.days.length > 1) o.nights = o.days.length - 1
  if (o.nights === null && o.hotels.some((x) => x.nights)) o.nights = o.hotels.reduce((s, x) => s + x.nights, 0)
  // The night's city comes from the stay plan when the day text does not name it.
  if (o.days.length && o.hotels.every((x) => x.nights)) { const nights = o.hotels.flatMap((x) => Array(x.nights).fill(x.city) as string[]); o.days.forEach((d, i) => { if (!d.city && nights[i]) d.city = nights[i] }) }
  return o
}

/** Cuts a long message into one text per package. */
export function splitOffers(text: string): string[] {
  const lines = text.replace(/\r/g, '').split('\n'), c = lines.map(clean), dur = c.map((l) => /^day\s*\d/i.test(l) ? null : duration(l))
  const single = lines.map((_, i) => dur[i] !== null && !!priceIn(c[i])); if (single.filter(Boolean).length > 1) {
    // A list with one package on each line. What comes before is a heading, what comes after applies to all.
    const first = single.indexOf(true), last = single.lastIndexOf(true), head = c.slice(0, first).filter(Boolean), ctx = head.length && !priceIn(head[head.length - 1]) ? head.slice(-3) : [], after = lines.slice(last + 1).join('\n').trim(), out: string[] = []; let group = ''
    for (let i = first; i <= last; i++) { if (single[i]) { const own = areaOf(c[i]); out.push([own ? lines[i] : `${group || areaOf(ctx.join(' '))?.area || ''} ${lines[i]}`.trim(), ...(own ? [] : []), after].filter(Boolean).join('\n')) } else if (areaOf(c[i]) && c[i].length < 60) group = c[i].replace(/[:\-–]+$/, '') }
    return out
  }
  const starts: number[] = []
  dur.forEach((n, i) => {
    if (n === null) return
    let s = i; for (let k = i - 1, seen = 0; k >= 0 && seen < 3; k--) { if (!c[k] || /^[=\-_.*\s]+$/.test(lines[k]) || priceIn(c[k]) || heading(c[k]) || bullet(lines[k]) && !areaOf(c[k]) || MAIL.test(c[k])) break; s = k; seen++ }
    if (!c[i - 1] && i > 1 && s === i && c[i - 2] && areaOf(c[i - 2]) && !priceIn(c[i - 2]) && c[i - 2].length < 70) s = i - 2
    const prev = starts[starts.length - 1]; if (prev === undefined) { starts.push(s); return }
    // The same package often repeats its length. A new one starts only after the last one had a price, dates or a plan.
    const between = c.slice(prev, s); if (between.some((l) => priceIn(l)) || between.filter((l) => /^day\s*\d/i.test(l)).length > 1) starts.push(s)
  })
  if (starts.length < 2) return text.trim() ? [text.trim()] : []
  return starts.map((s, i) => lines.slice(i ? s : 0, starts[i + 1]).join('\n').trim()).filter(Boolean)
}
export interface Batch { sender: Sender; offers: Draft[] }
const CHAT = /^\u200e?\[?(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}),?\s+(\d{1,2}[:.]\d{2}(?::\d{2})?\s*(?:[ap]\.?\s?m\.?)?)\]?\s*(?:-\s*)?([^:]{1,60}):\s?(.*)$/i
/** Reads pasted text, a text file or an exported WhatsApp chat. In a chat, each sender is a separate vendor. */
export function readText(text: string, source: string, today = todayIST()): Batch[] {
  const lines = text.replace(/\r/g, '').split('\n'), msgs: { who: string; text: string[] }[] = []
  for (const l of lines) { const m = CHAT.exec(l.replace(/\u202f/g, ' ')); if (m) msgs.push({ who: m[3].trim(), text: [m[4]] }); else if (msgs.length) msgs[msgs.length - 1].text.push(l) }
  const useful = (o: Draft) => !!o.destination && (o.price > 0 || o.departures.length > 0 || o.days.length > 1) || (o.price > 0 && (o.nights !== null || o.kind !== 'package'))
  const read = (t: string) => splitOffers(t).map((x) => ({ ...readOffer(x, today), source })).filter(useful)
  if (msgs.length > 1 || (msgs.length === 1 && CHAT.test(lines[0]))) {
    const by = new Map<string, Batch>()
    for (const m of msgs) { const t = m.text.join('\n'); if (t.length < 25) continue; const offers = read(t); if (!offers.length) continue; const s = senderIn(t), num = phoneDigits(m.who).length >= 10 && /^[+\d\s()-]+$/.test(m.who), b = by.get(m.who) || { sender: { name: num ? s.name : FIRM.test(m.who) ? m.who : s.name || m.who, phone: num ? m.who : s.phone, email: s.email }, offers: [] }; b.offers.push(...offers); by.set(m.who, b) }
    return [...by.values()]
  }
  const offers = read(text); return offers.length ? [{ sender: senderIn(text), offers }] : []
}

/* ---------- rate sheets ---------- */
type RCol = 'room' | 'meal' | 'vendor' | 'destination' | 'title' | 'nights' | 'price' | 'triple' | 'child' | 'single' | 'from' | 'to' | 'date' | 'seats' | 'hotel' | 'city' | 'inc' | 'exc' | 'kind' | 'unit' | 'flight' | 'ex' | 'currency' | 'note' | ''
const COLS: [RCol, RegExp][] = [
  ['room', /room (type|category)|^room$/], ['meal', /meal|board|^plan$/],
  ['vendor', /vendor|supplier|dmc|company|partner/], ['ex', /^(ex|from city|departure city|origin|starting city)$/], ['from', /valid from|from date|^from$|start validity/], ['to', /valid (to|till|until)|to date|^to$|validity|expir/], ['date', /departure|travel date|^dates?$|start date|dep\b/], ['seats', /seat|avail|allot|inventory/],
  ['triple', /triple/], ['single', /single/], ['child', /child|cwb|cnb|cwob/], ['nights', /^(?!.*(rate|price|cost|per night)).*(night|duration|days|^n d$)/], ['currency', /currency/], ['unit', /unit|basis|per what/], ['price', /price|cost|rate|net|b2b|twin|double|tariff|amount|per person|pp/], ['kind', /^(type|service|category|product type)$/], ['inc', /inclu/], ['exc', /exclu/], ['flight', /flight|airline|sector/],
  ['hotel', /hotel|property|resort|accommodation/], ['destination', /destination|country|region|state|sector/], ['city', /city|location|place/], ['title', /package|tour|title|name|product|itinerary|activity|vehicle|description/], ['note', /note|remark|condition/],
]
const MEAL: Record<string, string> = { EP: 'room only', EPAI: 'room only', CP: 'with breakfast', CPAI: 'with breakfast', MAP: 'with breakfast and dinner', MAPAI: 'with breakfast and dinner', AP: 'with all meals', APAI: 'with all meals' }
const cellText = (v: unknown) => v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '').trim()
/** Reads a rate sheet: one row for each package, hotel or departure. Rows that differ only by date become one package with several departures. */
export function readSheet(rows: unknown[][], source: string, today = todayIST()): (Batch & { rowVendor?: string })[] {
  const map = (r: unknown[]) => { const used = new Set<RCol>(); return r.map((h) => { const n = cellText(h).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), k = n && n.length < 40 ? COLS.find(([c, x]) => !used.has(c) && x.test(n))?.[0] || '' : ''; if (k) used.add(k); return k }) }
  let at = -1, cols: RCol[] = []; rows.slice(0, 12).forEach((r, i) => { const m = map(r), n = m.filter(Boolean).length; if (m.includes('price') && n >= 2 && n > cols.filter(Boolean).length) { at = i; cols = m } })
  if (at < 0) return readText(rows.map((r) => r.map(cellText).filter(Boolean).join('  ')).join('\n'), source, today)
  const out = new Map<string, Batch & { rowVendor?: string }>(), title = rows.slice(0, at).map((r) => r.map(cellText).filter(Boolean).join(' ')).join('\n'), carry: Partial<Record<RCol, string>> = {}
  for (const r of rows.slice(at + 1)) {
    const g = (k: RCol) => { const i = cols.indexOf(k); return i < 0 ? '' : cellText(r[i]) }, price = priceIn(`Rs ${g('price')}`) || priceIn(g('price')); if (!price) { const only = r.map(cellText).filter(Boolean); if (only.length === 1 && areaOf(only[0])) carry.destination = only[0]; continue }
    for (const k of ['vendor', 'destination', 'title', 'nights', 'hotel', 'city'] as RCol[]) if (g(k)) carry[k] = g(k); else if (k === 'title' && g('destination')) delete carry[k]
    const get = (k: RCol) => g(k) || (k === 'vendor' || k === 'destination' || (k === 'title' && !g('destination')) ? carry[k] || '' : ''), all = r.map(cellText).join(' '), area = areaOf(get('destination')) || areaOf(get('city')) || areaOf(get('title')) || areaOf(title), nightText = g('nights'), n = duration(nightText) ?? duration(get('title')) ?? (/^\d{1,2}/.test(nightText) ? parseInt(nightText) - (/day/i.test(cellText(rows[at][cols.indexOf('nights')])) && !/night/i.test(cellText(rows[at][cols.indexOf('nights')])) ? 1 : 0) : null)
    const isHotel = cols.includes('hotel') && n === null && !cols.includes('date'), kind: Kind = /package|tour|flight|hotel|cab|car|transfer|activit|sightseeing|visa/i.test(g('kind')) ? serviceFrom(g('kind')) : isHotel ? 'hotels' : n !== null || cols.includes('date') ? 'package' : serviceFrom(`${get('title')} ${title}`), when = readDate(r[cols.indexOf('date')]), dates = cols.includes('date') ? when ? [when] : datesIn(g('date'), today) : []
    const cur = g('currency').toUpperCase() || (/usd|\$/i.test(cellText(rows[at][cols.indexOf('price')]) + title) ? 'USD' : /aed/i.test(cellText(rows[at][cols.indexOf('price')]) + title) ? 'AED' : priceIn(g('price'))?.currency || 'INR')
    let name = get('title') || (isHotel ? g('hotel') : '') || get('destination'); for (const x of DUR) name = name.replace(x, ' '); name = [name.replace(/\s+/g, ' ').trim(), kind === 'hotels' && g('room'), kind === 'hotels' && (MEAL[g('meal').toUpperCase()] || g('meal').toLowerCase())].filter(Boolean).join(', ')
    const d = blankOffer({ kind, title: (kind === 'hotels' && name) || titleCase(name || area?.area || 'Package'), destination: area?.area || titleCase(get('destination') || get('city')), nights: kind === 'package' ? n : null, price: price.amount, currency: cur, unit: kind === 'hotels' ? 'night' : kind === 'cabs' ? 'vehicle' : /total|couple/i.test(g('unit')) ? 'total' : 'person', valid_from: readDate(r[cols.indexOf('from')]) || '', valid_to: readDate(r[cols.indexOf('to')]) || '', source, raw: rows[at].map((h, i) => cellText(r[i]) && `${cellText(h)}: ${cellText(r[i])}`).filter(Boolean).join('\n'), flight: g('flight'), from: titleCase(g('ex')),
      rates: (['triple', 'child', 'single'] as RCol[]).flatMap((k) => { const v = priceIn(`Rs ${g(k)}`); return v ? [{ label: titleCase(cellText(rows[at][cols.indexOf(k)])), amount: v.amount }] : [] }), inclusions: g('inc') ? g('inc').split(/\s*[,;\n]\s*/).filter(Boolean) : [], exclusions: g('exc') ? g('exc').split(/\s*[,;\n]\s*/).filter(Boolean) : [], notes: g('note') ? [g('note')] : [],
      hotels: g('hotel') ? [{ city: titleCase(g('city') || ''), name: g('hotel'), stars: +(/(\d)\s*(\*|star)/i.exec(all)?.[1] || 0), nights: 0 }] : [], departures: dates.map((date) => ({ id: uid(), date, seats: /\d/.test(g('seats')) ? parseInt(g('seats').replace(/\D/g, '')) : seatsIn(g('seats')), price: price.amount, note: '' })), tour: dates.length ? 'group' : 'private' })
    const v = get('vendor'), b = out.get(v) || { sender: { name: v, phone: '', email: '' }, offers: [] }, same = dates.length ? b.offers.find((x) => x.title === d.title && x.destination === d.destination && x.nights === d.nights && x.departures.length) : undefined
    if (same) { same.departures.push(...d.departures.filter((x) => !same.departures.some((y) => y.date === x.date))); same.departures.sort((x, y) => x.date.localeCompare(y.date)); same.price = Math.min(same.price, d.price); same.raw += `\n\n${d.raw}` } else b.offers.push(d)
    out.set(v, b)
  }
  for (const b of out.values()) for (const o of b.offers) if (o.departures.every((x) => x.price === o.price)) o.departures.forEach((x) => { x.price = null })
  return [...out.values()]
}

/* ---------- comparing ---------- */
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w.length > 2 && !/^(the|and|with|tour|package|trip|days?|nights?|from|special)$/.test(w)))
const alike = (a: string, b: string) => { const x = words(a), y = words(b); if (!x.size || !y.size) return 0; let n = 0; for (const w of x) if (y.has(w)) n++; return n / Math.min(x.size, y.size) }
type Like = Pick<Offer, 'kind' | 'destination' | 'nights' | 'title' | 'tour' | 'hotels'>
/** The same product again, so a newer rate can replace the old one. */
export function sameOffer(a: Like, b: Like): boolean {
  if (a.kind !== b.kind || !sameArea(a.destination || a.title, b.destination || b.title)) return false
  if (a.kind === 'package') return a.nights === b.nights && a.tour === b.tour && alike(a.title, b.title) >= .6
  const room = (o: Like) => o.title.toLowerCase().split(/,\s*/).slice(1).join(' '); if (a.kind === 'hotels' && room(a) && room(b) && room(a) !== room(b)) return false
  return alike(`${a.title} ${a.hotels[0]?.name || ''}`, `${b.title} ${b.hotels[0]?.name || ''}`) >= .75
}
/** Something another vendor sells that a guest would see as the same trip. */
export const similarOffer = (a: Like, b: Like) => a.kind === b.kind && sameArea(a.destination || a.title, b.destination || b.title) && (a.kind !== 'package' || (a.nights !== null && b.nights !== null && Math.abs(a.nights - b.nights) <= 1))

export type Fx = Record<string, number>
export const inr = (o: { price: number; currency: string }, fx: Fx = {}): number | null => o.currency === 'INR' ? o.price : fx[o.currency] ? Math.round(o.price * fx[o.currency]) : null
export const shown = (o: { price: number; currency: string }) => o.currency === 'INR' ? money(o.price) : `${o.currency} ${o.price.toLocaleString('en-IN')}`
export const openDates = (o: Pick<Offer, 'departures'>, today = todayIST()) => o.departures.filter((d) => d.date >= today && d.seats !== 0)
/** Out of date when its validity has passed, or every departure has left. */
export const expired = (o: Pick<Offer, 'departures' | 'valid_to' | 'tour'>, today = todayIST()) => (!!o.valid_to && o.valid_to < today) || (o.departures.length > 0 && !openDates(o, today).length)

export interface Want { kind: Kind; destination: string; nights?: number | null; date?: string; pax?: number; budget?: number | null }
export interface Match { offer: Offer; score: number; why: string[]; warn: string[]; departure?: OfferDeparture }
/** Ranks what vendors have sent against what a guest wants, and says why. */
export function matchOffers(w: Want, offers: Offer[], fx: Fx = {}, today = todayIST()): Match[] {
  const pax = Math.max(1, w.pax || 2), out: Match[] = []
  for (const o of offers) {
    if (!o.active || !sameArea(w.destination, `${o.destination} ${o.title}`) || (w.kind !== o.kind && o.kind === 'package' && w.kind !== 'package')) continue
    const why: string[] = [], warn: string[] = []; let score = w.kind === o.kind ? 50 : 10, departure: OfferDeparture | undefined
    if (o.kind === 'package' && w.nights && o.nights !== null) { const d = o.nights - w.nights; if (!d) { score += 25; why.push(`${plural(o.nights, 'night')}, as asked`) } else { score -= Math.min(30, Math.abs(d) * 9); warn.push(`${plural(o.nights, 'night')}, ${Math.abs(d)} ${d > 0 ? 'more' : 'fewer'} than asked`) } }
    if (o.departures.length) {
      const open = openDates(o, today); if (w.date) departure = [...open].sort((a, b) => Math.abs(+new Date(a.date) - +new Date(w.date!)) - Math.abs(+new Date(b.date) - +new Date(w.date!)))[0]; else departure = open[0]
      if (departure) { const gap = w.date ? Math.abs(+new Date(departure.date) - +new Date(w.date)) / 864e5 : 0; if (w.date && gap <= 10) { score += 25 - gap; why.push(`Leaves ${fmtDate(departure.date)}${departure.seats ? `, ${plural(departure.seats, 'seat')}` : ''}`) } else if (w.date) { score -= 15; warn.push(`Nearest departure is ${fmtDate(departure.date)}`) } else why.push(`Next departure ${fmtDate(departure.date)}`); if (departure.seats !== null && departure.seats < pax) { score -= 20; warn.push(`Only ${plural(departure.seats, 'seat')} left`) } } else { score -= 60; warn.push('All departures have left') }
    }
    if (o.valid_to && o.valid_to < today) { score -= 40; warn.push(`Rate expired on ${fmtDate(o.valid_to)}`) } else if (w.date && ((o.valid_to && w.date > o.valid_to) || (o.valid_from && w.date < o.valid_from))) { score -= 20; warn.push(`Rate is for ${o.valid_from ? `${fmtDate(o.valid_from)} to ` : 'travel until '}${fmtDate(o.valid_to) || 'later'}`) } else if (w.date && o.valid_to) { score += 8; why.push('Rate valid on the travel date') }
    const p = inr({ price: departure?.price || o.price, currency: o.currency }, fx); if (w.budget && p && o.unit === 'person' && o.kind === 'package') { const all = p * pax; if (all <= w.budget) { score += 8; why.push('Within budget') } else warn.push(`Net is ${money(all - w.budget)} over budget`) }
    if (+new Date(today) - +new Date(o.updated_at) > 60 * 864e5) { score -= 6; warn.push('Rate is more than two months old. Confirm it first') }
    out.push({ offer: o, score, why, warn, departure })
  }
  out.sort((a, b) => b.score - a.score || (inr(a.offer, fx) ?? 1e12) - (inr(b.offer, fx) ?? 1e12))
  const same = out.filter((m) => m.offer.kind === w.kind && !m.warn.some((x) => /left|expired/.test(x)) && m.offer.unit === 'person' && inr(m.offer, fx)), low = same.length > 1 ? same.reduce((a, b) => inr(b.offer, fx)! / (b.offer.nights || 1) < inr(a.offer, fx)! / (a.offer.nights || 1) ? b : a) : null
  if (low) low.why.push(`Lowest net of ${same.length}`)
  return out
}
