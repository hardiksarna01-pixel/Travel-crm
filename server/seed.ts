import { DEFAULT_PLANS } from '../shared/followup'
import { planBooking } from './follow'
import type { Q } from './db'
import { insert } from './db'
import { token } from './auth'
import { DEFAULT_ROLES, DEFAULT_SETTINGS, type Brand, type Settings } from '../shared/types'
import { buildFromDestination, findDestination } from '../shared/destinations'
import { DEFAULT_FORMS, readAnswers } from '../shared/feedback'
import { invoiceSum, newInvoice } from '../shared/invoice'
import { inCurrency, rupees } from '../shared/currency'
import { quoteTotal, worth } from '../shared/pricing'
import { offerRow, offerSchema } from './vendors'
import { readOffer } from '../shared/vendor'
import { addDays, fmtDate, phoneDigits, todayIST, uid } from '../shared/format'
import { newQuote } from '../shared/services'
import type { ItineraryDoc, Kind } from '../shared/types'

const PAY = '30% to confirm the booking\n50% at least 21 days before travel\nBalance at least 7 days before travel'
const CANCEL = '30 days or more before travel: 25% of the total cost\n15 to 29 days: 50%\n7 to 14 days: 75%\nLess than 7 days or no-show: 100%\nFlight, visa and safari permit charges are not refundable'

export const PALETTE: [string, string][] = [['#8A1F55', '#F2A21B'], ['#0B7A75', '#F2B33D'], ['#B4441C', '#EFC050'], ['#2F6B3A', '#E9A23B'], ['#1F5FA8', '#F5B23C'], ['#9A3A6B', '#F1B04C'], ['#A3421F', '#7FB7A3'], ['#3E6E8E', '#EFA94A']]

export function brandData(over: Partial<Brand> = {}) {
  return {
    tagline: '', color: '#8A1F55', accent: '#F2A21B', logo_id: null, scene: 'voyage', theme: 'essential', phone: '', whatsapp: '', email: '', address: '', gstin: '', legal_name: '', review_url: '', pay_ids: [],
    quote_prefix: 'TD', payment_terms: PAY, cancellation: CANCEL, terms: '', assign_mode: 'round_robin', assign_user_ids: [], ...over,
  }
}
export const slugify = (s: string) => s.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'site'

/** Turns 'www.goa-holidays.co.in' into a readable starting name; staff can rename it. */
export function nameFromDomain(d: string) {
  const host = d.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/:]/)[0].split('.')[0]
  return host.replace(/(holidays?|tours?|travels?|trips?|safaris?|packages?|vacations?|deals?|resorts?|hotels?)/g, ' $1').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase())
}

export async function seedBase(q: Q) {
  for (const r of DEFAULT_ROLES) await q.query('INSERT INTO roles (key,name,description,permissions,system) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [r.key, r.name, r.description, JSON.stringify(r.permissions), r.system])
  await q.query('INSERT INTO settings (id,data) VALUES (1,$1) ON CONFLICT DO NOTHING', [JSON.stringify(DEFAULT_SETTINGS)])
  const list: [string, string, string, Partial<Brand>][] = [
    ['travdeals', 'TravDeals', 'www.travdeals.in', { quote_prefix: 'TD', scene: 'voyage', theme: 'signature', color: '#039179', accent: '#1A4A8E', phone: '+91 98112 02030', whatsapp: '+91 98112 02030', email: 'support@travdeals.in', address: 'Delhi 110034' }],
    ['dubaiholidays', 'Dubai Holidays', 'www.dubaiholidays.co.in', { quote_prefix: 'DH', color: '#A9442D', accent: '#2E6143', scene: 'dubai', theme: 'signature', phone: '+91 99109 57738', whatsapp: '+91 99109 57738', email: 'support@travdeals.in', address: '121, 1st floor, MP Mall, Pitampura, New Delhi 110034' }],
    ['corbetsafari', 'Corbet Safari', 'corbetsafari.com', { quote_prefix: 'CS', color: '#1D5D35', accent: '#F97015', scene: 'jungle', theme: 'wilderness', phone: '+91 99109 57738', whatsapp: '+91 99109 57738', email: 'info@corbetsafari.com', address: 'Ranikhet Road, Ramnagar, Uttarakhand 244715' }],
  ]
  // One second apart, so the parent website stays first in every list.
  for (const [i, [slug, name, domain, d]] of list.entries()) await q.query(`INSERT INTO brands (id,slug,name,domain,data,capture_key,created_at) VALUES ($1,$2,$3,$4,$5,$6,now() + $7 * interval '1 second') ON CONFLICT DO NOTHING`, [uid(), slug, name, domain, JSON.stringify(brandData(d)), token(12), i])
}

/* ---------- sample data: clearly fictional, removable in one click ---------- */
function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 } }

export async function loadSample(q: Q, adminId: string) {
  const r = rng(42), pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)]
  const brands = (await q.query('SELECT * FROM brands WHERE active ORDER BY created_at, slug LIMIT 8')).rows.map((b) => ({ ...b.data, ...b })) as any[]
  const settings = (await q.query('SELECT data FROM settings')).rows[0].data as Settings
  const owners = [adminId]
  for (const [n, role] of [['Riya (sample)', 'agent'], ['Kabir (sample)', 'agent'], ['Meher (sample)', 'manager']] as const) {
    const id = uid(); owners.push(id)
    // The stored hash is not a valid scrypt value, so nobody can sign in as a sample user.
    await insert(q, 'users', { id, name: n, email: `${id}@sample.invalid`, pass_hash: 'sample', role, all_brands: true, monthly_target: 1500000, is_sample: true })
  }
  const names = ['Aarav Mehta', 'Diya Kapoor', 'Rohan Iyer', 'Sneha Kulkarni', 'Vikram Chauhan', 'Ananya Bose', 'Imran Qureshi', 'Priya Nair', 'Harpreet Gill', 'Neha Agarwal', 'Karan Malhotra', 'Fatima Sheikh', 'Siddharth Rao', 'Pooja Bhatt', 'Arjun Reddy', 'Tanvi Joshi', 'Joseph Mathew', 'Ishita Sen', 'Manish Gupta', 'Zoya Khan', 'Rahul Verma', 'Kavya Menon', 'Nikhil Jain', 'Simran Kaur']
  const cities = ['Delhi', 'Mumbai', 'Pune', 'Bengaluru', 'Lucknow', 'Ahmedabad', 'Kolkata', 'Jaipur', 'Hyderabad', 'Chandigarh']
  const general = ['Kerala', 'Kashmir', 'Rajasthan', 'Bali', 'Goa', 'Andaman', 'Singapore', 'Shimla and Manali', 'Thailand', 'Maldives']
  const price: Record<string, number> = { Dubai: 62000, 'Jim Corbett': 14500, Kerala: 24000, Kashmir: 23500, Rajasthan: 26000, Bali: 58000, Goa: 13500, Andaman: 31000, Singapore: 71000, 'Shimla and Manali': 16500, Thailand: 39000, Maldives: 98000 }
  const now = Date.now(), DAY = 864e5
  const camps: any[] = []
  for (const b of brands.slice(0, 4)) for (const p of ['Google Ads', 'Meta Ads']) {
    const utm = `${b.slug}-${p === 'Google Ads' ? 'search' : 'reels'}-winter`
    camps.push(await insert(q, 'campaigns', { id: uid(), brand_id: b.id, name: `${b.name} winter ${p === 'Google Ads' ? 'search' : 'reels'}`, utm_campaign: utm, platform: p, spend: 18000 + Math.round(r() * 40) * 1000, start_date: addDays(todayIST(), -60), is_sample: true }))
  }
  const done: any[] = []
  for (let i = 0; i < 84; i++) {
    const b = pick([...brands, brands[0], brands[1] || brands[0]]), age = Math.floor(r() ** 1.3 * 60), created = new Date(now - age * DAY - r() * DAY * 0.8)
    const dest = b.scene === 'dubai' ? 'Dubai' : b.scene === 'jungle' ? 'Jim Corbett' : pick(general)
    const x = r(), status = age < 2 ? pick(['new', 'new', 'contacted']) : x < .12 ? 'new' : x < .32 ? 'contacted' : x < .5 ? 'quoted' : x < .62 ? 'negotiation' : x < .82 ? 'won' : 'lost'
    const adults = pick([2, 2, 2, 3, 4, 6]), children = pick([0, 0, 1, 2]), owner = status === 'new' && r() < .4 ? null : pick(owners)
    const camp = r() < .6 ? pick(camps.filter((c) => c.brand_id === b.id)) : null
    const phone = `+91 90000 ${String(10000 + i * 37).slice(-5)}`, value = Math.round((price[dest] * (adults + children * .6) * (0.85 + r() * .4)) / 500) * 500
    // Older bookings have already travelled, so they can have feedback and an invoice.
    const ahead = 6 + Math.floor(r() * 90), back = status === 'won' && age > 20, travel = addDays(todayIST(), back ? -Math.round(age / 2) - 3 : ahead), id = uid(), last = new Date(Math.min(now, +created + r() * age * DAY * .8))
    const nm = names[i % names.length]
    const d = findDestination(dest)!, touched = status !== 'new'
    await insert(q, 'leads', { id, brand_id: b.id, name: nm, phone, phone_norm: phoneDigits(phone), city: pick(cities), destination: dest, travel_date: travel, nights: d.nights, adults, children, budget: r() < .5 ? Math.round(value / 10000) * 10000 : null,
      status, priority: pick(['hot', 'warm', 'warm', 'cold']), source: camp ? camp.platform : pick(['Website', 'WhatsApp', 'Phone call', 'Referral', 'Repeat guest']), utm_campaign: camp?.utm_campaign || '', utm_source: camp ? (camp.platform === 'Google Ads' ? 'google' : 'instagram') : '',
      message: `Looking for a ${dest} trip for ${adults + children} people.`, owner_id: owner, lost_reason: status === 'lost' ? pick(['Price too high', 'Booked elsewhere', 'Plan cancelled', 'Not reachable']) : '', value: touched ? value : 0,
      created_at: created, updated_at: last, last_activity_at: last, first_response_at: touched ? new Date(+created + (4 + r() * 140) * 6e4) : null, closed_at: status === 'won' || status === 'lost' ? last : null, is_sample: true })
    await insert(q, 'activities', { id: uid(), lead_id: id, type: 'created', body: `Enquiry from ${camp ? camp.name : b.name}`, created_at: created })
    if (touched) await insert(q, 'activities', { id: uid(), lead_id: id, user_id: owner, type: pick(['call', 'whatsapp']), body: pick(['Spoke to the guest. They want a comfortable hotel close to the main sights.', 'Shared options on WhatsApp. Waiting for confirmed dates.', 'Travelling with parents, so they prefer fewer stairs and a slower pace.', 'Comparing with another agent. Asked for the best price.']), created_at: last })
    if (['contacted', 'quoted', 'negotiation'].includes(status) && owner) {
      // Reminders from the plans for the first two stages. For guests who replied, one somebody wrote.
      const k = status === 'contacted' ? 'lead' : 'quote', p = pick(DEFAULT_PLANS.find((x) => x.id === k)!.steps), mine = r() < .55 ? adminId : owner, due_at = new Date(now + (r() * 5 - 1.6) * DAY)
      await insert(q, 'tasks', status === 'negotiation' ? { id: uid(), lead_id: id, owner_id: mine, title: pick(['Send hotel photos', 'Confirm passport details', 'Check flight options']), type: pick(['call', 'whatsapp']), due_at } : { id: uid(), lead_id: id, owner_id: mine, title: p.title, type: p.type, due_at, plan: k, step: p.id, msg: p.text })
    }
    if (['quoted', 'negotiation', 'won'].includes(status)) {
      const doc = buildFromDestination(d.key, d.nights, b, settings)
      Object.assign(doc, { customer: nm, adults, children, start_date: travel })
      doc.options[0].adult = Math.round(price[dest] * (0.9 + r() * .3) / 100) * 100; doc.options[0].child = Math.round(doc.options[0].adult * .6 / 100) * 100
      const total = quoteTotal(doc), views = Math.floor(r() * 5), iid = uid()
      await insert(q, 'itineraries', { id: iid, brand_id: b.id, lead_id: id, owner_id: owner, title: doc.title, destination: dest, status: status === 'won' ? 'accepted' : views ? 'viewed' : 'sent', theme: b.theme, doc: JSON.stringify(doc),
        costing: JSON.stringify({ items: [{ id: uid(), label: 'Land package', amount: Math.round(total * .8) }], markup_pct: 15 }), total, view_count: views, last_viewed_at: views ? last : null, is_sample: true, created_at: last, updated_at: last })
      if (status === 'won') {
        const paid = r() < .4 || back ? total : Math.round(total * .3), bid = uid()
        await insert(q, 'bookings', { id: bid, lead_id: id, itinerary_id: iid, brand_id: b.id, owner_id: owner, customer: nm, phone, destination: dest, start_date: travel, end_date: addDays(travel, d.nights), total, cost: Math.round(total * .82), is_sample: true, created_at: last,
          travellers: JSON.stringify([{ id: uid(), name: nm, born: '1988-04-12', passport: '', expires: '', note: '', ok: back }, ...Array.from({ length: adults + children - 1 }, () => ({ id: uid(), name: '', born: '', passport: '', expires: '', note: '', ok: false }))]),
          bills: JSON.stringify([{ id: uid(), vendor: 'Sample Hotel Desk', item: 'Hotels', amount: Math.round(total * .5), due: addDays(travel, -5), paid_on: back ? addDays(travel, -5) : '', ref: '' }, { id: uid(), vendor: 'Sample Cab Company', item: 'Cab for the whole trip', amount: Math.round(total * .2), due: addDays(travel, 0), paid_on: back ? travel : '', ref: '' }]),
          schedule: JSON.stringify([{ id: uid(), label: 'Advance', amount: Math.round(total * .3), due: last.toISOString().slice(0, 10) }, { id: uid(), label: 'Balance', amount: total - Math.round(total * .3), due: addDays(travel, -7) }]) })
        if (back) done.push({ id: bid, lead_id: id, itinerary_id: iid, brand: b, customer: nm, phone, email: '', destination: dest, start_date: travel, end_date: addDays(travel, d.nights), currency: 'INR', fx: 1, total, paid, owner, doc, city: '' })
        if (back || r() > .4) await insert(q, 'payments', { id: uid(), booking_id: bid, amount: paid, inr: paid, mode: pick(['UPI', 'Bank transfer', 'Card']), paid_at: last.toISOString().slice(0, 10), user_id: owner })
        await planBooking(q, bid)
      }
    }
  }
  await sampleQuotes(q, brands, settings, adminId); await sampleVendors(q, adminId)
  const f = DEFAULT_FORMS[0], best = ['Our driver knew every good dhaba on the way.', 'The room had the view we were promised.', 'Everything was on time. My parents were very comfortable.', 'The kids still talk about it.'], better = ['Breakfast could start earlier.', 'One hotel was far from the market.', 'Nothing really.', '']
  for (const [i, b] of done.entries()) {
    const inv = newInvoice(b, b.brand, settings, 'tax', b.doc), t = invoiceSum(inv), n = i % 5 === 3 ? 3 : i % 3 === 1 ? 4 : 5, at = new Date(Math.min(now, +new Date(b.end_date) + 2 * DAY)), near = (k: number) => Math.max(1, Math.min(5, n + (((i + k) % 3) - 1)))
    await insert(q, 'invoices', { id: uid(), kind: 'tax', series: 'SAMPLE/', seq: i + 1, number: `SAMPLE/${String(i + 1).padStart(4, '0')}`, brand_id: b.brand.id, booking_id: b.id, issued_on: b.start_date, doc: JSON.stringify(inv), taxable: t.taxable, cgst: t.cgst, sgst: t.sgst, igst: t.igst, tcs: t.tcs, total: t.total, token: token(16), user_id: b.owner, is_sample: true })
    const ans = i % 6 === 5 ? null : readAnswers(f, { overall: n, hotels: near(1), transport: near(2), sights: near(0), team: 5, best: best[i % 4], better: better[i % 4], nps: n * 2 - (i % 2) })
    await insert(q, 'feedback', { id: uid(), token: token(16), form_id: f.id, form_name: f.name, brand_id: b.brand.id, booking_id: b.id, lead_id: b.lead_id, customer: b.customer, phone: b.phone, user_id: b.owner, is_sample: true, created_at: at, ...(ans ? { opened_at: at, done_at: at, answers: JSON.stringify(ans.answers), rating: ans.rating, nps: ans.nps, publish: n > 3 && i % 2 === 0 } : {}) })
  }
}
/** One guest who asked for each service, one with several quotes to combine, and an open group tour. */
async function sampleQuotes(q: Q, brands: any[], settings: Settings, owner: string) {
  const b = brands[0], by = (scene: string) => brands.find((x) => x.scene === scene) || b, day = (n: number) => addDays(todayIST(), n), now = new Date()
  const lead = async (name: string, i: number, service: Kind, destination: string, brand: any, travel: number, adults: number, message: string) => { const id = uid(), phone = `+91 90000 2000${i}`; await insert(q, 'leads', { id, brand_id: brand.id, name, phone, phone_norm: phoneDigits(phone), city: 'Delhi', destination, service, travel_date: day(travel), adults, children: 0, status: 'quoted', priority: 'warm', source: 'WhatsApp', message, owner_id: owner, created_at: now, updated_at: now, last_activity_at: now, first_response_at: now, is_sample: true }); await insert(q, 'activities', { id: uid(), lead_id: id, type: 'created', body: `Enquiry from ${brand.name}`, created_at: now }); return id }
  const quote = (lead_id: string | null, brand: any, customer: string, doc: ItineraryDoc, theme = 'essential') => { doc.customer = customer; return insert(q, 'itineraries', { id: uid(), brand_id: brand.id, lead_id, owner_id: owner, title: doc.title, destination: doc.destination, status: 'draft', theme, doc: JSON.stringify(doc), costing: JSON.stringify({ items: [], markup_pct: 15 }), ...worth(doc), is_sample: true, created_at: now, updated_at: now }) }
  const dubai = by('dubai'), jungle = by('jungle')

  const all = await lead('Rhea Malik', 1, 'package', 'Dubai', dubai, 45, 2, 'Dubai for two. Need the package, flights from Delhi and visa.')
  const trip = buildFromDestination('dubai', 5, dubai, settings); Object.assign(trip, { start_date: day(45), adults: 2 }); trip.options[0].adult = 58500; await quote(all, dubai, 'Rhea Malik', trip, dubai.theme)
  const air = newQuote('flights', { destination: 'Dubai', from: 'Delhi', start_date: day(45), adults: 2 }, dubai, settings); Object.assign(air.flights[0], { airline: 'IndiGo', depart: '16:10', arrive: '18:35', cabin: 'Economy', stops: 'Non-stop', bag: '30 kg and 7 kg cabin' }); Object.assign(air.flights[1], { airline: 'IndiGo', date: day(50), depart: '20:05', arrive: '01:15', cabin: 'Economy', stops: 'Non-stop', bag: '30 kg and 7 kg cabin' }); air.options[0].adult = 27400; await quote(all, dubai, 'Rhea Malik', air)
  const visa = newQuote('visa', { destination: 'Dubai', start_date: day(45), adults: 2 }, dubai, settings); Object.assign(visa.visas[0], { stay: '30 days', processing: '4 to 5 working days', docs: [...visa.visas[0].docs, 'Confirmed return flight tickets'] }); visa.options[0].adult = 7200; await quote(all, dubai, 'Rhea Malik', visa)

  const stay = newQuote('hotels', { destination: 'Goa', start_date: day(20), nights: 3, adults: 4 }, b, settings); stay.options = ([['Beach resort, Calangute', 4, 'Superior room', 46800], ['Boutique stay, Candolim', 4, 'Garden room', 41400], ['Budget hotel, Baga', 3, 'Deluxe room', 25200]] as const).map(([name, stars, room, total], i) => ({ ...stay.options[0], id: uid(), name: `Hotel ${i + 1}`, total, hotels: [{ id: uid(), city: 'Goa', name, stars, nights: 3, room, meal: 'Breakfast' }] })); await quote(await lead('Samar Dutta', 2, 'hotels', 'Goa', b, 20, 4, 'Two rooms in north Goa for three nights. Hotels only.'), b, 'Samar Dutta', stay)
  const cab = newQuote('cabs', { destination: 'Manali', from: 'Chandigarh', start_date: day(12), adults: 5 }, b, settings); Object.assign(cab.cabs[0], { type: 'Outstation', vehicle: 'Innova Crysta, 6 seats', days: 5, time: '06:30', note: '250 km a day included, then ₹18 per km.' }); cab.options[0].total = 32500; await quote(await lead('Farhan Siddiqui', 3, 'cabs', 'Manali', b, 12, 5, 'Need an Innova from Chandigarh to Manali and back, five days.'), b, 'Farhan Siddiqui', cab)
  const safari = newQuote('activities', { destination: 'Jim Corbett', start_date: day(9), adults: 3, picks: ['Morning jeep safari', 'Corbett Falls'] }, jungle, settings); Object.assign(safari.sights[0], { date: day(9), time: '06:00', hours: '4 hours', text: 'Private jeep with driver and forest guide. The zone depends on the permit.' }); Object.assign(safari.sights[1], { date: day(9), time: '16:00', hours: '2 hours' }); safari.options[0].adult = 3400; await quote(await lead('Gauri Deshmukh', 4, 'activities', 'Jim Corbett', jungle, 9, 3, 'Only the safari, we have our own hotel.'), jungle, 'Gauri Deshmukh', safari)

  // A guest abroad who is quoted, books and pays in pounds. The advance reaches the bank in rupees, a little under the booked rate.
  const pounds = { fx_in: { GBP: 112 } }, uk = '+44 7700 900123', gid = uid(), bid = uid(), go = day(38), back = day(44)
  await insert(q, 'leads', { id: gid, brand_id: b.id, name: 'Meera Thompson', phone: uk, phone_norm: phoneDigits(uk), email: 'meera@example.com', city: 'London', destination: 'Rajasthan', travel_date: go, nights: 6, adults: 2, children: 1, currency: 'GBP', budget: 2500, status: 'won', priority: 'hot', source: 'Website', message: 'First trip to India with our daughter. Jaipur, Jodhpur and Udaipur. Please quote in pounds.', owner_id: owner, created_at: new Date(+now - 6 * 864e5), updated_at: now, last_activity_at: now, first_response_at: new Date(+now - 6 * 864e5 + 9e5), closed_at: now, is_sample: true })
  await insert(q, 'activities', { id: uid(), lead_id: gid, type: 'created', body: `Enquiry from ${b.name}`, created_at: new Date(+now - 6 * 864e5) })
  const raj = buildFromDestination('rajasthan', 6, b, settings); Object.assign(raj, { adults: 2, children: 1, start_date: go }); Object.assign(raj.options[0], { adult: 86000, child: 47000 }); Object.assign(raj.show, { bank: true })
  const pq = await quote(gid, b, 'Meera Thompson', inCurrency(raj, 'GBP', pounds), 'maharaja'), total = pq.total, adv = Math.round(total * .3)
  await q.query(`UPDATE itineraries SET status = 'accepted', accepted_at = now() WHERE id = $1`, [pq.id]); await q.query('UPDATE leads SET value = $2 WHERE id = $1', [gid, rupees(total, pq.fx)])
  await insert(q, 'bookings', { id: bid, lead_id: gid, itinerary_id: pq.id, brand_id: b.id, owner_id: owner, customer: 'Meera Thompson', phone: uk, email: 'meera@example.com', destination: 'Rajasthan', start_date: go, end_date: back, currency: 'GBP', fx: pq.fx, total, cost: 178000, is_sample: true, created_at: now, schedule: JSON.stringify([{ id: uid(), label: 'Advance', amount: adv, due: day(0) }, { id: uid(), label: 'Balance', amount: Math.round((total - adv) * 100) / 100, due: day(17) }]) })
  await insert(q, 'payments', { id: uid(), booking_id: bid, amount: adv, inr: rupees(adv, 111.2), mode: 'Bank transfer', reference: 'SAMPLE-WIRE', paid_at: day(0), user_id: owner }); await planBooking(q, bid)

  const tour = buildFromDestination('kashmir', 5, b, settings); Object.assign(tour, { tour: 'group', title: 'Kashmir group tour', start_date: '', group: { code: 'KAS-GROUP', min: 12, leader: 'Riya (sample)', pickup: 'Srinagar airport arrivals', departures: [40, 54, 68].map((n, i) => ({ id: uid(), date: day(n), seats: 24, price: i === 2 ? 27500 : 0 })), rates: [{ id: uid(), label: 'Triple sharing', amount: 23400 }, { id: uid(), label: 'Single room', amount: 33900 }, { id: uid(), label: 'Child without bed', amount: 15800 }] } }); tour.options[0].adult = 24900; await quote(null, b, '', tour, 'signature')
}
/** Made-up vendors, written the way real ones message, and read by the same code that reads a pasted message. */
async function sampleVendors(q: Q, user_id: string) {
  const day = (n: number) => fmtDate(addDays(todayIST(), n))
  const list: [string, string, string, string[]][] = [
    ['Marina Desert Tours (sample)', 'Dubai', '+91 90000 30001', [`Dubai land package\n5 Nights / 6 Days\nRs 38,500 per person on twin sharing\nTriple sharing 36,200/-\nChild with bed 29,900/-\nValid till ${day(75)}\nInclusions\n4 star hotel in Al Barsha with breakfast\nAirport transfers\nDesert safari with BBQ dinner\nDhow cruise dinner at Dubai Marina\nHalf day city tour\nBurj Khalifa level 124 ticket\nExclusions\nUAE visa\nTourism dirham, paid at the hotel`, `Dubai visa, 30 days single entry\nRs 6,400 per person\nProcessing 3 to 4 working days\nValid till ${day(75)}`, `Desert safari in a shared 4x4, Dubai\nRs 1,950 per person`]],
    ['Blue Lagoon Holidays (sample)', 'Delhi', '+91 90000 30002', [`Bali group departure ex Delhi\n6 Nights / 7 Days\nRs 61,500 per person twin sharing\nTriple sharing 59,800/-\nChild without bed 47,500/-\nDeparture dates\n${day(34)} - 14 seats left\n${day(48)} - 20 seats\n${day(62)} - 20 seats\n4N Kuta, 2N Ubud\nMinimum 15 pax\nInclusions\nReturn economy flights from Delhi with 20 kg baggage\n3 star hotels with breakfast\nNusa Penida day trip with lunch\nUluwatu temple and Kecak dance\nExclusions\nVisa on arrival\nLunches and dinners not listed`, `Vietnam group departure ex Delhi\n7 Nights / 8 Days\nRs 72,900 per person twin sharing\nDeparture dates\n${day(41)} - 18 seats\n${day(69)} - 18 seats\n3N Hanoi, 1N Halong, 3N Da Nang\nInclusions\nReturn economy flights from Delhi\nHotels with breakfast\nOvernight Halong Bay cruise\nBa Na Hills day trip`]],
    ['Dal View DMC (sample)', 'Srinagar', '+91 90000 30003', [`Kashmir family package\n5 Nights / 6 Days\nRs 17,800 per person\n4 star hotels 23,400/-\nChild with bed 11,900/-\nValid till ${day(90)}\n3N Srinagar, 2N Pahalgam\nInclusions\n3 star hotels with breakfast and dinner\nPrivate cab for the whole trip\nOne hour shikara ride\nItinerary\nDay 1: Arrival in Srinagar (D)\nAirport pick-up, check in and an evening shikara ride on Dal Lake.\nDay 2: Gulmarg day trip (B, D)\nDrive to Gulmarg. Gondola tickets are booked separately.\nDay 3: Srinagar to Pahalgam (B, D)\nStop at the Pampore saffron fields and the Awantipora ruins on the way.\nDay 4: Pahalgam valleys (B, D)\nBetaab Valley, Aru Valley and Chandanwari in a local cab.\nDay 5: Mughal gardens (B, D)\nBack to Srinagar for Nishat Bagh and Shalimar Bagh.\nDay 6: Departure (B)\nTransfer to Srinagar airport.`, `Houseboat on Dal Lake, Srinagar\nDeluxe room Rs 4,200 per room per night with breakfast and dinner\nValid till ${day(90)}`]],
    ['Ramganga Camps (sample)', 'Ramnagar', '+91 90000 30004', [`Corbett weekend package\n2 Nights / 3 Days\nRs 9,800 per person\nValid till ${day(120)}\nInclusions\nRiverside resort with all meals\nOne jeep safari in Bijrani or Jhirna zone\nBonfire on one evening`, `Corbett jeep safari, up to 6 guests\nRs 6,800 per jeep\nValid till ${day(120)}`, `Innova Crysta cab Delhi to Corbett\nRs 9,500 per cab one way`]],
    ['Himalaya Wheels (sample)', 'Chandigarh', '+91 90000 30005', [`Manali and Shimla by private cab\n5 Nights / 6 Days\nRs 13,900 per person\nValid till ${day(-12)}\n2N Shimla, 3N Manali\nInclusions\n3 star hotels with breakfast and dinner\nPrivate sedan from Chandigarh`]],
  ]
  for (const [i, [name, city, phone, texts]] of list.entries()) {
    const id = uid(); await insert(q, 'vendors', { id, name, contact: ['Imran', 'Sonal', 'Bilal', 'Mahesh', 'Gurpreet'][i], phone, phone_norm: phoneDigits(phone), email: `sales${i + 1}@sample.invalid`, city, is_sample: true })
    for (const t of texts) { const at = new Date(Date.now() - (i * 4 + 1) * 864e5); await insert(q, 'offers', { ...offerRow(offerSchema.parse({ ...readOffer(t), source: 'Sample message' })), id: uid(), vendor_id: id, user_id, is_sample: true, created_at: at, updated_at: at }) }
  }
}
export async function clearSample(q: Q) {
  await q.query('DELETE FROM tasks WHERE booking_id IN (SELECT id FROM bookings WHERE is_sample)')
  await q.query('DELETE FROM payments WHERE booking_id IN (SELECT id FROM bookings WHERE is_sample)')
  for (const t of ['invoices', 'feedback', 'bookings', 'itineraries', 'leads', 'campaigns']) await q.query(`DELETE FROM ${t} WHERE is_sample`)
  await q.query('DELETE FROM offers WHERE is_sample'); await q.query('DELETE FROM vendors v WHERE is_sample AND NOT EXISTS (SELECT 1 FROM offers o WHERE o.vendor_id = v.id)')
  await q.query('DELETE FROM users WHERE is_sample')
}
