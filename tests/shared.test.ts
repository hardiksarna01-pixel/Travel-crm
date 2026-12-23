import { DEFAULT_EMAILS, emailHtml, emailIn, fillEmail, SAMPLE_FACTS } from '../shared/email'
import { gstinProblem } from '../shared/invoice'
import { describe, expect, it } from 'vitest'
import { daySceneFor } from '../src/art/match'
import { buildFromDestination, DESTINATIONS } from '../shared/destinations'
import { newPay, payFor, payProblem, upiLink } from '../shared/pay'
import { coverRef, dayPics, photoCredits, PHOTOS } from '../shared/photos'
import { DEFAULT_SETTINGS } from '../shared/types'
import { combine } from '../shared/combine'
import { isBrochure, KIND_KEYS, lengthText, serviceFrom, span } from '../shared/kinds'
import { departurePrice, priceOption, quoteTotal } from '../shared/pricing'
import { newQuote } from '../shared/services'
import { waFormats, waItinerary, waPayment } from '../shared/whatsapp'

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
    expect(JSON.stringify(dayPics(d)[1])).toContain('media1'); expect(photoCredits(d).map((c) => c.text)).toContain('Someone (CC BY 4.0)')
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

describe('quote types', () => {
  const quote = (k: any, x: object = {}) => Object.assign(newQuote(k, { destination: 'Dubai', from: 'Delhi', start_date: '2027-03-01', nights: 3, picks: ['Dune bashing'] }, {}, DEFAULT_SETTINGS), x), opt = (x: object) => [{ id: 'o', name: 'Standard', adult: 0, child: 0, total: 0, hotels: [], ...x }], sum = (d: any) => quoteTotal(d)
  it('reads what a guest needs from their message', () => {
    for (const [t, k] of [['Need Delhi to Dubai flights', 'flights'], ['hotel in Goa for 3 nights', 'hotels'], ['taxi from Chandigarh', 'cabs'], ['Dubai visa fees?', 'visa'], ['jeep safari booking', 'activities'], ['flight and hotel for Bali', 'package'], ['honeymoon in Kerala', 'package'], ['', 'package']]) expect(serviceFrom(t), t).toBe(k)
  })
  it('works out dates from what is in the quote', () => {
    expect(span(quote('hotels'))).toEqual({ start: '2027-03-01', end: '2027-03-04', nights: 3 }); expect(lengthText(quote('hotels'))).toBe('3 nights'); expect(lengthText(quote('visa'))).toBe('')
    const f = quote('flights'); f.flights[1].date = '2027-03-08'; expect(span(f).end).toBe('2027-03-08'); const c = quote('cabs'); c.cabs[0].days = 5; expect(span(c).end).toBe('2027-03-05')
  })
  it('writes a clean WhatsApp message for every type', () => {
    for (const k of KIND_KEYS) for (const lang of ['en', 'hinglish'] as const) { const d = k === 'package' ? build('dubai') : quote(k); d.options[0].adult = d.options[0].total = 9000; for (const f of waFormats(d)) { const t = waItinerary(d, { name: 'Site', phone: '1' } as any, f.key, { lang, emoji: true, agent: 'R', link: '' } as any); expect(t, `${k} ${f.key}`).not.toMatch(/undefined|NaN|null|0N|\(\)|, ,|\n{3}/); if (k !== 'package') expect(t).not.toMatch(/package|trip plan/i) } }
  })
  it('keeps every rupee when quotes are combined', () => {
    const p = build('dubai'); Object.assign(p, { start_date: '2027-03-01', customer: 'Asha', adults: 2, children: 1 }); Object.assign(p.options[0], { adult: 50000, child: 30000 }); const f = quote('flights', { options: opt({ adult: 20000, child: 20000 }), adults: 1 }), h = quote('hotels', { options: opt({ total: 45000, hotels: [{ id: 'h', city: p.days[0].city, name: 'Rove Downtown', stars: 3, nights: 5, room: '', meal: '' }] }), adults: 2, children: 1 })
    const { doc, checks } = combine([{ doc: f }, { doc: p }, { doc: h }], build('goa'))
    expect(doc.title).toBe(p.title); expect(doc.customer).toBe('Asha'); expect(doc.options[0].lines!.reduce((s, l) => s + l.amount, 0)).toBeGreaterThanOrEqual(130000 + 60000 + 45000 - 1); expect(doc.options[0].hotels.some((x) => x.name === 'Rove Downtown')).toBe(true); expect(doc.international).toBe(true)
    expect(doc.days[0].transfer).toMatch(/Delhi to Dubai/); expect(doc.exclusions.some((x) => /^flight|^air ?fare/i.test(x))).toBe(false); expect(checks.join()).not.toMatch(/no price/); expect(sum(doc)).toBe(priceOption(doc, doc.options[0]).total)
  })
  it('joins two packages on the day they meet', () => { const a = build('dubai'), b = build('goa'), { doc } = combine([{ doc: a }, { doc: b }], build('goa')); expect(doc.days).toHaveLength(a.days.length + b.days.length - 1); expect(new Set(doc.days.map((d) => d.id)).size).toBe(doc.days.length) })
  it('prices a group brochure for one person', () => {
    const d = build('kashmir'); Object.assign(d, { tour: 'group', gst_mode: 'none', adults: 4, group: { code: 'K', min: 0, leader: '', pickup: '', rates: [], departures: [{ id: 'a', date: '2027-04-01', seats: 10, price: 0 }, { id: 'b', date: '2027-05-01', seats: 10, price: 26000 }] } }); d.options[0].adult = 20000; d.international = false
    expect(isBrochure(d)).toBe(true); expect(sum(d)).toBe(20000); expect(departurePrice(d, d.group!.departures[1])).toBe(26000); d.customer = 'Asha'; expect(sum(d)).toBe(80000)
  })
})
