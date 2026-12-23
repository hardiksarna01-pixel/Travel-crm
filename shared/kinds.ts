import type { Cab, Flight, ItineraryDoc, Kind, Part, Visa } from './types'
import { addDays, fmtDate, parseDate, pax, plural } from './format'

/** What a quote covers. `noun` finishes titles such as "Dubai hotels". */
export const KINDS: Record<Kind, { name: string; one: string; noun: string; blurb: string }> = {
  package: { name: 'Complete packages', one: 'Complete package', noun: 'package', blurb: 'Day plan, hotels, transfers and sights' },
  flights: { name: 'Flights', one: 'Flights', noun: 'flights', blurb: 'Air, train or bus tickets' },
  hotels: { name: 'Hotels', one: 'Hotels', noun: 'hotels', blurb: 'One stay, or a choice of hotels' },
  cabs: { name: 'Cabs', one: 'Cabs', noun: 'cabs', blurb: 'Transfers, day hire and outstation' },
  activities: { name: 'Activities', one: 'Activities', noun: 'activities', blurb: 'Tickets, tours and safaris' },
  visa: { name: 'Visa', one: 'Visa', noun: 'visa', blurb: 'Fee, time and the papers needed' },
}
export const KIND_KEYS = Object.keys(KINDS) as Kind[]
export const isKind = (s: unknown): s is Kind => typeof s === 'string' && s in KINDS

/** Reads what a guest asked for. Two or more services together make a package. */
export function serviceFrom(text: string): Kind {
  const t = (text || '').toLowerCase(), hit = ([['flights', /flight|air ?ticket|airfare|train/], ['hotels', /hotel|\broom|resort|\bstay/], ['cabs', /\bcabs?\b|taxi|\bcar\b|transfer|tempo/], ['activities', /activit|ticket|safari|sightseeing/], ['visa', /visa/]] as [Kind, RegExp][]).filter(([k, r]) => r.test(k === 'activities' ? t.replace(/(air|flight|train) ?tickets?/g, '') : t))
  return /package|holiday|honeymoon|tour\b|\btrip|itinerary/.test(t) || hit.length !== 1 ? 'package' : hit[0][0]
}

export const PARTS: Record<Part, string> = { flights: 'Flights and trains', hotels: 'Hotels', cabs: 'Cabs and transfers', sights: 'Activities', visa: 'Visa', price: 'Price' }
export const PART_KEYS = Object.keys(PARTS) as Part[]
export const PART_OF: Record<Exclude<Kind, 'package'>, Part> = { flights: 'flights', hotels: 'hotels', cabs: 'cabs', activities: 'sights', visa: 'visa' }
/** The saved order, with any part it does not mention added at the end. */
export const partOrder = (doc: Pick<ItineraryDoc, 'order'>): Part[] => [...new Set([...(doc.order || []).filter((p) => p in PARTS), ...PART_KEYS])]
export const hasPart = (doc: ItineraryDoc, p: Part) => p === 'price' ? doc.show.price : p === 'hotels' ? doc.options.some((o) => o.hotels.length > 0) : p === 'visa' ? doc.visas.length > 0 : doc[p].length > 0

export const isGroup = (doc: Pick<ItineraryDoc, 'tour'>) => doc.tour === 'group'
/** A group tour with no guest named is a brochure, so it shows the price for one person. */
export const isBrochure = (doc: Pick<ItineraryDoc, 'tour' | 'customer'>) => isGroup(doc) && !doc.customer.trim()
export const asPriced = <T extends ItineraryDoc>(doc: T): T => (isBrochure(doc) ? { ...doc, adults: 1, children: 0 } : doc)
export const seatsLeft = (d: { seats: number; booked?: number }) => Math.max(0, d.seats - (d.booked || 0))
export const groupSize = (doc: ItineraryDoc) => Math.max(0, ...(doc.group?.departures || []).map((d) => d.seats))

const gap = (a: string, b: string) => Math.round((+parseDate(b) - +parseDate(a)) / 864e5)
const ok = (d?: string) => !!d && /^\d{4}-\d\d-\d\d$/.test(d)
export const cabEnd = (c: Cab) => (ok(c.date) ? addDays(c.date, Math.max(1, c.days) - 1) : '')
/** First and last day of the trip, worked out from whatever the quote contains. */
export function span(doc: ItineraryDoc): { start: string; end: string; nights: number } {
  if (doc.days.length) { const n = doc.days.length - 1; return { start: doc.start_date, end: ok(doc.start_date) ? addDays(doc.start_date, n) : '', nights: n } }
  const stay = Math.max(0, ...doc.options.map((o) => o.hotels.reduce((s, h) => s + h.nights, 0)))
  const all = [...doc.flights.map((f) => f.date), ...doc.cabs.flatMap((c) => [c.date, cabEnd(c)]), ...doc.sights.map((s) => s.date), doc.start_date, stay && ok(doc.start_date) ? addDays(doc.start_date, stay) : ''].filter(ok).sort()
  return { start: all[0] || '', end: all.at(-1) || '', nights: stay || (all.length ? gap(all[0], all.at(-1)!) : 0) }
}
export function spanText(doc: ItineraryDoc) {
  const { start, end } = span(doc); if (!start) return ''
  return end && end !== start ? `${fmtDate(start, { year: start.slice(0, 4) !== end.slice(0, 4) })} to ${fmtDate(end)}` : fmtDate(start)
}
/** Length in words. Tickets and visas have none. */
export function lengthText(doc: ItineraryDoc) {
  const { nights: n } = span(doc)
  if (doc.days.length) return `${plural(n, 'night')}, ${plural(n + 1, 'day')}`
  if (doc.options.some((o) => o.hotels.length)) return plural(n, 'night')
  if (doc.kind === 'cabs' && doc.cabs.length) { const d = doc.cabs.reduce((s, c) => s + Math.max(1, c.days), 0); return d > 1 ? plural(d, 'day') : '' }
  return ''
}
export const guestText = (doc: ItineraryDoc) => { if (!isBrochure(doc)) return pax(doc.adults, doc.children); const n = groupSize(doc); return n ? `Group of up to ${n}` : 'Group tour' }

/** The number on a cover stamp: nights, else the date, else how many are going. */
export function stampOf(doc: ItineraryDoc): [string, string] {
  const { nights, start } = span(doc); if (nights > 0) return [String(nights), nights === 1 ? 'night' : 'nights']
  if (start) { const [d, m] = fmtDate(start).split(' '); return [d, m] }
  const n = isBrochure(doc) ? groupSize(doc) : doc.adults + doc.children; return [String(n || 1), n === 1 ? 'guest' : 'guests']
}
export const flightTitle = (doc: ItineraryDoc) => { const by = new Set(doc.flights.map((f) => f.by || 'flight')); return by.size > 1 ? 'Your tickets' : by.has('train') ? 'Your trains' : by.has('bus') ? 'Your buses' : 'Your flights' }
export const cabMore = (c: Cab) => [c.type, c.vehicle, c.days > 1 && plural(c.days, 'day')].filter(Boolean).join(', ')
export const sightMore = (s: { place: string; time: string; hours: string }) => [s.place, s.time, s.hours].filter(Boolean).join(', ')
export const visaFacts = (v: Visa): [string, string][] => ([['Type', v.type], ['Entry', v.entry], ['Stay allowed', v.stay], ['Processing', v.processing]] as [string, string][]).filter(([, b]) => b)
export const seatText = (d: { seats: number; booked?: number }) => { if (!d.seats) return 'Open'; const n = seatsLeft(d); return n ? `${plural(n, 'seat')} left` : 'Full' }
export const showsDates = (doc: ItineraryDoc) => isGroup(doc) && !!doc.group?.departures.length && (isBrochure(doc) || !doc.start_date)
export const flightWhat = (f: Flight) => [f.airline, f.number].filter(Boolean).join(' ')
/** An evening departure that lands after midnight. */
export const nextDay = (f: Flight) => !!f.depart && !!f.arrive && f.arrive < f.depart
export const flightMore = (f: Flight) => [f.cabin, f.stops, f.bag && `Bags: ${f.bag}`].filter(Boolean).join(', ')
export const cabRoute = (c: Cab) => (c.from && c.to && c.from !== c.to ? `${c.from} to ${c.to}` : c.from || c.to || c.type)
export const CAB_TYPES = ['Airport transfer', 'One way', 'Round trip', 'Local, 8 hours 80 km', 'Outstation']
export const VEHICLES = ['Sedan, 4 seats', 'Ertiga, 6 seats', 'Innova Crysta, 6 seats', 'Tempo Traveller, 12 seats', 'Mini bus, 20 seats', 'Coach, 40 seats']
export const SHARING = ['Triple sharing', 'Single room', 'Child with bed', 'Child without bed', 'Infant under 2']
export const VISA_DOCS = ['Passport valid for six months from the travel date', 'Recent colour photo on a white background', 'Confirmed return flight tickets', 'Hotel booking for the whole stay', 'Bank statement for the last six months', 'Income tax returns for the last two years', 'Leave letter from your employer', 'PAN card copy']
