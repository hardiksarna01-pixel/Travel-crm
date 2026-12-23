const A = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const B = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const two = (n: number) => (n < 20 ? A[n] : B[Math.floor(n / 10)] + (n % 10 ? '-' + A[n % 10] : ''))
/** Rupees in words with lakh and crore, for receipts. */
export function rupeesInWords(n: number): string {
  n = Math.round(n); if (!n) return 'Zero rupees only'
  const out: string[] = []
  const put = (d: number, w: string) => { const x = Math.floor(n / d); if (x) { out.push(x > 99 ? rupeesInWords(x).replace(/ rupees only$/, '').toLowerCase() : two(x), w); n %= d } }
  put(1e7, 'crore'); put(1e5, 'lakh'); put(1e3, 'thousand'); put(100, 'hundred')
  if (n) out.push(...(out.length ? ['and'] : []), two(n))
  const s = out.join(' '); return s[0].toUpperCase() + s.slice(1) + ' rupees only'
}
