import type { Costing, ItineraryDoc, PriceOption } from './types'
import { roundTo, tidy } from './currency'
import { money, pax, plural } from './format'
import { asPriced, isBrochure, KINDS } from './kinds'

export interface Price { base: number; discount: number; net: number; gst: number; tcs: number; total: number; perPerson: number }

export function priceOption(doc: ItineraryDoc, o: PriceOption): Price {
  const r = (n: number) => roundTo(n, doc.currency)
  const base = r(doc.price_mode === 'items' ? (o.lines || []).reduce((s, l) => s + (+l.amount || 0), 0) : doc.price_mode === 'total' ? +o.total || 0 : (+o.adult || 0) * doc.adults + (+o.child || 0) * doc.children)
  const discount = Math.min(Math.max(+doc.discount || 0, 0), base)
  const net = r(base - discount)
  const gst = doc.gst_mode === 'extra' ? r((net * (+doc.gst_pct || 0)) / 100) : 0
  // TCS is collected on the full amount received, so it applies after GST.
  const tcs = doc.international ? r(((net + gst) * (+doc.tcs_pct || 0)) / 100) : 0
  const total = r(net + gst + tcs)
  return { base, discount, net, gst, tcs, total, perPerson: r(total / Math.max(1, doc.adults + doc.children)) }
}
/** Headline value of a quote: the lowest-priced option that has a price. Group brochures give the price for one person. */
export function quoteTotal(full: ItineraryDoc) {
  const doc = asPriced(full)
  const t = doc.options.map((o) => priceOption(doc, o).total).filter((n) => n > 0)
  return t.length ? Math.min(...t) : 0
}
/** What is stored beside a quote: its total in its own currency, and the rate that turns it into rupees. */
export const worth = (doc: ItineraryDoc) => ({ total: quoteTotal(doc), currency: doc.currency || 'INR', fx: doc.currency === 'INR' ? 1 : doc.rate || 0 })
/** One traveller's price with this quote's taxes added. */
export const perHead = (doc: ItineraryDoc, amount: number) => priceOption({ ...doc, adults: 1, children: 0, price_mode: 'per_person', discount: 0 }, { ...doc.options[0], adult: amount, child: 0 }).total
/** What one adult pays on a group date: the date's own price, or the usual one. */
export function departurePrice(doc: ItineraryDoc, d: { price: number }) {
  if (d.price) return perHead(doc, d.price)
  if (doc.price_mode === 'per_person') return quoteTotal({ ...doc, adults: 1, children: 0, discount: isBrochure(doc) ? doc.discount : 0 })
  return roundTo(quoteTotal(doc) / Math.max(1, asPriced(doc).adults + asPriced(doc).children), doc.currency)
}
/** What the price is made of, as [label, amount] rows. */
export function priceRows(doc: ItineraryDoc, o: PriceOption): [string, number][] {
  const p = priceOption(doc, o), r: [string, number][] = []
  if (doc.price_mode === 'items') r.push(...(o.lines || []).filter((l) => l.amount).map((l): [string, number] => [l.label || 'Service', l.amount]))
  else if (doc.price_mode === 'per_person') { if (doc.adults && o.adult) r.push([isBrochure(doc) ? 'Tour price' : `${plural(doc.adults, 'adult')} × ${money(o.adult, doc.currency)}`, o.adult * doc.adults]); if (doc.children && o.child) r.push([`${plural(doc.children, 'child', 'children')} × ${money(o.child, doc.currency)}`, o.child * doc.children]) }
  else r.push([`${KINDS[doc.kind].one}, ${pax(doc.adults, doc.children)}`, p.base])
  if (p.discount) r.push(['Discount', -p.discount]); if (p.gst) r.push([`GST ${doc.gst_pct}%`, p.gst]); if (p.tcs) r.push([`TCS ${doc.tcs_pct}%`, p.tcs])
  return r
}
export function priceNote(doc: ItineraryDoc) {
  const bits: string[] = []
  if (doc.gst_mode === 'extra') bits.push(`${doc.gst_pct}% GST`)
  if (doc.international && doc.tcs_pct) bits.push(`${doc.tcs_pct}% TCS`)
  if (bits.length) return `Includes ${bits.join(' and ')}`
  return doc.gst_mode === 'included' ? 'Inclusive of GST' : ''
}
/** Costs are kept in rupees. This is what they come to in the quote's currency, after markup. */
export const sellIn = (c: Costing, doc: Pick<ItineraryDoc, 'currency' | 'rate'>) => (doc.currency === 'INR' ? sellFromCost(c) : doc.rate ? tidy(sellFromCost(c) / doc.rate, doc.currency) : 0)
export const netCost = (c?: Costing) => (c?.items || []).reduce((s, i) => s + (+i.amount || 0), 0)
export const sellFromCost = (c: Costing) => Math.round(netCost(c) * (1 + (+c.markup_pct || 0) / 100))
