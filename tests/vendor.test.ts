import { describe, expect, it } from 'vitest'
import { blankOffer, datesIn, duration, matchOffers, priceIn, readOffer, readSheet, readText, sameOffer, similarOffer, splitOffers, type Offer } from '../shared/vendor'
import { areaOf, mainArea, sameArea, searchAreas } from '../shared/places'

const T = '2026-12-23'
const BALI = `🌴✨ *BALI FIXED DEPARTURE 2027* ✨🌴
*06 Nights / 07 Days*
✈️ Ex Delhi by Vietjet, 20 kg baggage

📅 *Departure Dates*
Jan : 12, 19, 26
Feb : 09, 16 & 23

💰 *Rs. 54,999/- per person on twin sharing*
Triple sharing : 52,999/-
Child with bed - 45,999
CNB : ₹39,999/-
Single supplement 14,000/-

✅ *Inclusions*
• Return airfare from Delhi
• 4N Kuta + 2N Ubud
• Daily breakfast
❌ *Exclusions*
- GST 5% and TCS
- Visa on arrival USD 35

*Itinerary*
Day 1: Arrival in Bali
Meet our driver at Denpasar airport and check in.
Overnight at Kuta
Day 2 - Nusa Penida tour (B, L)
• Kelingking Beach
• Broken Beach
Minimum 15 pax

Regards
Rahul Sethi
Sunrise Holidays
+91 98111 22333
rahul@sunrise.example`

describe('reading vendor messages', () => {
  it('reads a fixed departure blast in full', () => {
    const [b] = readText(BALI, 'Pasted text', T); expect(b.offers.length).toBe(1); expect(b.sender).toEqual({ name: 'Sunrise Holidays', phone: '+91 98111 22333', email: 'rahul@sunrise.example' })
    const o = b.offers[0]
    expect(o).toMatchObject({ kind: 'package', tour: 'group', destination: 'Bali', nights: 6, price: 54999, currency: 'INR', unit: 'person', from: 'Delhi', min: 15 }); expect(o.title).toBe('Bali Fixed Departure')
    expect(o.departures.map((d) => d.date)).toEqual(['2027-01-12', '2027-01-19', '2027-01-26', '2027-02-09', '2027-02-16', '2027-02-23'])
    expect(o.rates).toEqual([{ label: 'Triple sharing', amount: 52999 }, { label: 'Child with bed', amount: 45999 }, { label: 'CNB', amount: 39999 }, { label: 'Single supplement', amount: 14000 }].map((r) => ({ ...r, label: expect.stringMatching(new RegExp(r.label, 'i')) })))
    expect(o.inclusions).toEqual(['Return airfare from Delhi', '4N Kuta + 2N Ubud', 'Daily breakfast']); expect(o.exclusions).toEqual(['GST 5% and TCS', 'Visa on arrival USD 35'])
    expect(o.days.map((d) => d.title)).toEqual(['Arrival in Bali', 'Nusa Penida tour']); expect(o.days[0].city).toBe('Kuta'); expect(o.days[1]).toMatchObject({ activities: ['Kelingking Beach', 'Broken Beach'], meals: { b: true, l: true, d: false } })
  })
  it('splits a rate list into one package for each line', () => {
    const [b] = readText('Dubai B2B rates\nDubai 4N/5D with safari - Rs 28,500 pp\nDubai 5N/6D with Abu Dhabi - Rs 33,900 pp\nBali 5N/6D - 31000/- net\nAll rates valid till 31 March 2027', 'x', T)
    expect(b.offers.map((o) => [o.destination, o.nights, o.price, o.valid_to])).toEqual([['Dubai', 4, 28500, '2027-03-31'], ['Dubai', 5, 33900, '2027-03-31'], ['Bali', 5, 31000, '2027-03-31']])
  })
  it('splits several full packages in one message', () => {
    const t = `KASHMIR DELIGHT\n5 Nights / 6 Days\n2N Srinagar, 2N Pahalgam, 1N Gulmarg\n3 Star : 18,500/-\n4 Star : 24,900/-\nInclusions: Hotel, breakfast and dinner, private cab\n\n==========\n\nKERALA BACKWATERS\n4 Nights / 5 Days\nPrice: ₹16,999 per person\nHotels:\nMunnar - Tea Valley Resort 4 star\nAlleppey - Deluxe houseboat`
    const [b] = readText(t, 'x', T); expect(b.offers.map((o) => [o.title, o.nights, o.price])).toEqual([['Kashmir Delight', 5, 18500], ['Kerala Backwaters', 4, 16999]])
    expect(b.offers[0].hotels.map((h) => [h.city, h.nights])).toEqual([['Srinagar', 2], ['Pahalgam', 2], ['Gulmarg', 1]]); expect(b.offers[0].rates).toEqual([{ label: '4 Star', amount: 24900 }]); expect(b.offers[0].inclusions).toEqual(['Hotel', 'Breakfast and dinner', 'Private cab'])
    expect(b.offers[1].hotels[0]).toMatchObject({ city: 'Munnar', name: 'Tea Valley Resort', stars: 4 })
  })
  it('reads an exported WhatsApp chat, one vendor for each sender', () => {
    const chat = `12/12/26, 10:22 am - Messages and calls are end-to-end encrypted.\n12/12/26, 10:23 am - Amit Himalayan DMC: Manali Volvo package\n3N/4D\nRs 7,999 per person\nDaily departures ex Delhi\n12/12/26, 11:02 am - +91 98200 11111: Good morning\n13/12/26, 9:15 am - +91 98200 11111: Vietnam 5N/6D land only\nUSD 285 per person twin sharing\nValid till 30/04/2027`
    const b = readText(chat, 'chat', T); expect(b.map((x) => [x.sender.name, x.sender.phone])).toEqual([['Amit Himalayan DMC', ''], ['', '+91 98200 11111']])
    expect(b[0].offers[0]).toMatchObject({ destination: 'Himachal', nights: 3, price: 7999 }); expect(b[1].offers[0]).toMatchObject({ destination: 'Vietnam', price: 285, currency: 'USD', valid_to: '2027-04-30' })
  })
  it('reads single service rates', () => {
    expect(readOffer('Hotel Pine View, Shimla\nDeluxe room Rs 3,800 per room per night with breakfast\nValid till 31 March 2027', T)).toMatchObject({ kind: 'hotels', unit: 'night', price: 3800, destination: 'Himachal', title: 'Hotel Pine View, Shimla', valid_to: '2027-03-31' })
    expect(readOffer('Innova cab Delhi to Corbett\nRs 9,500 per cab one way', T)).toMatchObject({ kind: 'cabs', unit: 'vehicle', price: 9500, destination: 'Jim Corbett' })
  })
  it('reads departures with their own seats and prices', () => {
    const o = readOffer('Europe Group Tour 9N/10D\nDeparture dates\n15 Apr 2027 - 12 seats left - 1,89,000/-\n06 May 2027 - Sold out\n20 May 2027 - 1,99,000/- - 20 seats', T)
    expect(o.departures.map((d) => [d.date, d.seats, d.price])).toEqual([['2027-04-15', 12, 189000], ['2027-05-06', 0, null], ['2027-05-20', 20, 199000]])
  })
  it('leaves chatter alone', () => { expect(readText('Hi team, happy Diwali! Please share your requirements.', 'x', T)).toEqual([]) })
  it('keeps the parts right', () => {
    for (const [s, n] of [['06 Nights / 07 Days', 6], ['5N/6D', 5], ['7 days 6 nights', 6], ['3 Nights 4 Days', 3], ['4N Kuta', null], ['24 hours', null]] as const) expect(duration(s), s).toBe(n)
    for (const [s, a, c] of [['Rs. 54,999/-', 54999, 'INR'], ['@ 1.25 lakh', 125000, 'INR'], ['USD 285 pp', 285, 'USD'], ['31000/- net', 31000, 'INR'], ['Starting 45k per person', 45000, 'INR'], ['AED 1,250', 1250, 'AED']] as const) expect(priceIn(s), s).toMatchObject({ amount: a, currency: c })
    for (const s of ['January 2027', '4N Kuta + 2N Ubud', '20 kg baggage', 'Call 98111 22333']) expect(priceIn(s), s).toBeNull()
    expect(datesIn('12, 19 & 26 Jan 2027', T)).toEqual(['2027-01-12', '2027-01-19', '2027-01-26']); expect(datesIn('28 Dec, 4 Jan, 11th Jan', T)).toEqual(['2026-12-28', '2027-01-04', '2027-01-11']); expect(datesIn('Mar: 5, 12 Apr: 2, 9', T)).toEqual(['2027-03-05', '2027-03-12', '2027-04-02', '2027-04-09'])
  })
  it('knows places, not departure cities', () => { expect(areaOf('Ex Mumbai, Goa 3N')?.area).toBe('Goa'); expect(sameArea('Munnar and Alleppey', 'Kerala')).toBe(true); expect(sameArea('Bali', 'Dubai')).toBe(false); expect(areaOf('a female tour leader')).toBeUndefined() })
  it('keeps European countries apart but lets a Europe tour match them', () => {
    expect(sameArea('Italy', 'Barcelona and Madrid')).toBe(false); expect(sameArea('Rome', 'Venice')).toBe(true); expect(sameArea('Europe', 'Greece')).toBe(true)
    expect(sameArea('Switzerland', 'Europe Paris and Swiss')).toBe(true); expect(sameArea('Greece', 'Europe Paris and Swiss')).toBe(false); expect(mainArea('Paris and Swiss 6N')).toBe('Europe'); expect(mainArea('Best of Italy, Rome and Venice')).toBe('Italy'); expect(searchAreas('Rome')).toContain('Europe'); expect(searchAreas('Goa')).toEqual(['Goa'])
  })
  it('splits nothing that belongs together', () => { expect(splitOffers(BALI).length).toBe(1); expect(splitOffers('Goa 3N/4D\n\nEnjoy 3 nights 4 days in Goa\nRs 9,999/-').length).toBe(1) })
})
describe('reading rate sheets', () => {
  it('merges rows that differ only by date', () => {
    const [b] = readSheet([['Sunrise Holidays FD chart'], ['Destination', 'Package', 'Duration', 'Dep Date', 'Seats', 'Net Rate (INR)', 'CWB'], ['Vietnam', 'Vietnam Highlights', '6N/7D', new Date('2027-02-10T00:00:00Z'), 12, 62000, 55000], ['Vietnam', 'Vietnam Highlights', '6N/7D', '24-02-2027', 8, '64,000', 55000], ['', '', '', '', '', '', ''], ['Baku', 'Baku Winter', '4N/5D', '14 Feb 2027', '', 48500, '']], 'fd', T)
    expect(b.offers.length).toBe(2); expect(b.offers[0]).toMatchObject({ destination: 'Vietnam', nights: 6, price: 62000, tour: 'group' }); expect(b.offers[0].departures.map((d) => [d.date, d.seats, d.price])).toEqual([['2027-02-10', 12, 62000], ['2027-02-24', 8, 64000]]); expect(b.offers[1]).toMatchObject({ destination: 'Azerbaijan', price: 48500 })
  })
  it('reads hotel contracts and several vendors in one sheet', () => {
    const b = readSheet([['Vendor', 'City', 'Hotel', 'Category', 'Rate per night', 'Valid from', 'Valid to'], ['Hill DMC', 'Manali', 'Snow Crest', '4 star', 4200, '01/01/2027', '31/03/2027'], ['Sea DMC', 'Goa', 'Palm Bay', '5 star', 7800, '', '']], 'h', T)
    expect(b.map((x) => x.sender.name)).toEqual(['Hill DMC', 'Sea DMC']); expect(b[0].offers[0]).toMatchObject({ kind: 'hotels', unit: 'night', title: 'Snow Crest', price: 4200, valid_from: '2027-01-01', valid_to: '2027-03-31', hotels: [{ name: 'Snow Crest', city: 'Manali', stars: 4, nights: 0 }] })
  })
})
describe('what we already have', () => {
  const mk = (p: Partial<Offer>): Offer => ({ ...blankOffer(), id: Math.random().toString(36), vendor_id: 'v', active: true, created_at: `${T}T00:00:00Z`, updated_at: `${T}T00:00:00Z`, destination: 'Bali', title: 'Bali Fixed Departure', nights: 6, price: 54999, ...p })
  const dep = (date: string, seats: number | null = 10) => ({ id: date, date, seats, price: null, note: '' })
  it('ranks by dates, nights, price and freshness, and says why', () => {
    const m = matchOffers({ kind: 'package', destination: 'Ubud, Bali', nights: 6, date: '2027-01-20', pax: 2, budget: 150000 }, [mk({ title: 'Expired', valid_to: '2026-10-01', price: 40000 }), mk({ departures: [dep('2027-01-19'), dep('2027-02-16')] }), mk({ nights: 4, price: 30000 }), mk({ destination: 'Dubai', title: 'Dubai' }), mk({ title: 'Left', departures: [dep('2026-12-01')] })], {}, T)
    expect(m.length).toBe(4); expect(m[0].departure?.date).toBe('2027-01-19'); expect(m[0].why).toContain('Leaves 19 Jan 2027, 10 seats'); expect(m[0].why).toContain('6 nights, as asked'); expect(m[0].why).toContain('Within budget'); expect(m.at(-1)!.warn.join()).toMatch(/expired|have left/)
  })
  it('tells the same product from a rival one', () => { const a = mk({}); expect(sameOffer(a, mk({ title: 'Romantic Bali' }))).toBe(false); expect(sameOffer(a, mk({ title: 'BALI Fixed Departures Jan 2027' }))).toBe(true); expect(sameOffer(a, mk({ title: 'Bali Fixed Departure Special' }))).toBe(true); expect(sameOffer(a, mk({ nights: 5 }))).toBe(false); expect(similarOffer(a, mk({ nights: 5, title: 'Island Escape' }))).toBe(true) })
})

describe('who sent it and what the rate is for', () => {
  it('keeps the chat name of a firm over a line that ends in tour', () => {
    const b = readText('[12/12/26, 10:15:22 AM] Rakesh Bali DMC: Bali land package\n5 Nights / 6 Days\nUSD 310 per person\nNusa Penida tour', 'chat', '2026-12-20')
    expect(b[0].sender.name).toBe('Rakesh Bali DMC')
  })
  it('finds a phone number at the top of a flyer', () => {
    const t = ['Skyline Destinations LLP', 'Mob: 98200 11223   Email: ops@skyline.example', 'Thailand fixed departure', '5 Nights / 6 Days', 'Rs 46,900 per person', ...Array(12).fill('Breakfast at the hotel')].join('\n')
    expect(readText(t, 'x', '2026-12-20')[0].sender).toMatchObject({ name: 'Skyline Destinations LLP', phone: '98200 11223' })
  })
  it('reads a jeep price as one vehicle', () => { expect(readOffer('Corbett jeep safari, up to 6 guests\nRs 6,800 per jeep').unit).toBe('vehicle') })
  it('keeps two room types of one hotel apart', () => {
    const [b] = readSheet([['Hotel', 'City', 'Room type', 'Meal plan', 'Rate per night'], ['Pine Crest', 'Manali', 'Deluxe', 'MAP', 3800], ['Pine Crest', 'Manali', 'Suite', 'MAP', 6100]], 'x', '2026-12-20')
    expect(b.offers.map((o) => o.title)).toEqual(['Pine Crest, Deluxe, with breakfast and dinner', 'Pine Crest, Suite, with breakfast and dinner']); expect(sameOffer(b.offers[0], b.offers[1])).toBe(false)
  })
})
