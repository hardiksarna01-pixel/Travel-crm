import { curDigits, isForeign, roundTo } from './currency'
import { fmtDate, pax, uid } from './format'
import { lengthText } from './kinds'
import type { Booking, Brand, ID, ItineraryDoc, Kind, Settings } from './types'

/** First two digits of a GSTIN. Used for place of supply. */
export const STATES: [string, string][] = [
  ['35', 'Andaman and Nicobar Islands'], ['37', 'Andhra Pradesh'], ['12', 'Arunachal Pradesh'], ['18', 'Assam'], ['10', 'Bihar'], ['04', 'Chandigarh'], ['22', 'Chhattisgarh'], ['26', 'Dadra and Nagar Haveli and Daman and Diu'], ['07', 'Delhi'], ['30', 'Goa'], ['24', 'Gujarat'], ['06', 'Haryana'], ['02', 'Himachal Pradesh'], ['01', 'Jammu and Kashmir'], ['20', 'Jharkhand'], ['29', 'Karnataka'], ['32', 'Kerala'], ['38', 'Ladakh'], ['31', 'Lakshadweep'], ['23', 'Madhya Pradesh'], ['27', 'Maharashtra'], ['14', 'Manipur'], ['17', 'Meghalaya'], ['15', 'Mizoram'], ['13', 'Nagaland'], ['21', 'Odisha'], ['34', 'Puducherry'], ['03', 'Punjab'], ['08', 'Rajasthan'], ['11', 'Sikkim'], ['33', 'Tamil Nadu'], ['36', 'Telangana'], ['16', 'Tripura'], ['09', 'Uttar Pradesh'], ['05', 'Uttarakhand'], ['19', 'West Bengal'], ['97', 'Other territory'],
]
export const stateName = (c: string) => STATES.find((s) => s[0] === c)?.[1] || ''
/** Place of supply for a buyer outside India. GST returns use code 96. */
export const ABROAD = '96'
export const placeName = (c: string) => (c === ABROAD ? 'Outside India' : stateName(c))
const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
/** Checks the pattern and the built-in check digit, so a mistyped GSTIN never reaches an invoice. */
export function gstinProblem(g: string): string {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return 'A GSTIN has 15 characters, like 07ABCDE1234F1Z5.'
  if (!stateName(g.slice(0, 2))) return 'The first two digits of this GSTIN are not a state code.'
  let sum = 0; for (let i = 0; i < 14; i++) { const p = B36.indexOf(g[i]) * (i % 2 ? 2 : 1); sum += Math.floor(p / 36) + (p % 36) }
  return B36[(36 - (sum % 36)) % 36] === g[14] ? '' : 'This GSTIN has a typing mistake. The last character does not match the rest.'
}

export type InvoiceKind = 'proforma' | 'tax' | 'credit'
export interface InvoiceLine { id: ID; label: string; detail: string; sac: string; qty: number; rate: number }
export interface InvoiceDoc {
  seller: { name: string; address: string; state: string; gstin: string; phone: string; email: string }
  buyer: { name: string; address: string; state: string; gstin: string; phone: string; email: string }
  /** Every amount here is in this currency. */ currency: string; /** Rupees for one unit, for the tax figures. */ rate: number
  lines: InvoiceLine[]; discount: number
  gst_mode: 'included' | 'extra' | 'none'; gst_pct: number; tcs_pct: number
  trip: string; note: string; due_on: string; received: number; show_pay: boolean
  /** The invoice a credit note corrects. */
  against: string; against_date: string
}
export interface Invoice {
  id: ID; kind: InvoiceKind; number: string; brand_id: ID; booking_id: ID | null; status: 'issued' | 'cancelled'; cancel_reason: string
  issued_on: string; doc: InvoiceDoc; taxable: number; cgst: number; sgst: number; igst: number; tcs: number; total: number
  token: string; user_id: ID | null; created_at: string; is_sample: boolean; customer?: string
}
export const KIND_NAME: Record<InvoiceKind, string> = { proforma: 'Proforma invoice', tax: 'Invoice', credit: 'Credit note' }
/** GST law reserves the words "Tax invoice" for registered sellers who charge tax. */
export const invoiceTitle = (k: InvoiceKind, d: InvoiceDoc) => (k === 'tax' && d.gst_mode !== 'none' ? 'Tax invoice' : KIND_NAME[k])

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export const sameState = (d: Pick<InvoiceDoc, 'seller' | 'buyer'>) => !d.buyer.state || d.buyer.state === d.seller.state
export interface InvoiceSum { gross: number; discount: number; taxable: number; cgst: number; sgst: number; igst: number; tcs: number; round: number; total: number }
/** Two decimals are kept for every currency. Only rupee bills are rounded to a whole amount. */
export function invoiceSum(d: InvoiceDoc): InvoiceSum {
  const gross = r2(d.lines.reduce((s, l) => s + (+l.qty || 0) * (+l.rate || 0), 0)), discount = Math.min(Math.max(+d.discount || 0, 0), gross), net = r2(gross - discount), g = d.gst_mode === 'none' ? 0 : +d.gst_pct || 0
  let taxable = d.gst_mode === 'included' ? r2(net / (1 + g / 100)) : net, cgst = 0, sgst = 0, igst = 0
  const tax = d.gst_mode === 'included' ? r2(net - taxable) : r2((taxable * g) / 100)
  if (sameState(d)) { cgst = sgst = d.gst_mode === 'included' ? Math.floor(Math.round(tax * 100) / 2) / 100 : r2((taxable * g) / 200); if (d.gst_mode === 'included') taxable = r2(net - cgst - sgst) } else igst = tax
  const sub = r2(taxable + cgst + sgst + igst), tcs = r2((sub * (+d.tcs_pct || 0)) / 100), exact = r2(sub + tcs), total = isForeign(d.currency) ? roundTo(exact, d.currency) : Math.round(exact)
  return { gross, discount, taxable, cgst, sgst, igst, tcs, round: r2(total - exact), total }
}
/** The way amounts are written on a bill: two decimals, with Indian grouping for rupees. */
export const paise = (n: number, currency = 'INR') => { const d = currency === 'INR' ? 2 : curDigits(currency); return (n || 0).toLocaleString(currency === 'INR' ? 'en-IN' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) }
/** The same bill in rupees, which is what GST returns and books are kept in. */
export function inRupees(d: Pick<InvoiceDoc, 'currency' | 'rate'>, t: Pick<InvoiceSum, 'taxable' | 'cgst' | 'sgst' | 'igst' | 'tcs' | 'total'>) { const f = isForeign(d.currency) ? d.rate || 0 : 1, x = (n: number) => r2(n * f); return { taxable: x(t.taxable), cgst: x(t.cgst), sgst: x(t.sgst), igst: x(t.igst), tcs: x(t.tcs), total: x(t.total) } }

/** India's financial year, April to March, as 2627 for 2026-27. */
export function finYear(date: string) { const [y, m] = date.split('-').map(Number), a = m >= 4 ? y : y - 1; return `${String(a).slice(2)}${String(a + 1).slice(2)}` }
/** Invoice numbers may not be longer than 16 characters, so the prefix is kept to four. */
export function seriesOf(kind: InvoiceKind, prefix: string, date: string) { return `${(prefix || 'INV').replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'INV'}/${{ proforma: 'PI', tax: '', credit: 'CN' }[kind]}${finYear(date)}/` }

/** A website with its own GSTIN bills in its own name. Every other website bills through the company. */
export function sellerOf(b: Brand, s: Settings): InvoiceDoc['seller'] {
  const own = !!b.gstin, gstin = b.gstin || s.gstin || ''
  return { name: b.legal_name || (own ? b.name : s.legal_name || s.company_name), address: (own ? b.address : s.address) || b.address || s.address || '', state: gstin.slice(0, 2) || s.state || '', gstin, phone: b.phone, email: b.email }
}
/** Codes for single services. Packages and activities use the code in Settings. */
const SAC: Partial<Record<Kind, string>> = { flights: '998551', hotels: '998552', cabs: '996601', visa: '998559' }
/** What was sold, in words an accountant can match to the booking. */
export function billLabel(dest: string, kind: Kind = 'package') { const d = dest.trim(); return ({ package: `${d || 'Holiday'} tour package`, flights: `Air tickets${d ? `, ${d}` : ''}`, hotels: `Hotel booking${d ? `, ${d}` : ''}`, cabs: `Cab hire${d ? `, ${d}` : ''}`, activities: `Tickets and activities${d ? `, ${d}` : ''}`, visa: `${d ? `${d} visa` : 'Visa'} assistance` })[kind] }
const cents = (n: number, pct: number) => r2(n / (1 + pct / 100))
export function newInvoice(b: Booking, brand: Brand, s: Settings, kind: InvoiceKind, trip?: ItineraryDoc | null, was?: InvoiceDoc): InvoiceDoc {
  const seller = sellerOf(brand, s), tcs = trip?.international && trip.tcs_pct ? trip.tcs_pct : 0
  const when = b.start_date ? [fmtDate(b.start_date), b.end_date && fmtDate(b.end_date)].filter(Boolean).join(' to ') : ''
  return {
    seller, buyer: was?.buyer || { name: b.customer, address: '', state: isForeign(b.currency) ? ABROAD : '', gstin: '', phone: b.phone, email: b.email || '' },
    currency: b.currency || 'INR', rate: was?.rate || b.fx || 1,
    // The booking total is what the guest pays, tax included, so tax is worked out backwards from it.
    lines: [{ id: uid(), label: billLabel(b.destination, trip?.kind), detail: trip ? [lengthText(trip), pax(trip.adults, trip.children)].filter(Boolean).join(', ') : '', sac: SAC[trip?.kind || 'package'] || s.sac || '998555', qty: 1, rate: cents(b.total, tcs) }],
    discount: 0, gst_mode: seller.gstin ? 'included' : 'none', gst_pct: trip?.gst_pct || s.gst_pct, tcs_pct: tcs, trip: [b.destination, when].filter(Boolean).join(', '), note: s.invoice_note || '', due_on: '', received: kind === 'credit' ? 0 : b.paid, show_pay: b.paid < b.total, against: '', against_date: '',
  }
}
export function invoiceProblem(kind: InvoiceKind, d: InvoiceDoc): string {
  if (!d.seller.name.trim()) return 'Add your legal name in Admin, Settings first.'
  if (!d.buyer.name.trim()) return 'Add the name of the person or company you are billing.'
  if (!d.lines.length || d.lines.some((l) => !l.label.trim())) return 'Give every line a description.'
  if (invoiceSum(d).total <= 0) return 'The total must be more than zero.'
  if (isForeign(d.currency) && !(d.rate > 0)) return 'Add the exchange rate, so the tax can be shown in rupees.'
  if (d.buyer.gstin) { const p = gstinProblem(d.buyer.gstin); if (p) return `Buyer: ${p}`; if (d.buyer.state && d.buyer.state !== d.buyer.gstin.slice(0, 2)) return 'The buyer’s state does not match their GSTIN.' }
  if (d.gst_mode !== 'none' && !d.seller.gstin) return 'GST can be charged only with a GSTIN. Add yours in Admin, Settings, or choose No GST.'
  if (kind === 'credit' && !d.against.trim()) return 'A credit note needs the number of the invoice it corrects.'
  return ''
}
