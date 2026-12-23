import type { Q } from './db'
import { insert } from './db'
import { token } from './auth'
import { DEFAULT_ROLES, DEFAULT_SETTINGS, type Brand, type Settings } from '../shared/types'
import { buildFromDestination, findDestination } from '../shared/destinations'
import { quoteTotal } from '../shared/pricing'
import { addDays, phoneDigits, todayIST, uid } from '../shared/format'

const PAY = '30% to confirm the booking\n50% at least 21 days before travel\nBalance at least 7 days before travel'
const CANCEL = '30 days or more before travel: 25% of the package cost\n15 to 29 days: 50%\n7 to 14 days: 75%\nLess than 7 days or no-show: 100%\nFlight, visa and safari permit charges are not refundable'

export const PALETTE: [string, string][] = [['#8A1F55', '#F2A21B'], ['#0B7A75', '#F2B33D'], ['#B4441C', '#EFC050'], ['#2F6B3A', '#E9A23B'], ['#1F5FA8', '#F5B23C'], ['#9A3A6B', '#F1B04C'], ['#A3421F', '#7FB7A3'], ['#3E6E8E', '#EFA94A']]

export function brandData(over: Partial<Brand> = {}) {
  return {
    tagline: '', color: '#8A1F55', accent: '#F2A21B', logo_id: null, scene: 'voyage', theme: 'essential', phone: '', whatsapp: '', email: '', address: '', gstin: '', pay_ids: [],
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
    ['travdeals', 'TravDeals', 'www.travdeals.in', { quote_prefix: 'TD', scene: 'voyage', theme: 'signature' }],
    ['dubaiholidays', 'Dubai Holidays', 'www.dubaiholidays.co.in', { quote_prefix: 'DH', color: '#0B7A75', accent: '#F2B33D', scene: 'dubai', theme: 'signature' }],
    ['corbetsafari', 'Corbet Safari', 'corbetsafari', { quote_prefix: 'CS', color: '#2F6B3A', accent: '#E9A23B', scene: 'jungle', theme: 'wilderness' }],
  ]
  for (const [slug, name, domain, d] of list) await q.query('INSERT INTO brands (id,slug,name,domain,data,capture_key) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING', [uid(), slug, name, domain, JSON.stringify(brandData(d)), token(12)])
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
  for (let i = 0; i < 84; i++) {
    const b = pick([...brands, brands[0], brands[1] || brands[0]]), age = Math.floor(r() ** 1.3 * 60), created = new Date(now - age * DAY - r() * DAY * 0.8)
    const dest = b.scene === 'dubai' ? 'Dubai' : b.scene === 'jungle' ? 'Jim Corbett' : pick(general)
    const x = r(), status = age < 2 ? pick(['new', 'new', 'contacted']) : x < .12 ? 'new' : x < .32 ? 'contacted' : x < .5 ? 'quoted' : x < .62 ? 'negotiation' : x < .82 ? 'won' : 'lost'
    const adults = pick([2, 2, 2, 3, 4, 6]), children = pick([0, 0, 1, 2]), owner = status === 'new' && r() < .4 ? null : pick(owners)
    const camp = r() < .6 ? pick(camps.filter((c) => c.brand_id === b.id)) : null
    const phone = `+91 90000 ${String(10000 + i * 37).slice(-5)}`, value = Math.round((price[dest] * (adults + children * .6) * (0.85 + r() * .4)) / 500) * 500
    const travel = addDays(todayIST(), 6 + Math.floor(r() * 90)), id = uid(), last = new Date(Math.min(now, +created + r() * age * DAY * .8))
    const nm = names[i % names.length]
    const d = findDestination(dest)!, touched = status !== 'new'
    await insert(q, 'leads', { id, brand_id: b.id, name: nm, phone, phone_norm: phoneDigits(phone), city: pick(cities), destination: dest, travel_date: travel, nights: d.nights, adults, children, budget: r() < .5 ? Math.round(value / 10000) * 10000 : null,
      status, priority: pick(['hot', 'warm', 'warm', 'cold']), source: camp ? camp.platform : pick(['Website', 'WhatsApp', 'Phone call', 'Referral', 'Repeat guest']), utm_campaign: camp?.utm_campaign || '', utm_source: camp ? (camp.platform === 'Google Ads' ? 'google' : 'instagram') : '',
      message: `Looking for a ${dest} trip for ${adults + children} people.`, owner_id: owner, lost_reason: status === 'lost' ? pick(['Price too high', 'Booked elsewhere', 'Plan cancelled', 'Not reachable']) : '', value: touched ? value : 0,
      created_at: created, updated_at: last, last_activity_at: last, first_response_at: touched ? new Date(+created + (4 + r() * 140) * 6e4) : null, closed_at: status === 'won' || status === 'lost' ? last : null, is_sample: true })
    await insert(q, 'activities', { id: uid(), lead_id: id, type: 'created', body: `Enquiry from ${camp ? camp.name : b.name}`, created_at: created })
    if (touched) await insert(q, 'activities', { id: uid(), lead_id: id, user_id: owner, type: pick(['call', 'whatsapp']), body: pick(['Spoke to the guest. They want a comfortable hotel close to the main sights.', 'Shared options on WhatsApp. Waiting for confirmed dates.', 'Travelling with parents, so they prefer fewer stairs and a slower pace.', 'Comparing with another agent. Asked for the best price.']), created_at: last })
    if (['contacted', 'quoted', 'negotiation'].includes(status) && owner) await insert(q, 'tasks', { id: uid(), lead_id: id, owner_id: r() < .55 ? adminId : owner, title: pick(['Call back about dates', 'Follow up on the quote', 'Send hotel photos', 'Confirm passport details']), type: pick(['call', 'whatsapp']), due_at: new Date(now + (r() * 5 - 1.6) * DAY) })
    if (['quoted', 'negotiation', 'won'].includes(status)) {
      const doc = buildFromDestination(d.key, d.nights, b, settings)
      Object.assign(doc, { customer: nm, adults, children, start_date: travel })
      doc.options[0].adult = Math.round(price[dest] * (0.9 + r() * .3) / 100) * 100; doc.options[0].child = Math.round(doc.options[0].adult * .6 / 100) * 100
      const total = quoteTotal(doc), views = Math.floor(r() * 5), iid = uid()
      await insert(q, 'itineraries', { id: iid, brand_id: b.id, lead_id: id, owner_id: owner, title: doc.title, destination: dest, status: status === 'won' ? 'accepted' : views ? 'viewed' : 'sent', theme: b.theme, doc: JSON.stringify(doc),
        costing: JSON.stringify({ items: [{ id: uid(), label: 'Land package', amount: Math.round(total * .8) }], markup_pct: 15 }), total, view_count: views, last_viewed_at: views ? last : null, is_sample: true, created_at: last, updated_at: last })
      if (status === 'won') {
        const paid = r() < .4 ? total : Math.round(total * .3), bid = uid()
        await insert(q, 'bookings', { id: bid, lead_id: id, itinerary_id: iid, brand_id: b.id, owner_id: owner, customer: nm, phone, destination: dest, start_date: travel, end_date: addDays(travel, d.nights), total, cost: Math.round(total * .82), is_sample: true, created_at: last,
          schedule: JSON.stringify([{ id: uid(), label: 'Advance', amount: Math.round(total * .3), due: last.toISOString().slice(0, 10) }, { id: uid(), label: 'Balance', amount: total - Math.round(total * .3), due: addDays(travel, -7) }]) })
        await insert(q, 'payments', { id: uid(), booking_id: bid, amount: paid, mode: pick(['UPI', 'Bank transfer', 'Card']), paid_at: last.toISOString().slice(0, 10), user_id: owner })
      }
    }
  }
}
export async function clearSample(q: Q) {
  await q.query('DELETE FROM payments WHERE booking_id IN (SELECT id FROM bookings WHERE is_sample)')
  for (const t of ['bookings', 'itineraries', 'leads', 'campaigns']) await q.query(`DELETE FROM ${t} WHERE is_sample`)
  await q.query('DELETE FROM users WHERE is_sample')
}
