import type { Costing, ItineraryDoc, PriceOption } from './types'

export interface Price { base: number; discount: number; net: number; gst: number; tcs: number; total: number; perPerson: number }

export function priceOption(doc: ItineraryDoc, o: PriceOption): Price {
  const base = doc.price_mode === 'total' ? +o.total || 0 : (+o.adult || 0) * doc.adults + (+o.child || 0) * doc.children
  const discount = Math.min(Math.max(+doc.discount || 0, 0), base)
  const net = base - discount
  const gst = doc.gst_mode === 'extra' ? Math.round((net * (+doc.gst_pct || 0)) / 100) : 0
  // TCS is collected on the full amount received, so it applies after GST.
  const tcs = doc.international ? Math.round(((net + gst) * (+doc.tcs_pct || 0)) / 100) : 0
  const total = net + gst + tcs
  return { base, discount, net, gst, tcs, total, perPerson: Math.round(total / Math.max(1, doc.adults + doc.children)) }
}
/** Headline value of a quote: the lowest-priced option that has a price. */
export function quoteTotal(doc: ItineraryDoc) {
  const t = doc.options.map((o) => priceOption(doc, o).total).filter((n) => n > 0)
  return t.length ? Math.min(...t) : 0
}
export function priceNote(doc: ItineraryDoc) {
  const bits: string[] = []
  if (doc.gst_mode === 'extra') bits.push(`${doc.gst_pct}% GST`)
  if (doc.international && doc.tcs_pct) bits.push(`${doc.tcs_pct}% TCS`)
  if (bits.length) return `Includes ${bits.join(' and ')}`
  return doc.gst_mode === 'included' ? 'Inclusive of GST' : ''
}
export const netCost = (c?: Costing) => (c?.items || []).reduce((s, i) => s + (+i.amount || 0), 0)
export const sellFromCost = (c: Costing) => Math.round(netCost(c) * (1 + (+c.markup_pct || 0) / 100))
