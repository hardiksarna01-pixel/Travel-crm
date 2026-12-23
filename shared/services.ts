import type { Brand, Cab, Flight, ItineraryDoc, Kind, Settings, Sight, Visa } from './types'
import { DESTINATIONS, emptyDoc, findDestination } from './destinations'
import { uid } from './format'
import { KINDS, PART_KEYS, PART_OF } from './kinds'

export const newFlight = (p: Partial<Flight> = {}): Flight => ({ id: uid(), by: 'flight', from: '', to: '', airline: '', number: '', date: '', depart: '', arrive: '', cabin: '', bag: '', stops: '', ...p })
export const newCab = (p: Partial<Cab> = {}): Cab => ({ id: uid(), date: '', time: '', type: 'Airport transfer', vehicle: 'Sedan, 4 seats', from: '', to: '', days: 1, note: '', ...p })
export const newSight = (p: Partial<Sight> = {}): Sight => ({ id: uid(), date: '', time: '', title: '', place: '', hours: '', text: '', ...p })
export const newVisa = (p: Partial<Visa> = {}): Visa => ({ id: uid(), country: '', type: 'Tourist visa', entry: 'Single entry', stay: '', processing: '', docs: ['Passport valid for six months from the travel date', 'Recent colour photo on a white background'], note: '', ...p })

const LINES: Record<Exclude<Kind, 'package'>, { inc: string[]; exc: string[]; notes: string[] }> = {
  flights: {
    inc: ['Air fare with airport taxes', 'Baggage as shown for each flight'],
    exc: ['Meals, seats and extra baggage, unless shown', 'Charges set by the airline for a date change or cancellation'],
    notes: ['The fare is confirmed only when the ticket is issued.', 'Names must match the passport or photo ID exactly.', 'Reach the airport three hours before an international flight and two hours before a domestic one.'],
  },
  hotels: {
    inc: ['Room and meals as shown', 'Hotel taxes'],
    exc: ['Early check-in and late check-out, which depend on availability', 'City or tourism tax paid at the hotel', 'Laundry, minibar and other personal bills'],
    notes: ['Check-in is usually at 2 pm and check-out at 12 noon.', 'Every adult needs a photo ID at check-in.'],
  },
  cabs: {
    inc: ['Vehicle with driver', 'Fuel', 'Driver allowance'],
    exc: ['Tolls, parking and state entry tax', 'Extra kilometres and hours'],
    notes: ['Driver name and vehicle number are shared a day before pick-up.', 'The air conditioning may be switched off on steep hill roads.'],
  },
  activities: {
    inc: ['Entry tickets and activities as shown'],
    exc: ['Transfers, unless shown', 'Camera fees, food and personal expenses'],
    notes: ['Timings can change with the weather or on the operator’s advice.', 'Carry a photo ID.'],
  },
  visa: {
    inc: ['Visa fee and our service charge', 'Checking your papers and filing the application'],
    exc: ['Photographs, translations and courier charges'],
    notes: ['The embassy decides every application. Fees are not returned if a visa is refused.', 'The processing time starts when all papers reach us, and it can change.'],
  },
}
/** All standard lines, so that combining quotes can tell them from lines staff wrote. */
export const serviceLines = (k: Exclude<Kind, 'package'>) => LINES[k]

export interface QuoteStart { destination: string; from?: string; start_date?: string; nights?: number; picks?: string[]; adults?: number; children?: number }
/** A new quote for one service, with one blank row ready to fill in. */
export function newQuote(kind: Exclude<Kind, 'package'>, q: QuoteStart, brand: Partial<Brand>, s: Settings): ItineraryDoc {
  const d = emptyDoc(brand, s), to = q.destination.trim(), dest = findDestination(to), date = q.start_date || '', n = Math.max(1, q.nights || 1), first = PART_OF[kind]
  const doc: ItineraryDoc = {
    ...d, kind, destination: to, title: [to, KINDS[kind].noun].filter(Boolean).join(' ').replace(/^./, (x) => x.toUpperCase()), scene: dest?.scene || d.scene, start_date: date, nights: kind === 'hotels' ? n : 0, adults: q.adults || 2, children: q.children || 0,
    inclusions: [...LINES[kind].inc], exclusions: [...LINES[kind].exc], notes: [...LINES[kind].notes],
    // TCS is for overseas packages. A single ticket, stay or visa is not one, and tax on these is set by the team.
    international: false, gst_mode: 'none', price_mode: kind === 'cabs' || kind === 'hotels' ? 'total' : 'per_person',
    order: [first, ...PART_KEYS.filter((p) => p !== first)],
  }
  if (kind === 'flights') doc.flights = [newFlight({ from: q.from || '', to, date }), newFlight({ from: to, to: q.from || '' })]
  if (kind === 'hotels') doc.options[0].hotels = [{ id: uid(), city: to, name: '', stars: 4, nights: n, room: '', meal: 'Breakfast' }]
  if (kind === 'cabs') doc.cabs = [newCab({ from: q.from || '', to, date })]
  if (kind === 'activities') doc.sights = q.picks?.length ? q.picks.map((title) => newSight({ title, place: to })) : [newSight({ place: to, date })]
  if (kind === 'visa') doc.visas = [newVisa({ country: to })]
  return doc
}
/** Things to do in a built-in destination, without the housekeeping lines. */
export function sightsOf(dest: string): string[] {
  const d = findDestination(dest) || DESTINATIONS.find((x) => x.key === dest); if (!d) return []
  return [...new Set([d.arrive, ...d.days].flatMap((x) => x[3]))].filter((a) => !/check.?(in|out)|transfer|pick.?up|leisure|rest\b|beach time|resort at|indian lunch|seafood dinner on/i.test(a))
}
