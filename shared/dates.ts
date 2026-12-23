export type Order = 'dmy' | 'mdy'
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
export const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
export const monthNo = (s: string) => MON.indexOf(s.slice(0, 3).toLowerCase()) + 1
export const iso = (y: number, m: number, d: number) => { const x = new Date(Date.UTC(y, m - 1, d)); return y >= 1990 && y <= 2100 && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : null }
const year = (s: string) => s.length === 2 ? 2000 + +s : +s

/** 04/05/2026 is ambiguous. One date in the column with a part above 12 settles it; otherwise day comes first, as in India. */
export function dateOrder(values: unknown[]): Order {
  for (const v of values) { const m = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/.exec(String(v ?? '')); if (m && +m[1] > 12) return 'dmy'; if (m && +m[2] > 12) return 'mdy' }
  return 'dmy'
}
/** A calendar date as YYYY-MM-DD, or null when the text is not one exact day. */
export function readDate(v: unknown, order: Order = 'dmy'): string | null {
  if (v instanceof Date) return isNaN(+v) ? null : v.toISOString().slice(0, 10)
  const s = String(v ?? '').trim(); if (!s) return null
  if (/^\d{5}(\.\d+)?$/.test(s) && +s > 32000 && +s < 73000) return new Date(Math.round((Math.floor(+s) - 25569) * 864e5)).toISOString().slice(0, 10) // Excel's day number
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s); if (m) return iso(+m[1], +m[2], +m[3])
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/.exec(s); if (m) return order === 'mdy' ? iso(year(m[3]), +m[1], +m[2]) : iso(year(m[3]), +m[2], +m[1])
  m = new RegExp(`(?:^|\\s)(\\d{1,2})(?:st|nd|rd|th)?[\\s,/-]*(?:of\\s+)?${MONTH}[a-z]*[\\s,.'/-]*(\\d{4}|\\d{2})(?!\\d)`, 'i').exec(s); if (m) return iso(year(m[3]), monthNo(m[2]), +m[1])
  m = new RegExp(`(?:^|\\s)${MONTH}[a-z]*[\\s,.-]+(\\d{1,2})(?:st|nd|rd|th)?[\\s,]+(\\d{4})`, 'i').exec(s); if (m) return iso(+m[3], monthNo(m[1]), +m[2])
  return null
}
/** The moment a lead came in, as an ISO time. Times without a zone are read as Indian time. */
export function readMoment(v: unknown, order: Order = 'dmy'): string | null {
  // Excel keeps wall-clock time without a zone.
  if (v instanceof Date) return isNaN(+v) ? null : new Date(+v - 5.5 * 3600e3).toISOString()
  const s = String(v ?? '').trim(); if (!s) return null
  if (/^\d{13}$/.test(s)) return new Date(+s).toISOString()
  if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(s)) { const x = new Date(s.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')); return isNaN(+x) ? null : x.toISOString() }
  const d = readDate(s, order); if (!d) return null
  const t = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?m\.?)?/i.exec(s); let h = t ? +t[1] : 12; if (t?.[4]) h = (h % 12) + (/^p/i.test(t[4]) ? 12 : 0)
  const x = new Date(`${d}T${String(h).padStart(2, '0')}:${t?.[2] || '00'}:${t?.[3] || '00'}+05:30`); return isNaN(+x) ? null : x.toISOString()
}
/** Rupees from "1.5 lakh", "₹85,000/-", "50k" or "80000-100000" (the first figure). */
export function readMoney(v: unknown): number | null {
  if (typeof v === 'number') return v >= 0 ? v : null
  const m = /(\d[\d,]*(?:\.\d+)?)\s*(crores?|cr\b|lakhs?|lacs?|l\b|k\b|thousand)?/i.exec(String(v ?? '')); if (!m) return null
  const u = (m[2] || '').toLowerCase(), n = parseFloat(m[1].replace(/,/g, '')) * (/^cr/.test(u) ? 1e7 : /^l/.test(u) ? 1e5 : /^(k|t)/.test(u) ? 1e3 : 1)
  return Number.isFinite(n) && n <= 1e10 ? Math.round(n * 100) / 100 : null
}
