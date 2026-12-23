import { describe, expect, it } from 'vitest'
import { bookingSteps, DEFAULT_PLANS, DEFAULT_TEXTS, fieldsIn, fillText, missingIn, suggestText, TEXT_FIELDS, type Facts } from '../shared/followup'
import { ageOn, nameList, passportProblem, payables, sixMonths } from '../shared/people'
import type { Booking } from '../shared/types'

const steps = DEFAULT_PLANS.find((p) => p.id === 'booking')!.steps, today = '2027-01-10'
const booking = { currency: 'INR', start_date: '2027-02-10', end_date: '2027-02-15', total: 100, paid: 30, schedule: [{ id: 'a', label: 'Advance', amount: 30, due: '2027-01-05' }, { id: 'b', label: 'Balance', amount: 70, due: '2027-02-01' }] }
const facts = (p: Partial<Facts>): Facts => ({ lead: { id: 'l', name: 'Ravi Shah', phone: '', email: '', destination: 'Bali', brand_id: 'b', status: 'quoted', travel_date: null }, booking: null, it: null, ...p })
const it1 = { currency: 'INR', id: 'i', title: '', destination: 'Bali', total: 1, status: 'sent', share_token: null, view_count: 0, valid_till: '2027-01-20', start_date: null }
const bk = (p: object) => ({ ...booking, id: 'k', ref: 1, customer: '', phone: '', email: '', destination: '', brand_id: 'b', status: 'confirmed', itinerary_id: null, ...p })

describe('messages', () => {
  it('uses only details the app can fill in, and every plan step has a message', () => {
    const known = TEXT_FIELDS.map(([k]) => k)
    for (const t of DEFAULT_TEXTS) { for (const s of [t.en, t.hi]) for (const f of fieldsIn(s)) expect(known, `${t.id} ${f}`).toContain(f); expect(fieldsIn(t.hi).sort(), t.id).toEqual(fieldsIn(t.en).sort()) }
    for (const p of DEFAULT_PLANS) for (const s of p.steps) expect(DEFAULT_TEXTS.some((t) => t.id === s.text), s.id).toBe(true)
  })
  it('still reads well without a name or a destination', () => {
    for (const t of DEFAULT_TEXTS) for (const [s, hi] of [[t.en, false], [t.hi, true]] as const) {
      const all = Object.fromEntries(TEXT_FIELDS.map(([k]) => [k, 'X'])), x = fillText(s, { ...all, guest: '', destination: '' }, hi)
      expect(x, t.id).not.toMatch(/[{}]|undefined| ,|your your|\bthe your| ji,|  /); expect(x[0]).toMatch(/[A-Z0-9]/)
    }
    expect(fillText('Hi {guest}, your {destination} plan', {})).toBe('Hi, your plan')
  })
  it('says what is missing', () => { expect(missingIn('Pay {due_amount} by {due_date}, {guest}', { due_date: 'x' })).toEqual(['due_amount']) })
  it('follows what the guest did', () => {
    expect(suggestText(facts({ it: it1 }), 'seen', today)).toBe('seen')
    expect(suggestText(facts({ it: { ...it1, view_count: 2 } }), 'seen', today)).toBe('opened')
    expect(suggestText(facts({ it: { ...it1, valid_till: '2027-01-01' } }), 'hold', today)).toBe('seen')
    expect(suggestText(facts({ it: { ...it1, status: 'accepted' } }), '', today)).toBe('advance')
    expect(suggestText(facts({ booking: bk({ paid: 0 }) }), '', today)).toBe('advance')
    expect(suggestText(facts({ booking: bk({}) }), '', today)).toBe('docs')
    expect(suggestText(facts({ booking: bk({}) }), '', '2027-01-29')).toBe('due')
    expect(suggestText(facts({ booking: bk({}) }), 'due', '2027-02-03')).toBe('late')
    expect(suggestText(facts({ booking: bk({ paid: 100 }) }), '', '2027-02-12')).toBe('during')
    expect(suggestText(facts({ booking: bk({ paid: 100 }) }), '', '2027-02-16')).toBe('feedback')
  })
})
describe('booking reminders', () => {
  it('reminds only about money still open and days still to come', () => {
    expect(bookingSteps(booking, steps, today).map((x) => [x.key, x.day])).toEqual([['b3', '2027-01-27'], ['b1:b', '2027-01-29'], ['b2:b', '2027-02-02'], ['b4', '2027-02-09'], ['b5', '2027-02-11'], ['b6', '2027-02-16'], ['b7', '2028-01-11']])
    expect(bookingSteps({ ...booking, paid: 100 }, steps, today).some((x) => x.step.from === 'due')).toBe(false)
  })
  it('catches up when a trip is booked late', () => {
    const x = bookingSteps({ ...booking, start_date: '2027-01-12', end_date: '2027-01-14', schedule: [] }, steps, today)
    expect(x.find((y) => y.key === 'b3')?.day).toBe(today)
    expect(bookingSteps({ ...booking, start_date: '2026-06-01', end_date: '2026-06-04', schedule: [] }, steps, today).map((y) => y.key)).toEqual(['b7'])
  })
})
describe('travellers and vendor payments', () => {
  it('checks passports against the travel date', () => {
    const t = { id: '1', name: 'A', born: '2016-02-11', passport: 'P1', expires: '2027-08-09', note: '', ok: false }
    expect(ageOn(t.born, '2027-02-10')).toBe(10); expect(ageOn(t.born, '2027-02-11')).toBe(11); expect(sixMonths('2026-08-31')).toBe('2027-02-28')
    expect(passportProblem(t, '2027-02-10', true)).toMatch(/6 months/); expect(passportProblem({ ...t, expires: '2027-08-10' }, '2027-02-10', true)).toBe('')
    expect(passportProblem({ ...t, passport: '', expires: '' }, '2027-02-10', false)).toBe(''); expect(passportProblem({ ...t, expires: '2027-02-01' }, '2027-02-10', true)).toMatch(/before the trip/)
    expect(nameList({ start_date: '2027-02-10', travellers: [t, { ...t, name: ' ' }] })).toBe('1. A (10 yrs)')
  })
  it('lists unpaid vendor bills by date', () => {
    const bill = (id: string, due: string, paid_on = '') => ({ id, vendor: 'V', item: '', amount: 5, due, paid_on, ref: '' })
    const l = payables([{ status: 'confirmed', bills: [bill('late', '2027-01-01'), bill('none', ''), bill('paid', '2027-01-01', '2027-01-01'), bill('soon', '2027-01-12')] }, { status: 'cancelled', bills: [bill('x', '2027-01-01')] }] as unknown as Booking[], today)
    expect(l.map((x) => [x.bill.id, x.late, x.soon])).toEqual([['late', true, false], ['soon', false, true], ['none', false, false]])
  })
})
