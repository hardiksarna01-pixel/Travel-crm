import { DEFAULT_EMAILS, emailHtml, emailIn, fillEmail, SAMPLE_FACTS } from '../shared/email'
import { gstinProblem } from '../shared/invoice'
import { describe, expect, it } from 'vitest'
import { daySceneFor } from '../src/art/match'
import { buildFromDestination, DESTINATIONS } from '../shared/destinations'
import { newPay, payFor, payProblem, upiLink } from '../shared/pay'
import { coverRef, dayPics, photoCredits, PHOTOS } from '../shared/photos'
import { DEFAULT_SETTINGS } from '../shared/types'
import { waPayment } from '../shared/whatsapp'

const build = (key: string) => buildFromDestination(key, DESTINATIONS.find((d) => d.key === key)!.nights, {}, DEFAULT_SETTINGS)

describe('payment options', () => {
  const bank = { ...newPay('bank', 'b1'), label: 'HDFC', holder: 'Test Travels', account: '50200012345678', ifsc: 'HDFC0001234' }, upi = { ...newPay('upi', 'u1'), upi: 'test@hdfcbank' }, off = { ...newPay('other', 'o1'), label: 'Cash', on: false }
  it('catches details that would lose money', () => {
    expect(payProblem(bank)).toBe(''); expect(payProblem({ ...bank, ifsc: 'HDFC1234' })).toMatch(/IFSC/); expect(payProblem({ ...bank, ifsc: '' })).toMatch(/SWIFT/); expect(payProblem({ ...bank, account: '12' })).toMatch(/number/)
    expect(payProblem(upi)).toBe(''); expect(payProblem({ ...upi, upi: 'test' })).toMatch(/name@bank/); expect(payProblem({ ...newPay('link', 'l'), url: 'javascript:alert(1)' })).toMatch(/https/)
  })
  it('shows every active option unless a website picks some', () => {
    expect(payFor([bank, upi, off], []).map((m) => m.id)).toEqual(['b1', 'u1']); expect(payFor([bank, upi, off], ['u1', 'o1']).map((m) => m.id)).toEqual(['u1'])
  })
  it('builds a UPI link with the amount', () => expect(upiLink('a@b', 'Test & Co', 1500, 'T-1')).toBe('upi://pay?pa=a%40b&pn=Test%20%26%20Co&cu=INR&am=1500&tn=T-1'))
  it('puts the chosen options in a reminder', () => {
    const t = waPayment({ customer: 'Asha', destination: 'Goa', total: 100, paid: 0, schedule: [] } as any, { name: 'X', phone: '' }, { lang: 'hinglish', emoji: false, agent: 'R', pay: [bank, upi] })
    expect(t).toContain('50200012345678'); expect(t).toContain('IFSC: HDFC0001234'); expect(t).toContain('test@hdfcbank')
  })
})
describe('pictures', () => {
  it('does not put a tiger in the desert', () => {
    expect(daySceneFor({ title: 'Desert safari with BBQ dinner', city: 'Dubai', activities: [] }, 'dubai')).toBe('dubai'); expect(daySceneFor({ title: 'Morning jeep safari', city: 'Jim Corbett', activities: [] }, 'dubai')).toBe('jungle')
  })
  it('lets staff replace or remove the picture of an activity', () => {
    const d = build('dubai'), a = d.days[1].activities[0]; d.days[1].pics = { [a]: 'media1' }; d.credits = { media1: 'Someone (CC BY 4.0)' }
    expect(JSON.stringify(dayPics(d)[1])).toContain('media1'); expect(photoCredits(d)).toContain('Someone (CC BY 4.0)')
    d.days[1].pics = { [a]: '' }; expect(JSON.stringify(dayPics(d)[1])).not.toContain('media1'); expect(JSON.stringify(dayPics(d)[1])).toContain(a)
  })
  it('keeps to illustrations when asked', () => { const d = build('goa'); d.pictures = 'art'; expect(coverRef(d)).toBeNull(); expect(dayPics(d).every((x) => !x.main && !x.cards.length)).toBe(true) })
  it('has unique photos, each with its credit', () => { expect(new Set(PHOTOS.map((p) => p.id)).size).toBe(PHOTOS.length); for (const p of PHOTOS) { expect(p.by && p.lic && p.url, p.id).toBeTruthy(); expect(p.lic, p.id).not.toMatch(/\b(NC|ND)\b/) } })
})

describe('emails', () => {
  it('drops lines whose detail is missing and escapes guest text', () => {
    const parts = { brand: { name: 'Dubai Holidays', color: '#A9442D', accent: '#2E6143', domain: 'dubaiholidays.co.in', phone: '', whatsapp: '', email: '', address: '', logo_id: null, pay: [] } as any, origin: 'https://crm.example', facts: SAMPLE_FACTS }
    for (const t of DEFAULT_EMAILS) for (const l of ['en', 'hinglish'] as const) {
      const w = emailIn(t, l), full = fillEmail(w.body, { ...SAMPLE_FACTS, website: 'X', agent: 'Y', agent_phone: '1' }), bare = fillEmail(w.body, { guest: 'Ravi', website: 'X', agent: 'Y' })
      expect(full + bare + fillEmail(w.subject, {}, true)).not.toMatch(/\{\w+\}/); expect(fillEmail(w.subject, {}, true).trim()).not.toBe('')
      expect(emailHtml(fillEmail(w.subject, SAMPLE_FACTS, true), full, parts)).not.toMatch(/\{\w+\}|undefined|NaN/)
    }
    expect(emailHtml('x', 'Hi <script>alert(1)</script>', parts)).not.toContain('<script>')
  })
  it('checks GSTINs', () => { expect(gstinProblem('07ABCDE1234F1Z2')).toBe(''); expect(gstinProblem('07ABCDE1234F1Z0')).not.toBe(''); expect(gstinProblem('99ABCDE1234F1Z5')).not.toBe('') })
})
