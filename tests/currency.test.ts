import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../server/app'
import { connectLocal, type Db } from '../server/db'
import { combine } from '../shared/combine'
import { currencyForPhone, currencyIn, inCurrency, reprice, roundTo } from '../shared/currency'
import { buildFromDestination } from '../shared/destinations'
import { money, todayIST } from '../shared/format'
import { inRupees, invoiceProblem, invoiceSum, newInvoice, paise } from '../shared/invoice'
import { newPay, payIn, payProblem } from '../shared/pay'
import { quoteTotal, sellIn } from '../shared/pricing'
import { DEFAULT_SETTINGS } from '../shared/types'
import { waItinerary, waPayment } from '../shared/whatsapp'
import { amountInWords } from '../shared/words'

const S = { ...DEFAULT_SETTINGS, fx: { USD: 86, GBP: 110 }, fx_in: { USD: 84 } }
const plan = (key = 'goa', adult = 42000) => { const d = buildFromDestination(key, 4, {}, S); d.options[0].adult = adult; d.international = false; d.gst_mode = 'none'; return d }

describe('writing and reading amounts', () => {
  it('writes each currency the way its guests do', () => {
    expect(money(123456)).toBe('₹1,23,456'); expect(money(123456.5, 'USD')).toBe('$123,456.50'); expect(money(1200, 'GBP')).toBe('£1,200'); expect(money(1200, 'AED')).toMatch(/^AED\s1,200$/); expect(money(1500000, 'IDR')).toMatch(/^IDR\s1,500,000$/)
    expect(paise(1234.5, 'EUR')).toBe('1,234.50'); expect(roundTo(10.126, 'USD')).toBe(10.13); expect(roundTo(10.4, 'JPY')).toBe(10); expect(roundTo(1.0005, 'KWD')).toBe(1.001)
  })
  it('puts amounts in words', () => { expect(amountInWords(1250.5, 'USD')).toBe('US dollar: one thousand two hundred and fifty and 50/100 only'); expect(amountInWords(150000)).toBe('One lakh fifty thousand rupees only') })
  it('knows a currency from a phone number', () => { for (const [p, c] of [['+44 7700 900123', 'GBP'], ['+1 415 555 0100', 'USD'], ['+971 00 123 4567', 'AED'], ['0044 7700 900123', 'GBP'], ['11001 43210', 'INR'], ['+91 11001 43210', 'INR'], ['01100143210', 'INR'], ['', 'INR']]) expect(currencyForPhone(p), p).toBe(c) })
  it('knows a currency from words, and is not fooled by place names', () => { for (const [t, c] of [['USD 4,000', 'USD'], ['4000 dollars', 'USD'], ['£2k', 'GBP'], ['S$900', 'SGD'], ['Rs 50000', 'INR'], ['Amritsar 3 nights', ''], ['5000 dirhams', 'AED']]) expect(currencyIn(t), t).toBe(c) })
})

describe('quotes in another currency', () => {
  it('converts every price and rounds up', () => {
    const d = plan(); d.group = { code: '', min: 0, leader: '', pickup: '', rates: [{ id: 'r', label: 'Child', amount: 21000 }], departures: [{ id: 'a', date: '2027-04-01', seats: 10, price: 84000 }] }
    const x = inCurrency(d, 'USD', S); expect(x).toMatchObject({ currency: 'USD', rate: 84 }); expect(x.options[0].adult).toBe(500); expect(x.group!.rates[0].amount).toBe(250); expect(x.group!.departures[0].price).toBe(1000)
    expect(quoteTotal(x)).toBe(1000); expect(reprice(d, 'USD', 84, false).options[0].adult).toBe(42000); expect(inCurrency(plan('goa', 42001), 'USD', S).options[0].adult).toBe(501)
  })
  it('stays in rupees when no rate is known, and keeps prices when only the rate moves', () => { expect(inCurrency(plan(), 'EUR', S).currency).toBe('INR'); const x = inCurrency(plan(), 'USD', S); expect(reprice(x, 'USD', 90).options[0].adult).toBe(500) })
  it('sells rupee costs at the right foreign price', () => { const c = { items: [{ id: 'a', label: 'Land', amount: 70000 }], markup_pct: 20 }; expect(sellIn(c, { currency: 'USD', rate: 84 })).toBe(1000); expect(sellIn(c, { currency: 'INR', rate: 1 })).toBe(84000); expect(sellIn(c, { currency: 'USD', rate: 0 })).toBe(0) })
  it('brings mixed quotes to one currency and says so', () => {
    const { doc, checks } = combine([{ doc: inCurrency(plan(), 'USD', S) }, { doc: plan('kerala', 8400) }], inCurrency(plan(), 'USD', S))
    expect(doc.currency).toBe('USD'); expect(quoteTotal(doc)).toBe(1200); expect(checks.join(' ')).toMatch(/USD|dollar/i)
  })
  it('never shows a rupee sign in the guest’s message', () => { const t = waItinerary(inCurrency(plan(), 'USD', S), { name: 'X', phone: '', domain: '' }, 'price', { lang: 'en', emoji: true }); expect(t).toContain('$1,000'); expect(t).not.toContain('₹') })
})

describe('ways to pay from abroad', () => {
  const bank = { ...newPay('bank', 'b'), label: 'HDFC', holder: 'T', account: '50200012345678', ifsc: 'HDFC0001234' }, swift = { ...bank, id: 's', label: 'Wire', swift: 'HDFCINBB' }, upi = { ...newPay('upi', 'u'), upi: 'a@hdfcbank' }, link = { ...newPay('link', 'l'), url: 'https://x.example/pay' }, usd = { ...swift, id: 'd', abroad: true }
  it('leaves out what a foreign guest cannot use', () => { expect(payIn([bank, swift, upi, link, usd], 'GBP').map((m) => m.id)).toEqual(['s', 'l', 'd']); expect(payIn([bank, swift, upi, link, usd]).map((m) => m.id)).toEqual(['b', 's', 'u', 'l']) })
  it('checks IBAN digits', () => { const x = { ...newPay('bank', 'i'), label: 'ENBD', holder: 'T', account: '', ifsc: '' }; expect(payProblem({ ...x, iban: 'AE070331234567890123456' })).toBe(''); expect(payProblem({ ...x, iban: 'AE070331234567890123457' })).toMatch(/IBAN/) })
  it('reminds in the booking’s currency without UPI', () => { const t = waPayment({ customer: 'Meera', destination: 'Goa', total: 1000, paid: 250.5, schedule: [], currency: 'USD' } as any, { name: 'X', phone: '' }, { lang: 'en', emoji: false, pay: [upi, swift] }); expect(t).toContain('$749.50'); expect(t).toContain('HDFCINBB'); expect(t).not.toMatch(/₹|a@hdfc/) })
})

describe('invoices in another currency', () => {
  const bk = { customer: 'Meera', phone: '', email: '', destination: 'Goa', total: 1050.75, paid: 0, currency: 'USD', fx: 84 } as any, brand = { name: 'B', phone: '', email: '', gstin: '07ABCDE1234F1Z2', address: '' } as any
  it('keeps cents, works out rupee tax and needs a rate', () => {
    const d = newInvoice(bk, brand, S, 'tax'), t = invoiceSum(d); expect(d).toMatchObject({ currency: 'USD', rate: 84, gst_mode: 'included' }); expect(t.total).toBe(1050.75); expect(t.round).toBe(0); expect(t.igst).toBeCloseTo(50.04, 2)
    const r = inRupees(d, t); expect(r.total).toBeCloseTo(88263, 0); expect(r.taxable + r.igst + r.cgst + r.sgst).toBeCloseTo(r.total, 0); expect(invoiceProblem('tax', d)).toBe(''); expect(invoiceProblem('tax', { ...d, rate: 0 })).toMatch(/exchange rate/)
  })
})

describe('foreign bookings in the books', () => {
  let db: Db, app: ReturnType<typeof createApp>, cookie = '', brand = ''
  const call = async (method: string, path: string, data?: unknown) => { const r = await app.request('/api' + path, { method, body: data === undefined ? undefined : JSON.stringify(data), headers: { 'x-crm': '1', 'content-type': 'application/json', cookie } }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, body: await r.json() as any } }
  beforeAll(async () => { db = await connectLocal(); app = createApp(async () => db); await call('POST', '/setup', { company: 'T', name: 'Boss', email: 'boss@example.com', password: 'boss-pass-1' }); brand = (await call('GET', '/boot')).body.brands[0].id })
  afterEach(() => { vi.unstubAllGlobals() })
  it('counts leads, bookings and payments in rupees', async () => {
    const lead = (await call('POST', '/leads', { brand_id: brand, name: 'Meera Thompson', phone: '+44 7700 900123', destination: 'Goa', budget: 1500, currency: 'GBP' })).body; expect(lead).toMatchObject({ budget: 1500, currency: 'GBP' })
    const it = (await call('POST', '/itineraries', { brand_id: brand, lead_id: lead.id, theme: 'essential', doc: { ...inCurrency(plan('goa', 55000), 'GBP', S), customer: 'Meera' } })).body; expect(it).toMatchObject({ total: 1000, currency: 'GBP' })
    await call('POST', `/itineraries/${it.id}/sent`, { channel: 'WhatsApp' }); expect((await call('GET', `/leads/${lead.id}`)).body.lead.value).toBe(110000)
    const base = { brand_id: brand, lead_id: lead.id, itinerary_id: it.id, customer: 'Meera', total: 1000, currency: 'GBP', schedule: [{ id: 'a', label: 'All', amount: 1000, due: todayIST() }] }
    expect((await call('POST', '/bookings', { ...base, fx: 0 })).status).toBe(400)
    const bk = (await call('POST', '/bookings', { ...base, fx: 110, cost: 80000 })).body; expect(bk).toMatchObject({ currency: 'GBP', fx: 110, total: 1000 })
    await call('POST', `/bookings/${bk.id}/payments`, { amount: 400.5, inr: 43500, mode: 'Bank transfer', paid_at: todayIST() })
    expect((await call('GET', `/bookings/${bk.id}`)).body.payments[0]).toMatchObject({ amount: 400.5, inr: 43500 })
    expect((await call('GET', `/leads/${lead.id}`)).body.lead).toMatchObject({ state: 'part', due: Math.round(599.5 * 110) })
    const d = (await call('GET', '/dashboard')).body; expect(d.booked.value).toBe(110000); expect(d.booked.margin).toBe(30000); expect(d.due.value).toBe(65945)
    await call('POST', `/bookings/${bk.id}/payments`, { amount: 599.5, mode: 'Bank transfer', paid_at: todayIST() }); expect((await call('GET', `/leads/${lead.id}`)).body.lead.state).toBe('paid')
    expect((await call('GET', '/leads/states')).body.states.find((s: any) => s.k === 'paid').amount).toBe(43500 + 65945)
  })
  it('gets today’s rates, says so when it cannot, and saves both columns', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') })); expect((await call('GET', '/vendors/rates/today')).status).toBe(502)
    const f = vi.fn(async () => new Response(JSON.stringify({ result: 'success', time_last_update_unix: 1798000000, rates: { INR: 1, USD: 0.0125, GBP: 0.01 } }))); vi.stubGlobal('fetch', f)
    expect((await call('GET', '/vendors/rates/today')).body.rates).toEqual({ USD: 80, GBP: 100 }); await call('GET', '/vendors/rates/today'); expect(f).toHaveBeenCalledTimes(1)
    expect((await call('PUT', '/vendors/rates', { fx: { USD: 82, XXX: 5 }, fx_in: { USD: 78.5 } })).status).toBe(200); expect((await call('GET', '/boot')).body.settings).toMatchObject({ fx: { USD: 82 }, fx_in: { USD: 78.5 }, fx_on: todayIST() })
  })
})
