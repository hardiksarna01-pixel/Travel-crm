import type { ItineraryDoc, Settings } from './types'

/** [code, name, how it is written before an amount, decimals, phone country codes of people who usually use it] */
const LIST: [string, string, string, number, string?][] = [
  ['INR', 'Indian rupee', '₹', 0, '91'], ['USD', 'US dollar', '$', 2, '1'], ['EUR', 'Euro', '€', 2, '49 33 39 34 31 32 353 351 43 30 358'], ['GBP', 'British pound', '£', 2, '44'],
  ['AED', 'UAE dirham', '', 2, '971'], ['SAR', 'Saudi riyal', '', 2, '966'], ['QAR', 'Qatari riyal', '', 2, '974'], ['KWD', 'Kuwaiti dinar', '', 3, '965'], ['OMR', 'Omani rial', '', 3, '968'], ['BHD', 'Bahraini dinar', '', 3, '973'],
  ['SGD', 'Singapore dollar', 'S$', 2, '65'], ['MYR', 'Malaysian ringgit', '', 2, '60'], ['THB', 'Thai baht', '', 2, '66'], ['IDR', 'Indonesian rupiah', '', 0, '62'], ['VND', 'Vietnamese dong', '', 0, '84'], ['HKD', 'Hong Kong dollar', 'HK$', 2, '852'],
  ['JPY', 'Japanese yen', '', 0, '81'], ['KRW', 'South Korean won', '', 0, '82'], ['CNY', 'Chinese yuan', '', 2, '86'], ['AUD', 'Australian dollar', 'A$', 2, '61'], ['NZD', 'New Zealand dollar', 'NZ$', 2, '64'], ['CAD', 'Canadian dollar', 'C$', 2],
  ['CHF', 'Swiss franc', '', 2, '41'], ['ZAR', 'South African rand', '', 2, '27'], ['KES', 'Kenyan shilling', '', 2, '254'], ['MUR', 'Mauritian rupee', '', 2, '230'], ['NPR', 'Nepalese rupee', '', 2, '977'], ['LKR', 'Sri Lankan rupee', '', 2, '94'],
]
export const CURRENCIES = LIST.map((c) => c[0])
const BY = new Map(LIST.map((c) => [c[0], c]))
export const isForeign = (c?: string): c is string => !!c && c !== 'INR'
export const curName = (c: string) => BY.get(c)?.[1] || c
/** What stands before an amount: a sign where it is clear, otherwise the code. */
export const curSign = (c = 'INR') => { const x = BY.get(c)?.[2]; return x || `${c} ` }
export const curDigits = (c = 'INR') => BY.get(c)?.[3] ?? 2
/** Rounds to the smallest amount this currency is billed in. Rupees are always whole. */
export const roundTo = (n: number, c = 'INR') => { const f = 10 ** curDigits(c); return Math.round((n + Math.sign(n) * 1e-9) * f) / f }
/** A tidy price after conversion: whole units, and round thousands where one unit is worth very little. */
export const tidy = (n: number, c = 'INR') => (n <= 0 ? 0 : c === 'IDR' || c === 'VND' ? Math.ceil(n / 1000) * 1000 : n < 20 ? roundTo(n, c) : Math.ceil(n - 1e-6))

type Rates = Pick<Settings, 'fx' | 'fx_in'>
/** Rupees we count for one unit a guest pays. Falls back to the rate used for vendors. 0 when nobody has set one. */
export const rateFor = (c: string | undefined, s: Rates) => (isForeign(c) ? s.fx_in?.[c] || s.fx?.[c] || 0 : 1)
/** Two amounts that are the same once small rounding is ignored. */
export const same = (a: number, b: number) => Math.abs(a - b) < 0.005
/** Rupee value, in whole rupees. */
export const rupees = (n: number, rate = 1) => Math.round((n || 0) * rate)

/** The same quote in another currency. Every price already entered is converted and rounded up to a tidy figure. */
export function reprice(doc: ItineraryDoc, currency: string, rate: number, convert = true): ItineraryDoc {
  if (currency === doc.currency && rate === doc.rate) return doc
  const f = convert && currency !== doc.currency && doc.rate && rate ? doc.rate / rate : 1, x = (n: number) => (f === 1 ? n || 0 : tidy((n || 0) * f, currency))
  return {
    ...doc, currency, rate, discount: x(doc.discount), options: doc.options.map((o) => ({ ...o, adult: x(o.adult), child: x(o.child), total: x(o.total), lines: o.lines?.map((l) => ({ ...l, amount: x(l.amount) })) })),
    group: doc.group && { ...doc.group, rates: doc.group.rates.map((r) => ({ ...r, amount: x(r.amount) })), departures: doc.group.departures.map((d) => ({ ...d, price: x(d.price) })) },
  }
}
/** Puts a new quote in the guest's own currency. Stays as it is when no exchange rate has been set. */
export function inCurrency(doc: ItineraryDoc, currency: string | undefined, s: Rates): ItineraryDoc {
  const to = currency || 'INR', rate = rateFor(to, s); return to === doc.currency || !rate ? doc : reprice(doc, to, rate)
}
/** The currency a guest most likely pays in, from the country code of their phone number. */
export function currencyForPhone(phone: string): string {
  const raw = (phone || '').trim(), d = raw.replace(/\D/g, '').replace(/^00/, ''); if (!/^(\+|00)/.test(raw) && d.length < 11) return 'INR'
  let best = '', cur = ''; for (const [c, , , , codes] of LIST) for (const p of (codes || '').split(' ')) if (p && d.startsWith(p) && p.length > best.length) { best = p; cur = c }
  return cur || 'INR'
}
/** Finds a currency in text such as "USD 4,000", "4000 dollars" or "£2k". */
export function currencyIn(s: string): string {
  const t = s || ''; for (const [c, , sign] of LIST) if (new RegExp(`(^|[^a-z])${c}(?![a-z])`, 'i').test(t) || (sign.length > 1 && t.includes(sign))) return c
  if (/₹|\brs\b|\brupees?\b/i.test(t)) return 'INR'; if (/€|\beuros?\b/i.test(t)) return 'EUR'; if (/£|\bpounds?\b|\bquid\b/i.test(t)) return 'GBP'; if (/\bdirhams?\b|\bdhs?\b/i.test(t)) return 'AED'; if (/\$|\bdollars?\b/i.test(t)) return 'USD'
  return ''
}
