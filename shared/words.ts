import { curDigits, curName } from './currency'

const A = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const B = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const two = (n: number) => (n < 20 ? A[n] : B[Math.floor(n / 10)] + (n % 10 ? '-' + A[n % 10] : ''))
const C = ['', ' thousand', ' million', ' billion']
/** Amounts in other currencies, in thousands and millions. Small change is written as a fraction. */
export function amountInWords(n: number, currency = 'INR'): string {
  if (currency === 'INR') return rupeesInWords(n)
  const dp = curDigits(currency), f = 10 ** dp, all = Math.round(Math.abs(n) * f); let w = Math.floor(all / f); const cents = all % f, parts: string[] = []
  for (let i = 0; w; i++, w = Math.floor(w / 1000)) { const x = w % 1000; if (x) parts.unshift([x > 99 ? `${A[Math.floor(x / 100)]} hundred` : '', x % 100 ? two(x % 100) : ''].filter(Boolean).join(' and ') + C[i]) }
  return `${curName(currency)}: ${parts.join(' ') || 'zero'}${cents ? ` and ${String(cents).padStart(dp, '0')}/${f}` : ''} only`
}
/** Rupees in words with lakh and crore, for receipts. */
export function rupeesInWords(n: number): string {
  n = Math.round(n); if (!n) return 'Zero rupees only'
  const out: string[] = []
  const put = (d: number, w: string) => { const x = Math.floor(n / d); if (x) { out.push(x > 99 ? rupeesInWords(x).replace(/ rupees only$/, '').toLowerCase() : two(x), w); n %= d } }
  put(1e7, 'crore'); put(1e5, 'lakh'); put(1e3, 'thousand'); put(100, 'hundred')
  if (n) out.push(...(out.length ? ['and'] : []), two(n))
  const s = out.join(' '); return s[0].toUpperCase() + s.slice(1) + ' rupees only'
}
