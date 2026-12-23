import type { ID } from './types'

export type PayKind = 'bank' | 'upi' | 'link' | 'other'
export interface PayMethod {
  id: ID; kind: PayKind; label: string; on: boolean
  holder: string; bank: string; branch: string; account: string; type: string; ifsc: string; swift: string
  upi: string; url: string; note: string
  /** For accounts abroad. */ iban?: string; /** Shown only to guests who pay in a foreign currency. */ abroad?: boolean
}
export const PAY_KINDS: { key: PayKind; name: string; blurb: string }[] = [
  { key: 'bank', name: 'Bank account', blurb: 'NEFT, RTGS, IMPS or a transfer from abroad' },
  { key: 'upi', name: 'UPI ID', blurb: 'Adds a QR code to itineraries and reminders' },
  { key: 'link', name: 'Payment link', blurb: 'Razorpay, PayU, Cashfree, PayPal or any other page for cards and EMI' },
  { key: 'other', name: 'Something else', blurb: 'Cash at the office, cheque, forex and so on' },
]
export const newPay = (kind: PayKind, id: string): PayMethod => ({ id, kind, label: '', on: true, holder: '', bank: '', branch: '', account: '', type: kind === 'bank' ? 'Current account' : '', ifsc: '', swift: '', upi: '', url: '', note: '', iban: '', abroad: false })
/** The options one website shows. No ticks on a website means it uses all of them. */
export const payFor = (all: PayMethod[] | undefined, ids: ID[] | undefined) => (all || []).filter((m) => m.on && (!ids?.length || ids.includes(m.id)))
/** The options that work for this currency. UPI and domestic-only accounts cannot take money from abroad. */
export const payIn = (l: PayMethod[] | undefined, currency = 'INR') => (l || []).filter((m) => (currency === 'INR' ? !m.abroad : m.kind !== 'upi' && (m.kind !== 'bank' || !!m.swift || !!m.iban)))
export const payName = (m: PayMethod) => m.label || (m.kind === 'bank' ? m.bank : m.kind === 'upi' ? 'UPI' : m.kind === 'link' ? 'Pay online' : 'Other')
export const payRows = (m: PayMethod): [string, string][] => ((m.kind === 'bank'
  ? [['Account name', m.holder], ['Account number', m.account], ['IBAN', m.iban || ''], ['Type', m.type], ['IFSC', m.ifsc], ['Bank', [m.bank, m.branch].filter(Boolean).join(', ')], ['SWIFT', m.swift]]
  : m.kind === 'upi' ? [['UPI ID', m.upi], ['Name', m.holder]] : []) as [string, string][]).filter(([, v]) => v)
export const upiLink = (id: string, name: string, amount?: number, note?: string) => `upi://pay?pa=${encodeURIComponent(id)}&pn=${encodeURIComponent(name)}&cu=INR${amount ? `&am=${amount}` : ''}${note ? `&tn=${encodeURIComponent(note)}` : ''}`
/** What the guest types or taps, as plain lines for WhatsApp. */
export function payText(m: PayMethod, bold: (s: string) => string) {
  if (m.kind === 'upi') return [`${bold('UPI')}: ${m.upi}`]
  if (m.kind === 'link') return [`${bold(payName(m))}: ${m.url}`, ...(m.note ? [m.note] : [])]
  if (m.kind === 'bank') return [bold(payName(m)), ...payRows(m).map(([k, v]) => `${k}: ${v}`)]
  return [bold(payName(m)), ...(m.note ? [m.note] : [])]
}
/** An IBAN carries its own check digits. */
function ibanOk(v: string) { const s = v.replace(/\s/g, '').toUpperCase(); if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false; let r = 0; for (const c of s.slice(4) + s.slice(0, 4)) for (const d of String(parseInt(c, 36))) r = (r * 10 + +d) % 97; return r === 1 }
/** Common slips that send money to the wrong place. */
export function payProblem(m: PayMethod): string {
  if (m.kind === 'bank') {
    if (!m.holder.trim() || (!m.account.trim() && !m.iban)) return 'Add the account name and number.'
    if (m.account && !/^[A-Za-z0-9 -]{6,34}$/.test(m.account.trim())) return 'Check the account number.'
    if (m.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(m.ifsc)) return 'An IFSC has 11 characters, like HDFC0001234.'
    if (m.iban && !ibanOk(m.iban)) return 'This IBAN has a typing mistake.'
    if (m.swift && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(m.swift.replace(/\s/g, '').toUpperCase())) return 'A SWIFT code has 8 or 11 characters, like HDFCINBB.'
    if (!m.ifsc && !m.swift && !m.iban) return 'Add the IFSC, or a SWIFT code or IBAN for an account abroad.'
  }
  if (m.kind === 'upi' && !/^[\w.-]{2,}@[a-zA-Z][\w.-]+$/.test(m.upi)) return 'A UPI ID looks like name@bank.'
  if (m.kind === 'link' && !/^https:\/\/[^\s]+\.[^\s]+$/.test(m.url)) return 'Paste a full link that starts with https://'
  if (m.kind === 'other' && !m.label.trim()) return 'Give it a name guests will understand.'
  return ''
}
