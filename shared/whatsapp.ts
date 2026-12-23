import { payIn, payText, type PayMethod } from './pay'
import type { Booking, Brand, ItineraryDoc } from './types'
import { roundTo } from './currency'
import { fmtDate, money, lines, plural } from './format'
import { departurePrice, priceNote, priceOption, quoteTotal } from './pricing'
import { asPriced, cabEnd, cabMore, cabRoute, flightMore, flightTitle, flightWhat, guestText, isBrochure, isGroup, KINDS, nextDay, partOrder, seatText, showsDates, sightMore, span, spanText, visaFacts } from './kinds'

export type WaFormat = 'teaser' | 'daywise' | 'full' | 'price' | 'followup'
export type WaLang = 'en' | 'hinglish'
export const WA_FORMATS: { key: WaFormat; name: string; blurb: string }[] = [
  { key: 'teaser', name: 'Short', blurb: 'Main points and price' },
  { key: 'daywise', name: 'Day by day', blurb: 'One line per day' },
  { key: 'full', name: 'Full plan', blurb: 'Days, hotels, price, inclusions' },
  { key: 'price', name: 'Price only', blurb: 'Options and taxes' },
  { key: 'followup', name: 'Follow-up', blurb: 'Asks if they have seen it' },
]
export interface WaOpts { lang: WaLang; emoji: boolean; link?: string; agent?: string }

const first = (n: string) => (n || '').trim().split(/\s+/)[0]
/** WhatsApp breaks *bold* when the text holds an asterisk or ends in a space. */
const b = (s: string) => { const t = String(s).replace(/[*_~]/g, '').trim(); return t ? `*${t}*` : '' }

/** Day by day only makes sense when there are days. */
export const waFormats = (doc: ItineraryDoc) => WA_FORMATS.filter((f) => f.key !== 'daywise' || doc.days.length > 0).map((f) => (doc.days.length || f.key !== 'full' ? f : { ...f, name: 'Full quote', blurb: 'Every detail, price, inclusions' }))

export function waItinerary(full: ItineraryDoc, brand: Pick<Brand, 'name' | 'phone' | 'domain'>, format: WaFormat, o: WaOpts): string {
  const doc = asPriced(full), solo = isBrochure(full), trip = doc.kind === 'package', hi = o.lang === 'hinglish'
  const e = (x: string) => (o.emoji ? x + ' ' : '')
  const dot = o.emoji ? '✅' : '•', no = o.emoji ? '❌' : '•'
  const name = first(doc.customer)
  const out: string[] = []
  const add = (...s: string[]) => out.push(...s)
  const gap = () => { if (out.length && out[out.length - 1] !== '') out.push('') }
  const total = quoteTotal(doc), showPrice = doc.show.price && total > 0
  const multi = doc.options.filter((x) => priceOption(doc, x).total > 0).length > 1

  const hello = () => add(hi ? `Namaste${name ? ' ' + name + ' ji' : ''}! ${o.emoji ? '🙏' : ''}`.trim() : `Hi${name ? ' ' + name : ''}! ${o.emoji ? '👋' : ''}`.trim())
  const facts = () => {
    const n = span(doc).nights, when = solo && showsDates(full) ? '' : doc.days.length ? (doc.start_date ? fmtDate(doc.start_date) : '') : spanText(doc)
    const line = [doc.days.length ? `${n}N / ${n + 1}D` : n && doc.options.some((x) => x.hotels.length) ? plural(n, 'night') : '', when].filter(Boolean).join('  |  ')
    if (line) add(`${e('🗓️')}${line}`)
    add(`${e('👥')}${guestText(full)}`)
  }
  /** Dates and seats of a group tour. */
  const departures = () => {
    if (!isGroup(full) || !showsDates(full)) return
    gap(); add(b(hi ? 'Group departure dates' : 'Departure dates'))
    for (const d of full.group!.departures.filter((x) => x.date).slice(0, 8)) add(`${o.emoji ? '📌' : '•'} ${fmtDate(d.date, { weekday: true })}: ${seatText(d)}${showPrice && d.price ? `, ${money(departurePrice(doc, d), doc.currency)}` : ''}`)
  }
  const hotels = () => {
    if (!doc.show.hotels) return
    for (const x of doc.options) {
      if (!x.hotels.length) continue
      gap(); add(b(doc.options.length > 1 ? (trip ? `Hotels (${x.name})` : x.name) : doc.options[0].hotels.length > 1 ? 'Hotels' : 'Hotel'))
      x.hotels.forEach((h) => add(`${e('🏨')}${[h.name, h.city].filter(Boolean).join(', ')} (${[`${h.nights}N`, h.room, h.meal].filter(Boolean).join(', ')})`))
    }
  }
  const services = (brief: boolean) => {
    for (const p of partOrder(doc)) {
      if (p === 'flights' && doc.show.flights && doc.flights.length) { gap(); add(b(hi ? flightTitle(doc).replace('Your ', 'Aapki ') : flightTitle(doc))); for (const f of doc.flights) { add(`${e(f.by === 'train' ? '🚆' : f.by === 'bus' ? '🚌' : '✈️')}${f.from} to ${f.to}${f.date ? `, ${fmtDate(f.date, { weekday: true, year: false })}` : ''}`); const t = [flightWhat(f), [f.depart, f.arrive].filter(Boolean).join(' to ') + (nextDay(f) ? (hi ? ' (agle din)' : ' (next day)') : ''), brief ? '' : flightMore(f)].filter(Boolean).join(', '); if (t) add(`   ${t}`) } }
      if (p === 'hotels') hotels()
      if (p === 'cabs' && doc.cabs.length) { gap(); add(b(doc.cabs.length > 1 ? 'Cabs' : 'Cab')); for (const c of doc.cabs) { add(`${e('🚗')}${cabRoute(c)}${c.date ? `, ${fmtDate(c.date, { weekday: true, year: false })}${c.days > 1 ? ` to ${fmtDate(cabEnd(c), { year: false })}` : ''}` : ''}${c.time ? `, ${c.time}` : ''}`, `   ${cabMore(c)}`); if (c.note && !brief) add(`   ${c.note}`) } }
      if (p === 'sights' && doc.sights.length) { gap(); add(b('Activities')); for (const s of doc.sights) { add(`${e('🎟️')}${s.title}${s.date ? `, ${fmtDate(s.date, { weekday: true, year: false })}` : ''}`); if (!brief && sightMore(s)) add(`   ${sightMore(s)}`) } }
      if (p === 'visa') for (const v of doc.visas) { gap(); add(b(`${v.country} visa`)); visaFacts(v).forEach(([k, x]) => add(`${k}: ${x}`)); if (!brief && v.docs.length) { gap(); add(b(hi ? 'Yeh papers chahiye' : 'Papers needed')); v.docs.forEach((d) => add(`• ${d}`)) } }
    }
  }
  const prices = () => {
    if (!showPrice) return
    gap(); add(b(solo ? 'Price per person' : multi ? 'Price options' : 'Price'))
    for (const x of doc.options) {
      const p = priceOption(doc, x); if (!p.total) continue
      add(`${e('💰')}${multi ? x.name + ': ' : ''}${b(money(p.total, doc.currency))}${doc.adults + doc.children > 1 ? ` (${money(p.perPerson, doc.currency)} per person)` : ''}`)
    }
    const n = priceNote(doc); if (n) add(`_${n}_`)
  }
  const sign = () => {
    if (o.link) { gap(); add(`${e('🔗')}${hi ? 'Poora itinerary yahan dekhiye' : 'See the full itinerary'}:`, o.link) }
    gap()
    if (o.agent) add(o.agent)
    add(b(brand.name) + (brand.phone ? `  ${e('📞').trimEnd()} ${brand.phone}`.replace(/\s{3,}/, '  ') : ''))
  }
  const what = trip ? `${doc.destination} trip`.trim() : `${doc.destination} ${KINDS[doc.kind].noun}`.trim()
  const heading = () => add(b(doc.title || doc.destination))

  if (format === 'followup') {
    hello(); gap()
    add(hi
      ? `Aapke ${b(what)} ka ${trip ? 'plan' : 'quote'} bheja tha${doc.start_date ? ` (${fmtDate(doc.start_date)})` : ''}. Kya aapko dekhne ka time mila?`
      : `Did you get a chance to look at the ${b(what)} ${trip ? 'plan' : 'quote'}${doc.start_date ? ` for ${fmtDate(doc.start_date)}` : ''}?`)
    gap()
    add(hi
      ? trip ? 'Hotel, din ya budget mein koi change chahiye toh bata dijiye, plan badal denge.' : 'Koi change chahiye toh bata dijiye, naya quote bhej denge.'
      : trip ? 'If you want a different hotel, fewer days or another budget, tell me and I will change the plan.' : 'If anything should change, tell me and I will send a new quote.')
    if (doc.valid_till && showPrice) { gap(); add(hi ? `${e('⏳')}Yeh price ${b(fmtDate(doc.valid_till))} tak valid hai.` : `${e('⏳')}The price is held until ${b(fmtDate(doc.valid_till))}.`) }
    sign(); return out.join('\n')
  }

  hello(); gap()
  if (format === 'price') {
    add(hi ? `Aapke ${b(doc.title || doc.destination)} ka quote:` : `Here is the quote for ${b(doc.title || doc.destination)}:`)
    facts()
    departures(); hotels(); prices()
    if (doc.valid_till && showPrice) add(hi ? `${fmtDate(doc.valid_till)} tak valid` : `Valid till ${fmtDate(doc.valid_till)}`)
    sign(); return out.join('\n')
  }

  add(solo ? (hi ? 'Hamare group tour ki details:' : 'Here are the details of our group tour:') : trip ? (hi ? 'Aapki trip ka plan:' : 'Here is your trip plan:') : hi ? 'Aapka quote:' : 'Here is your quote:')
  heading(); facts()

  if (format === 'teaser') {
    const hl = doc.highlights.filter(Boolean).slice(0, 5)
    if (hl.length) { gap(); add(b(hi ? 'Trip mein kya kya hai' : 'On this trip')); hl.forEach((h) => add(`${o.emoji ? '✨' : '•'} ${h}`)) }
    if (!trip) services(true)
    departures(); prices(); gap()
    add(solo ? (hi ? 'Seat book karne ke liye date aur guests ki ginti bhejiye.' : 'To book, reply with your date and the number of guests.') : hi ? 'Theek lage toh *YES* reply kijiye, hum availability check karke booking shuru karenge.' : 'To go ahead, reply *YES* and I will check availability.')
    sign(); return out.join('\n')
  }

  gap()
  doc.days.forEach((d, i) => {
    add(`${b(`Day ${i + 1}`)}  ${d.title}`)
    if (format === 'full') {
      d.activities.filter(Boolean).slice(0, 4).forEach((a) => add(`   • ${a}`))
      const m = [d.meals.b && 'Breakfast', d.meals.l && 'Lunch', d.meals.d && 'Dinner'].filter(Boolean).join(', ')
      if (m) add(`   ${e('🍽️')}${m}`)
    }
  })
  if (format === 'full') {
    services(false); departures()
    if (doc.inclusions.length) { gap(); add(b(hi ? 'Shamil hai' : 'Included')); doc.inclusions.forEach((x) => add(`${dot} ${x}`)) }
    if (doc.exclusions.length) { gap(); add(b(hi ? 'Shamil nahi hai' : 'Not included')); doc.exclusions.forEach((x) => add(`${no} ${x}`)) }
  }
  prices()
  if (format === 'full' && doc.show.terms && doc.payment_terms) { gap(); add(b(hi ? 'Payment kaise karna hai' : 'Payment')); lines(doc.payment_terms).forEach((x) => add(`• ${x}`)) }
  sign()
  return out.join('\n')
}

export function waPayment(bk: Booking, brand: Pick<Brand, 'name' | 'phone'>, o: WaOpts & { pay?: PayMethod[] }): string {
  const hi = o.lang === 'hinglish', e = (x: string) => (o.emoji ? x + ' ' : '')
  const cur = bk.currency, pay = payIn(o.pay, cur), due = Math.max(0, roundTo(bk.total - bk.paid, cur)), name = first(bk.customer)
  const next = nextDue(bk)
  const out = [hi ? `Namaste${name ? ` ${name} ji` : ''}! ${o.emoji ? '🙏' : ''}`.trim() : `Hi${name ? ` ${name}` : ''}! ${o.emoji ? '👋' : ''}`.trim(), '']
  if (!due) {
    out.push(hi ? `Aapke ${b(bk.destination)} trip ka poora payment mil gaya hai. Dhanyavaad!` : `We have received the full payment for your ${b(bk.destination)} trip. Thank you!`)
  } else {
    out.push(hi ? `Aapke ${b(bk.destination)} trip ke payment ka reminder:` : `A reminder about the payment for your ${b(bk.destination)} trip:`, '')
    out.push(`${e('🧾')}Total: ${money(bk.total, cur)}`, `${e('✅')}${hi ? 'Mil gaya' : 'Received'}: ${money(bk.paid, cur)}`, `${e('⏳')}${hi ? 'Baaki' : 'Balance'}: ${b(money(due, cur))}`)
    if (next) out.push('', hi ? `Agla payment ${b(money(next.amount, cur))}${next.due ? ` ${b(fmtDate(next.due))} tak` : ''} karna hai.` : `Next instalment: ${b(money(next.amount, cur))}${next.due ? ` by ${b(fmtDate(next.due))}` : ''}.`)
    if (pay.length) { out.push('', hi ? 'Aap aise pay kar sakte hain:' : 'You can pay in any of these ways:'); for (const m of pay) out.push('', ...payText(m, b)) }
  }
  out.push('', ...(o.agent ? [o.agent] : []), b(brand.name) + (brand.phone ? `  ${brand.phone}` : ''))
  return out.join('\n')
}

/** Walks the schedule, using up what has been paid, and returns the first unpaid instalment. */
export function nextDue(bk: Pick<Booking, 'schedule' | 'paid' | 'total' | 'currency'>): { label: string; amount: number; due: string } | null {
  let left = bk.paid
  for (const s of bk.schedule || []) {
    if (left >= s.amount - 0.005) { left -= s.amount; continue }
    return { label: s.label, amount: roundTo(s.amount - left, bk.currency), due: s.due }
  }
  const bal = roundTo(bk.total - bk.paid, bk.currency)
  return bal > 0 ? { label: 'Balance', amount: bal, due: '' } : null
}

/** Short notes that carry a link: an invoice or a feedback form. */
export function waLink(kind: 'invoice' | 'feedback', o: { lang: WaLang; name: string; destination: string; link: string; brand: Pick<Brand, 'name' | 'phone'>; agent?: string; number?: string; total?: number; currency?: string }): string {
  const hi = o.lang === 'hinglish', n = first(o.name), d = o.destination ? ` ${b(o.destination)}` : ''
  const hello = hi ? `Namaste${n ? ` ${n} ji` : ''}! 🙏` : `Hi${n ? ` ${n}` : ''}! 👋`
  const text = kind === 'invoice'
    ? hi ? `Aapke${d} trip ka invoice ${b(o.number || '')} (${money(o.total || 0, o.currency)}) yahan hai:` : `Here is invoice ${b(o.number || '')} for your${d} trip (${money(o.total || 0, o.currency)}):`
    : hi ? `Umeed hai aapka${d} trip achha raha. Do minute nikaal kar bata dijiye kaisa laga:` : `Welcome back! We hope you enjoyed your${d} trip. Could you take two minutes to tell us how it went?`
  return [hello, '', text, o.link, '', ...(o.agent ? [o.agent] : []), b(o.brand.name) + (o.brand.phone ? `  ${o.brand.phone}` : '')].join('\n')
}
