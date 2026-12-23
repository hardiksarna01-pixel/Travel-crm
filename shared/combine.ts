import type { Costing, Day, DocFile, HotelStay, ItineraryDoc, Kind, Part, PriceLine } from './types'
import { findDestination, staysFrom } from './destinations'
import { reprice, roundTo } from './currency'
import { addDays, money, pax, plural, uid } from './format'
import { cabRoute, flightWhat, KINDS, PART_KEYS, PART_OF, span } from './kinds'
import { priceOption } from './pricing'

export interface Piece { doc: ItineraryDoc; costing?: Costing }
export interface Combined { doc: ItineraryDoc; costing: Costing; /** Things to check, in plain words. */ checks: string[] }

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, ' ').trim()
const union = (...l: string[][]) => { const seen = new Set<string>(); return l.flat().filter((x) => { const k = key(x); return k && !seen.has(k) && seen.add(k) }) }
const joinText = (a: string, b: string) => union(a.split('\n'), b.split('\n')).join('\n')
const fresh = <T extends { id: string }>(l: T[]): T[] => l.map((x) => ({ ...x, id: uid() }))
const toBe = (h: HotelStay) => !h.name.trim() || /to be confirmed$/i.test(h.name)

/** Two plans in a row share a day: leaving the first place and reaching the second. */
function joinDays(a: Day[], b: Day[]): Day[] {
  if (!a.length || !b.length) return [...a, ...b]
  const x = a.at(-1)!, y = b[0]
  return [...a.slice(0, -1), { ...y, id: uid(), title: y.title || x.title, text: [x.text, y.text].filter(Boolean).join(' '), activities: union(x.activities, y.activities), meals: { b: x.meals.b || y.meals.b, l: x.meals.l || y.meals.l, d: x.meals.d || y.meals.d }, transfer: [x.transfer, y.transfer].filter(Boolean).join('. '), media_id: y.media_id || x.media_id, pics: { ...x.pics, ...y.pics } }, ...b.slice(1)]
}

/**
 * Turns several quotes into one itinerary. The first complete package leads: its title, look and terms are kept.
 * Dated flights, cabs and activities are also placed on the right day, and every quote becomes one line of the price.
 */
export function combine(pieces: Piece[], base: ItineraryDoc, files: DocFile[] = []): Combined {
  // One quote has one currency: the guest's own, or the foreign one among the pieces.
  const mixed0 = new Set(pieces.map((p) => p.doc.currency)), money0: string[] = []
  if (pieces.length && (mixed0.size > 1 || (base.currency !== 'INR' && !mixed0.has(base.currency)))) {
    const to = base.customer || base.currency !== 'INR' ? base : pieces.find((p) => p.doc.currency !== 'INR')!.doc, set = { currency: to.currency, rate: to.rate }
    pieces = pieces.map((p) => ({ ...p, doc: reprice(p.doc, set.currency, set.rate) })); money0.push(set.currency === 'INR' ? 'Prices in other currencies are now in rupees. Check them.' : `All prices are now in ${set.currency}, at ${money(set.rate)} for 1 ${set.currency}. Check them.`)
  }
  const all = pieces.map((p) => p.doc), packs = all.filter((d) => d.kind === 'package'), main = packs[0], lead = main || all[0] || base, checks: string[] = money0
  const kinds = [...new Set(all.map((d) => d.kind))], kind: Kind = kinds.length === 1 ? kinds[0] : 'package', first = (f: (d: ItineraryDoc) => string) => [lead, ...all, base].map(f).find((x) => x?.trim()) || ''
  const adults = base.customer ? base.adults : lead.adults, children = base.customer ? base.children : lead.children, customer = base.customer || first((d) => d.customer), destination = first((d) => d.destination)
  const starts = all.map((d) => span(d).start).filter(Boolean).sort(), start_date = (main ? main.start_date : '') || base.start_date || starts[0] || ''

  let days = packs.reduce<Day[]>((l, d) => joinDays(l, d.days), []).map((d) => ({ ...d, id: uid() }))
  const flights = all.flatMap((d) => d.flights).sort((a, b) => (a.date && b.date ? `${a.date} ${a.depart}`.localeCompare(`${b.date} ${b.depart}`) : 0)), cabs = all.flatMap((d) => d.cabs), visas = all.flatMap((d) => d.visas); let sights = all.flatMap((d) => d.sights)
  if (days.length && start_date) {
    const on = (date: string) => (date ? days.findIndex((_, i) => addDays(start_date, i) === date) : -1), ride = (date: string, text: string) => { const i = on(date); if (i >= 0 && text && !days[i].transfer.includes(text)) days = days.map((d, n) => (n === i ? { ...d, transfer: [d.transfer, text].filter(Boolean).join('. ').slice(0, 300) } : d)) }
    for (const f of flights) ride(f.date, [`${f.from} to ${f.to}`, flightWhat(f), f.depart && `departs ${f.depart}`].filter(Boolean).join(', '))
    for (const c of cabs) ride(c.date, [cabRoute(c), c.vehicle.split(',')[0], c.time].filter(Boolean).join(', '))
    sights = sights.filter((s) => {
      const i = on(s.date); if (i < 0) return true
      const label = [s.title, s.time].filter(Boolean).join(', '), had = days[i].activities.some((a) => key(a) === key(s.title))
      days = days.map((d, n) => (n === i && !had ? { ...d, activities: [...d.activities, label], pics: s.pic === undefined ? d.pics : { ...d.pics, [label]: s.pic } } : d)); return false
    })
    const last = addDays(start_date, days.length - 1), out = [...flights, ...cabs, ...sights].filter((x) => x.date && (x.date < addDays(start_date, -1) || x.date > addDays(last, 1)))
    if (out.length) checks.push(`${plural(out.length, 'entry is', 'entries are')} dated outside this trip. Check the dates.`)
  }

  /* The quote with the most options decides how many the guest can choose from. */
  const priced = all.map((d) => { const own = { ...d, adults: d.price_mode === 'per_person' ? adults : d.adults, children: d.price_mode === 'per_person' ? children : d.children }, l = d.options.map((o) => ({ o, p: priceOption(own, o) })), good = l.filter((x) => x.p.base > 0); return { d, l: good.length ? good : l } })
  const wide = priced.reduce((m, x) => (x.l.length > m.l.length ? x : m), priced[0]), taxed = new Set(all.map((d) => (d.gst_mode === 'extra' ? `extra ${d.gst_pct}` : d.gst_mode))), same = taxed.size <= 1, count = (k: Kind) => all.filter((d) => d.kind === k).length
  const label = (d: ItineraryDoc) => (count(d.kind) > 1 && d.title.trim() ? d.title.trim() : d.kind === 'package' ? `${d.destination || 'Land'} package` : KINDS[d.kind].one)
  const options = (wide?.l || []).slice(0, 5).map((w, i) => {
    const lines: PriceLine[] = [], booked: HotelStay[] = [], planned: HotelStay[] = []
    for (const x of priced) {
      const { o, p } = x === wide ? w : x.l[0]
      if (p.base > 0) lines.push({ id: uid(), label: label(x.d), amount: same ? p.base : roundTo(p.net + p.gst, x.d.currency) })
      for (const h of o.hotels) (x.d.kind === 'package' && toBe(h) ? planned : booked).push(h)
    }
    // A chosen hotel takes the place of "to be confirmed" in the same city.
    const cities = new Set(booked.map((h) => key(h.city))), hotels = [...planned.filter((h) => !cities.has(key(h.city))), ...booked]
    if (days.length) { const at = staysFrom(days).map((s) => key(s.city)), pos = (h: HotelStay) => { const n = at.indexOf(key(h.city)); return n < 0 ? 99 : n }; hotels.sort((a, b) => pos(a) - pos(b)) }
    return { id: uid(), name: (wide.l.length > 1 && w.o.name) || lead.options[0]?.name || `Option ${i + 1}`, adult: 0, child: 0, total: 0, lines, hotels: fresh(hotels) }
  })
  for (const x of priced) if (!x.l.some((o) => o.p.base > 0)) checks.push(`${label(x.d)} has no price yet.`)
  for (const d of all) if (d.price_mode !== 'per_person' && !['visa', 'cabs'].includes(d.kind) && (d.adults !== adults || d.children !== children)) checks.push(`${label(d)} was priced for ${pax(d.adults, d.children)}. This trip is for ${pax(adults, children)}.`)
  if (priced.filter((x) => x.l.length > 1).length > 1) checks.push(`Only ${label(wide.d)} keeps its options. The other quotes use their first one.`)
  if (!same) checks.push('The quotes treat GST differently, so GST is now part of each price line.')

  const has = (p: Part) => (p === 'flights' ? flights.length : p === 'visa' ? visas.length : p === 'hotels' ? options.some((o) => o.hotels.length) : 0)
  const dropped = (l: string) => (has('flights') && /^(flights?|air ?fare|train)\b/i.test(l)) || (has('visa') && /^visa\b/i.test(l)) || (cabs.length && /^transfers, unless/i.test(l))
  const mixed = kind === 'package', abroad = all.some((d) => d.international || d.kind === 'visa' || findDestination(d.destination)?.international)
  if (mixed && abroad && !lead.international) checks.push('Flights, hotels and other services sold together abroad count as an overseas package, so TCS is added.')
  const order = [...new Set([...all.filter((d) => d.kind !== 'package').map((d) => PART_OF[d.kind as Exclude<Kind, 'package'>]), ...PART_KEYS])].filter((p) => p !== 'price')
  const nights = days.length ? days.length - 1 : 0, until = all.map((d) => d.valid_till).filter(Boolean).sort()[0] || base.valid_till
  const doc: ItineraryDoc = {
    ...base, ...(all.length ? { ...lead, tour: main?.tour || 'private', group: main?.group } : {}), kind, customer, destination, adults, children, start_date, valid_till: until, nights,
    title: main ? (packs.length > 1 ? `${union(packs.map((d) => d.destination)).join(' and ')}, ${plural(nights, 'night')}` : main.title) : kinds.length > 1 ? `${destination || 'Your'} trip` : lead.title,
    intro: packs.map((d) => d.intro).filter(Boolean).join('\n\n'), highlights: union(...packs.map((d) => d.highlights)), days, options: options.length ? options : base.options,
    flights: fresh(flights), cabs: fresh(cabs), sights: fresh(sights), visas: fresh(visas), files: [...new Map([...all.flatMap((d) => d.files), ...files].map((f) => [f.id, f])).values()].slice(0, 20),
    inclusions: union(...all.map((d) => d.inclusions)), exclusions: union(...all.map((d) => d.exclusions)).filter((l) => !dropped(l)), notes: union(...all.map((d) => d.notes)),
    payment_terms: first((d) => d.payment_terms), cancellation: all.reduce((s, d) => joinText(s, d.cancellation), ''), credits: Object.assign({}, ...all.map((d) => d.credits)),
    price_mode: 'items', discount: same ? all.reduce((s, d) => s + (d.discount || 0), 0) : 0, gst_mode: same ? lead.gst_mode : 'included', gst_pct: lead.gst_pct,
    international: mixed ? abroad : all.some((d) => d.international), order: [...order, 'price'], show: { ...lead.show, hotels: true, flights: true },
  }
  if (mixed && !main) Object.assign(doc, { gst_mode: same && lead.gst_mode !== 'none' ? lead.gst_mode : 'none' })
  const costing: Costing = { items: pieces.flatMap((p) => (p.costing?.items || []).map((c) => ({ id: uid(), label: `${label(p.doc)}: ${c.label}`.slice(0, 120), amount: c.amount }))), markup_pct: pieces.find((p) => p.costing?.items.length)?.costing?.markup_pct ?? 15 }
  return { doc, costing, checks: [...new Set(checks)] }
}
