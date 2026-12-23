import { buildFromDestination, emptyDoc, findDestination, newDay, staysFrom } from './destinations'
import { tidy } from './currency'
import { addDays, plural, uid } from './format'
import { areaOf, sameArea } from './places'
import { newCab, newFlight, newQuote, newSight, newVisa } from './services'
import type { Brand, Costing, Group, HotelStay, ItineraryDoc, PriceOption, Settings } from './types'
import { inr, openDates, type Fx, type Offer } from './vendor'

export interface UseWith { brand: Partial<Brand>; settings: Settings; customer?: string; adults: number; children: number; start_date?: string; nights?: number | null; departure_id?: string; fx: Fx; markup: number }
export interface Made { doc: ItineraryDoc; costing: Costing; /** Things to look at before sending. */ checks: string[] }

const up = (n: number, markup: number) => { const x = n * (1 + markup / 100), step = x >= 20000 ? 100 : x >= 1000 ? 50 : 5; return Math.ceil(x / step) * step }
const LEAK = /@[\w-]+\.|https?:|www\.|\bb2b\b|\bnett?\b|commission|\bagents?\b|trade partner|(?:\+?\d[\s-]?){10,}|\bvendor\b|\bdmc\b/i
/** Lines a guest may read. Anything that names the vendor, a phone number or trade terms is left out. */
export function guestLines(lines: string[], vendor: string): string[] { const v = vendor.toLowerCase().trim(); return lines.filter((l) => l.trim() && !LEAK.test(l) && !(v.length > 3 && l.toLowerCase().includes(v))) }
const guestText = (s: string, vendor: string) => guestLines(s.split(/(?<=[.!?])\s+/), vendor).join(' ')
export const guestTitle = (s: string) => s.replace(/\b(b2b|nett?( rates?)?|fixed departures?|group departures?|fd|git|fit|land (only|part|package)|rates?|special offer)\b/gi, ' ').replace(/\s*[-–|:,(]+\s*\)?\s*$/, '').replace(/\s+/g, ' ').trim()
const AIR = ['IndiGo', 'Air India Express', 'Air India', 'Akasa Air', 'SpiceJet', 'Vietjet', 'Vietnam Airlines', 'Emirates', 'Etihad', 'flydubai', 'Air Arabia', 'Qatar Airways', 'Singapore Airlines', 'Scoot', 'Thai Airways', 'Thai AirAsia', 'Thai Lion Air', 'AirAsia', 'Malaysia Airlines', 'Batik Air', 'SriLankan Airlines', 'Turkish Airlines', 'Gulf Air', 'Oman Air', 'Salam Air', 'Saudia', 'Lufthansa', 'British Airways', 'Air France', 'KLM', 'Swiss', 'Cathay Pacific', 'Druk Air', 'Buddha Air', 'Azerbaijan Airlines']
const airline = (s: string) => AIR.find((a) => s.toLowerCase().includes(a.toLowerCase())) || AIR.find((a) => a.split(' ').length === 1 && new RegExp(`\\b${a}`, 'i').test(s)) || ''
const RATE: [RegExp, string][] = [[/triple/i, 'Triple sharing'], [/single/i, 'Single room'], [/cwb|child.*with bed|with.*bed.*child/i, 'Child with bed'], [/cnb|cwob|without bed|no bed/i, 'Child without bed'], [/infant/i, 'Infant under 2']]
const childNet = (o: Offer) => o.rates.find((r) => /cwb|child.*with bed/i.test(r.label))?.amount ?? o.rates.find((r) => /child|cnb|cwob/i.test(r.label))?.amount ?? 0
const hotelRow = (h: Offer['hotels'][number], place: string, n = 1): HotelStay => ({ id: uid(), city: h.city || place, name: h.name || `${h.stars || 4}-star hotel, to be confirmed`, stars: h.stars || (h.name ? 0 : 4), nights: h.nights || n, room: 'Standard room', meal: 'Breakfast' })

/** What it costs us for this many guests, in rupees, and what we would sell it for. Null when an exchange rate is missing. */
export function priceFor(o: Offer, w: UseWith) {
  const dep = o.departures.find((d) => d.id === w.departure_id), net = inr({ price: dep?.price || o.price, currency: o.currency }, w.fx), kid = inr({ price: childNet(o), currency: o.currency }, w.fx) || 0
  if (!net) return null
  const rooms = Math.max(1, Math.ceil(w.adults / 2)), nights = Math.max(1, w.nights || o.nights || 1), child = o.unit === 'person' && w.children ? kid || net : 0
  const cost = o.unit === 'person' ? net * w.adults + child * w.children : o.unit === 'night' ? net * nights * rooms : net
  const adult = o.unit === 'person' ? up(net, w.markup) : 0, childSell = child ? up(child, w.markup) : 0
  return { net, cost, adult, child: childSell, total: o.unit === 'person' ? adult * w.adults + childSell * w.children : up(cost, w.markup), rooms, nights }
}
const costRow = (o: Offer, cost: number) => ({ id: uid(), label: `${o.vendor_name || 'Vendor'}: ${o.title}`.slice(0, 120), amount: Math.round(cost) })
const flightsOf = (o: Offer, to: string, start: string, nights: number) => o.flight || o.kind === 'flights' ? [newFlight({ from: o.from, to, airline: airline(o.flight), date: start }), newFlight({ from: to, to: o.from, airline: airline(o.flight), date: start && nights ? addDays(start, nights) : '' })] : []

/** Turns something a vendor sent into a new quote. The vendor's name and net rate stay in the costing, never in what the guest sees. */
export function quoteFromOffer(o: Offer, w: UseWith): Made {
  const checks: string[] = [], vendor = o.vendor_name || '', dep = o.departures.find((d) => d.id === w.departure_id), start = dep?.date || w.start_date || '', p = priceFor(o, w)
  if (!o.price && !dep?.price) checks.push('The vendor’s message had no price, so add one.'); else if (!p) checks.push(`The rate is in ${o.currency}. Add an exchange rate in Vendors, then set the price.`)
  if (o.valid_to && start && start > o.valid_to) checks.push('The travel date is after the vendor’s rate expires.')
  const costing: Costing = { items: p ? [costRow(o, p.cost)] : [], markup_pct: w.markup }, who = { customer: w.customer || '', adults: Math.max(1, w.adults), children: w.children }
  const inc = guestLines(o.inclusions, vendor), exc = guestLines(o.exclusions, vendor), notes = guestLines(o.notes, vendor), title = guestTitle(o.title) || o.destination
  if (o.kind !== 'package') {
    const d = newQuote(o.kind, { destination: o.destination || title, from: o.from, start_date: start, nights: w.nights || o.nights || 1, ...who }, w.brand, w.settings); Object.assign(d, who)
    if (inc.length) d.inclusions = inc; if (exc.length) d.exclusions = exc; if (notes.length) d.notes = [...notes, ...d.notes]
    put(d, o, w, start); if (p) for (const x of d.options) Object.assign(x, d.price_mode === 'total' ? { total: p.total } : o.unit === 'person' ? { adult: p.adult, child: p.child } : { adult: Math.ceil(p.total / who.adults), child: 0 })
    return { doc: d, costing, checks }
  }
  const nights = o.nights ?? w.nights ?? 3, own = o.days.length > 1, ready = !own && findDestination(o.destination || o.title), base = ready ? buildFromDestination(ready.key, nights || 1, w.brand, w.settings) : emptyDoc(w.brand, w.settings)
  if (own && o.days.length !== nights + 1 && o.nights !== null) checks.push(`The vendor’s plan has ${plural(o.days.length, 'day')} for ${plural(nights, 'night')}. Check the days.`)
  if (!own) checks.push(ready ? 'The vendor sent no day plan, so this one is ours. Check that it matches what the vendor includes.' : 'The vendor sent no day plan. Add one before sending.')
  const known = findDestination(o.destination)
  const days = own ? o.days.map((x, i) => newDay({ title: guestText(x.title, vendor) || `Day ${i + 1}`, city: x.city || o.hotels[0]?.city || o.destination, stay: i < o.days.length - 1 ? x.city || o.hotels[0]?.city || '' : '', text: guestText(x.text, vendor), activities: guestLines(x.activities, vendor), meals: x.meals })) : ready ? base.days : Array.from({ length: nights + 1 }, () => newDay())
  const named = o.hotels.filter((h) => h.name || h.city), hotels = named.length ? named.map((h) => hotelRow(h, o.destination, named.length === 1 ? nights : 1)) : staysFrom(days)
  const flights = flightsOf(o, days[0]?.city && !sameArea(days[0].city, o.from) ? days[0].city : o.destination, start, nights); if (flights.length) checks.push('Add flight numbers and times once the vendor confirms them.')
  const group: Group | undefined = o.tour === 'group' && o.departures.length ? {
    code: `${(o.destination || 'GRP').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase()}-${o.id.slice(0, 5).toUpperCase()}`, min: o.min, leader: '', pickup: '',
    departures: openDates(o).map((x) => ({ id: uid(), date: x.date, seats: x.seats || 0, price: x.price && inr({ price: x.price, currency: o.currency }, w.fx) ? up(inr({ price: x.price, currency: o.currency }, w.fx)!, w.markup) : 0 })),
    rates: o.rates.flatMap((r) => { const l = RATE.find(([x]) => x.test(r.label)), n = inr({ price: r.amount, currency: o.currency }, w.fx); return l && n && !/supplement|extra/i.test(r.label) ? [{ id: uid(), label: l[1], amount: up(n, w.markup) }] : [] }).filter((r, i, a) => a.findIndex((x) => x.label === r.label) === i),
  } : undefined
  const opt: PriceOption = { ...base.options[0], hotels, adult: o.unit === 'person' && p ? p.adult : 0, child: p?.child || 0, total: o.unit !== 'person' && p ? p.total : 0 }
  const doc: ItineraryDoc = {
    ...base, ...who, title: /night/i.test(title) ? title : `${title}, ${plural(nights, 'night')}`, destination: o.destination || title, scene: known?.scene || base.scene, international: areaOf(o.destination || o.title)?.abroad ?? base.international, start_date: start, nights,
    tour: group ? 'group' : 'private', group, days, flights, options: [opt], price_mode: o.unit === 'person' ? 'per_person' : 'total',
    inclusions: inc.length ? inc : base.inclusions, exclusions: exc.length ? exc : base.exclusions, notes: notes.length ? notes : base.notes,
  }
  if (own) Object.assign(doc, { intro: known?.intro || '', subtitle: known?.tagline || '', highlights: [...new Set(days.flatMap((d) => d.activities))].slice(0, 6) })
  return { doc, costing, checks }
}

/** Adds the offer's own part to a quote: the hotel, the flight, the cab, the activity or the visa. */
function put(d: ItineraryDoc, o: Offer, w: UseWith, start: string) {
  const vendor = o.vendor_name || '', title = guestTitle(o.title), place = o.destination || d.destination, more = guestLines(o.notes, vendor).join('. ').slice(0, 280)
  if (o.kind === 'flights') d.flights = [...d.flights.filter((f) => f.airline || f.number || f.depart), ...flightsOf(o, place, start, w.nights || 0)]
  if (o.kind === 'cabs') { const blank = d.cabs.length === 1 && !d.cabs[0].time && !d.cabs[0].note ? d.cabs[0] : undefined; d.cabs = [...(blank ? [] : d.cabs), newCab({ from: o.from || blank?.from || '', to: place, date: start, type: /outstation|round/i.test(o.title) ? 'Outstation' : /transfer|airport/i.test(o.title) ? 'Airport transfer' : 'One way', vehicle: (/sedan|dzire|etios|ertiga|innova(?: crysta)?|tempo travell?er|mini ?bus|coach/i.exec(`${o.title} ${o.notes.join(' ')}`)?.[0] || title).slice(0, 80), note: more })] }
  if (o.kind === 'activities') d.sights = [...d.sights.filter((s) => s.title), newSight({ title, place, date: start, text: more })]
  if (o.kind === 'visa') d.visas = [...d.visas.filter((v) => v.processing || v.note || v.stay), newVisa({ country: place, note: more, stay: /(\d+)\s*days?/i.exec(o.title)?.[0] || '' })]
  if (o.kind === 'hotels') for (const x of d.options) {
    const h = o.hotels[0], city = h?.city || areaCity(o) || place, row = { ...hotelRow({ city, name: h?.name || title, stars: h?.stars || 0, nights: 0 }, place, 1), nights: w.nights || 1 }
    const at = x.hotels.findIndex((y) => (!y.name || /to be confirmed$/i.test(y.name)) && (y.city.toLowerCase() === city.toLowerCase() || x.hotels.length === 1))
    x.hotels = at < 0 ? [...x.hotels, row] : x.hotels.map((y, i) => i === at ? { ...row, city: y.city || row.city, nights: y.nights } : y)
  }
}
const areaCity = (o: Offer) => { const w = areaOf(o.title)?.word; return w && w !== o.destination.toLowerCase() ? w.replace(/(^|\s)[a-z]/g, (x) => x.toUpperCase()) : '' }

/** Adds a vendor's hotel, flight, cab, activity or visa to an open quote, and raises the price by its selling rate. A package only adds its cost. */
export function addOffer(doc0: ItineraryDoc, costing0: Costing | undefined, o: Offer, w: Omit<UseWith, 'adults' | 'children'>): Made {
  const doc: ItineraryDoc = structuredClone(doc0), checks: string[] = [], costing: Costing = { items: [...(costing0?.items || [])], markup_pct: costing0?.markup_pct ?? w.markup }, markup = costing.items.length ? costing.markup_pct : w.markup
  const city = (o.hotels[0]?.city || '').toLowerCase(), slot = o.kind === 'hotels' ? doc.options[0].hotels.find((h) => /to be confirmed$/i.test(h.name) && (h.city.toLowerCase() === city || doc.options[0].hotels.length === 1))?.nights : undefined
  const use: UseWith = { ...w, markup, adults: Math.max(1, doc.adults), children: doc.children, nights: slot || (o.kind === 'hotels' ? doc.options[0].hotels.length ? 1 : doc.nights || 1 : doc.nights) }, p = priceFor(o, use)
  if (!p) checks.push(o.price ? `The rate is in ${o.currency}. Add an exchange rate in Vendors to price it.` : 'The vendor’s message had no price.')
  else {
    // Vendor rates are worked out in rupees, then put into the quote's own currency.
    const own = (n: number) => (doc.currency === 'INR' ? n : doc.rate ? tidy(n / doc.rate, doc.currency) : 0)
    if (!own(p.total)) checks.push(`Set an exchange rate for ${doc.currency} on this quote, then add the price.`)
    costing.items.push(costRow(o, p.cost))
    if (o.kind !== 'package') for (const x of doc.options) {
      if (doc.price_mode === 'items') x.lines = [...(x.lines || []), { id: uid(), label: guestTitle(o.title), amount: own(p.total) }]
      else if (doc.price_mode === 'total') { if (x.total) x.total += own(p.total) }
      else if (x.adult) { if (o.unit === 'person') { x.adult += own(p.adult); if (x.child) x.child += own(p.child) } else x.adult += own(Math.ceil(p.total / use.adults)) }
    }
  }
  if (o.kind !== 'package') put(doc, o, use, doc.start_date); else checks.push('Only the cost was added. The plan and price are unchanged.')
  return { doc, costing, checks }
}
