import { curDigits, curSign, roundTo } from './currency'

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
/** An amount as people write it: "₹1,84,500", "$2,150", "AED 7,900.50". Decimals show only when there are some. */
export function money(n: number | null | undefined, currency = 'INR'): string {
  if (currency === 'INR') return `₹${inr.format(Math.round(n || 0))}`
  const x = roundTo(n || 0, currency), d = Number.isInteger(x) ? 0 : curDigits(currency)
  return `${x < 0 ? '-' : ''}${curSign(currency)}${Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`
}
/** "$2,150, about ₹1.9 L" for lists where rupees matter. */
export const moneyBoth = (n: number, currency = 'INR', rate = 1) => (currency === 'INR' ? money(n) : `${money(n, currency)}${rate ? `, about ${money(n * rate)}` : ''}`)
export function moneyShort(n: number) {
  const a = Math.abs(n), f = (x: number) => String(+x.toFixed(x < 10 ? 2 : 1))
  if (a >= 1e7) return `₹${f(n / 1e7)} Cr`
  if (a >= 1e5) return `₹${f(n / 1e5)} L`
  if (a >= 1e4) return `₹${f(n / 1e3)}K`
  return money(n)
}
export const num = (n: number) => inr.format(n)

const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const W = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** Calendar dates are 'YYYY-MM-DD' strings and never shift with time zone. */
export function parseDate(d: string) { const [y, m, dd] = d.slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd)) }
export function addDays(d: string, n: number) { const x = parseDate(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
export function fmtDate(d?: string | null, opts: { weekday?: boolean; year?: boolean } = {}) {
  if (!d) return ''
  const x = parseDate(d); if (isNaN(+x)) return ''
  return `${opts.weekday ? W[x.getUTCDay()] + ', ' : ''}${x.getUTCDate()} ${M[x.getUTCMonth()]}${opts.year === false ? '' : ' ' + x.getUTCFullYear()}`
}
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
export const pax = (a: number, c: number) => plural(a, 'adult') + (c ? `, ${plural(c, 'child', 'children')}` : '')

/** Digits with country code; bare 10-digit numbers are treated as Indian mobiles. */
export function phoneDigits(p: string) {
  let d = (p || '').replace(/\D/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  return d.length === 10 ? '91' + d : d
}
export const uid = () => {
  const b = new Uint8Array(12); globalThis.crypto.getRandomValues(b)
  return Array.from(b, (x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join('')
}
export const lines = (s: string) => (s || '').split('\n').map((x) => x.trim()).filter(Boolean)
/** Today's date in India, wherever the code runs. */
export const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10)
