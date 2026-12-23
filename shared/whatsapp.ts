import { payText, type PayMethod } from './pay'
import type { Booking, Brand, ItineraryDoc } from './types'
import { fmtDate, money, pax, lines } from './format'
import { priceNote, priceOption, quoteTotal } from './pricing'

export type WaFormat = 'teaser' | 'daywise' | 'full' | 'price' | 'followup'
export type WaLang = 'en' | 'hinglish'
export const WA_FORMATS: { key: WaFormat; name: string; blurb: string }[] = [
  { key: 'teaser', name: 'Quick pitch', blurb: 'Highlights and price' },
  { key: 'daywise', name: 'Day by day', blurb: 'One line per day' },
  { key: 'full', name: 'Full plan', blurb: 'Days, hotels, price, inclusions' },
  { key: 'price', name: 'Price only', blurb: 'Options and taxes' },
  { key: 'followup', name: 'Follow-up', blurb: 'Gentle nudge' },
]
export interface WaOpts { lang: WaLang; emoji: boolean; link?: string; agent?: string }

const first = (n: string) => (n || '').trim().split(/\s+/)[0]
/** WhatsApp breaks *bold* when the text holds an asterisk or ends in a space. */
const b = (s: string) => { const t = String(s).replace(/[*_~]/g, '').trim(); return t ? `*${t}*` : '' }

export function waItinerary(doc: ItineraryDoc, brand: Pick<Brand, 'name' | 'phone' | 'domain'>, format: WaFormat, o: WaOpts): string {
  const hi = o.lang === 'hinglish'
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
    add(`${e('🌙')}${doc.nights}N / ${doc.nights + 1}D${doc.start_date ? `  |  ${fmtDate(doc.start_date)}` : ''}`)
    add(`${e('👥')}${pax(doc.adults, doc.children)}`)
  }
  const prices = () => {
    if (!showPrice) return
    gap(); add(b(hi ? 'Package price' : 'Your price'))
    for (const x of doc.options) {
      const p = priceOption(doc, x); if (!p.total) continue
      add(`${e('💰')}${multi ? x.name + ': ' : ''}${b(money(p.total))}${doc.adults + doc.children > 1 ? ` (${money(p.perPerson)} ${hi ? 'per person' : 'per person'})` : ''}`)
    }
    const n = priceNote(doc); if (n) add(`_${n}_`)
  }
  const sign = () => {
    if (o.link) { gap(); add(`${e('🔗')}${hi ? 'Poora itinerary yahan dekhiye' : 'See the full itinerary'}:`, o.link) }
    gap()
    if (o.agent) add(o.agent)
    add(b(brand.name) + (brand.phone ? `  ${e('📞').trimEnd()} ${brand.phone}`.replace(/\s{3,}/, '  ') : ''))
  }
  const heading = () => add(`${e('✈️')}${b(doc.title || doc.destination)}`)

  if (format === 'followup') {
    hello(); gap()
    add(hi
      ? `Aapke ${b(doc.destination)} trip ka plan bheja tha${doc.start_date ? ` (${fmtDate(doc.start_date)})` : ''}. Kya aapko dekhne ka time mila?`
      : `Just checking if you had a chance to look at your ${b(doc.destination)} plan${doc.start_date ? ` for ${fmtDate(doc.start_date)}` : ''}.`)
    gap()
    add(hi
      ? 'Hotel, din ya budget mein koi bhi change chahiye toh bata dijiye, hum turant update kar denge.'
      : 'If you would like a different hotel, fewer days or another budget, tell me and I will rework it today.')
    if (doc.valid_till && showPrice) { gap(); add(hi ? `${e('⏳')}Yeh price ${b(fmtDate(doc.valid_till))} tak valid hai.` : `${e('⏳')}The price is held until ${b(fmtDate(doc.valid_till))}.`) }
    sign(); return out.join('\n')
  }

  hello(); gap()
  if (format === 'price') {
    add(hi ? `Aapke ${b(doc.title || doc.destination)} ka quote:` : `Here is the quote for ${b(doc.title || doc.destination)}:`)
    facts()
    if (doc.show.hotels) for (const x of doc.options) {
      if (!x.hotels.length) continue
      gap(); add(b(multi ? x.name : hi ? 'Hotels' : 'Hotels'))
      x.hotels.forEach((h) => add(`${e('🏨')}${[h.name, h.city].filter(Boolean).join(', ')} (${h.nights}N${h.meal ? ', ' + h.meal : ''})`))
    }
    prices()
    if (doc.valid_till && showPrice) add(hi ? `${fmtDate(doc.valid_till)} tak valid` : `Valid till ${fmtDate(doc.valid_till)}`)
    sign(); return out.join('\n')
  }

  add(hi ? 'Aapki trip ka plan ready hai:' : 'Your trip plan is ready:')
  heading(); facts()

  if (format === 'teaser') {
    const hl = doc.highlights.filter(Boolean).slice(0, 5)
    if (hl.length) { gap(); add(b(hi ? 'Trip mein kya khaas hai' : 'What you will love')); hl.forEach((h) => add(`${o.emoji ? '✨' : '•'} ${h}`)) }
    prices(); gap()
    add(hi ? 'Pasand aaya? Bas *YES* reply kijiye aur hum booking shuru kar denge.' : 'Like it? Reply *YES* and I will block it for you.')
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
    if (doc.show.hotels) for (const x of doc.options) {
      if (!x.hotels.length) continue
      gap(); add(b(doc.options.length > 1 ? `Hotels (${x.name})` : 'Hotels'))
      x.hotels.forEach((h) => add(`${e('🏨')}${[h.name, h.city].filter(Boolean).join(', ')} (${h.nights}N)`))
    }
    if (doc.inclusions.length) { gap(); add(b(hi ? 'Package mein shamil' : 'Included')); doc.inclusions.forEach((x) => add(`${dot} ${x}`)) }
    if (doc.exclusions.length) { gap(); add(b(hi ? 'Shamil nahi hai' : 'Not included')); doc.exclusions.forEach((x) => add(`${no} ${x}`)) }
  }
  prices()
  if (format === 'full' && doc.show.terms && doc.payment_terms) { gap(); add(b(hi ? 'Payment kaise karna hai' : 'Payment')); lines(doc.payment_terms).forEach((x) => add(`• ${x}`)) }
  sign()
  return out.join('\n')
}

export function waPayment(bk: Booking, brand: Pick<Brand, 'name' | 'phone'>, o: WaOpts & { pay?: PayMethod[] }): string {
  const hi = o.lang === 'hinglish', e = (x: string) => (o.emoji ? x + ' ' : '')
  const due = Math.max(0, bk.total - bk.paid), name = first(bk.customer)
  const next = nextDue(bk)
  const out = [hi ? `Namaste${name ? ` ${name} ji` : ''}! ${o.emoji ? '🙏' : ''}`.trim() : `Hi${name ? ` ${name}` : ''}! ${o.emoji ? '👋' : ''}`.trim(), '']
  if (!due) {
    out.push(hi ? `Aapke ${b(bk.destination)} trip ka poora payment mil gaya hai. Dhanyavaad!` : `We have received the full payment for your ${b(bk.destination)} trip. Thank you!`)
  } else {
    out.push(hi ? `Aapke ${b(bk.destination)} trip ke payment ka ek chhota sa reminder:` : `A quick reminder about the payment for your ${b(bk.destination)} trip:`, '')
    out.push(`${e('🧾')}Total: ${money(bk.total)}`, `${e('✅')}${hi ? 'Mil gaya' : 'Received'}: ${money(bk.paid)}`, `${e('⏳')}${hi ? 'Baaki' : 'Balance'}: ${b(money(due))}`)
    if (next) out.push('', hi ? `Agla payment ${b(money(next.amount))}${next.due ? ` ${b(fmtDate(next.due))} tak` : ''} karna hai.` : `Next instalment: ${b(money(next.amount))}${next.due ? ` by ${b(fmtDate(next.due))}` : ''}.`)
    if (o.pay?.length) { out.push('', hi ? 'Aap aise pay kar sakte hain:' : 'You can pay in any of these ways:'); for (const m of o.pay) out.push('', ...payText(m, b)) }
  }
  out.push('', ...(o.agent ? [o.agent] : []), b(brand.name) + (brand.phone ? `  ${brand.phone}` : ''))
  return out.join('\n')
}

/** Walks the schedule, using up what has been paid, and returns the first unpaid instalment. */
export function nextDue(bk: Pick<Booking, 'schedule' | 'paid' | 'total'>): { label: string; amount: number; due: string } | null {
  let left = bk.paid
  for (const s of bk.schedule || []) {
    if (left >= s.amount) { left -= s.amount; continue }
    return { label: s.label, amount: s.amount - left, due: s.due }
  }
  const bal = bk.total - bk.paid
  return bal > 0 ? { label: 'Balance', amount: bal, due: '' } : null
}

/** Short notes that carry a link: an invoice or a feedback form. */
export function waLink(kind: 'invoice' | 'feedback', o: { lang: WaLang; name: string; destination: string; link: string; brand: Pick<Brand, 'name' | 'phone'>; agent?: string; number?: string; total?: number }): string {
  const hi = o.lang === 'hinglish', n = first(o.name), d = o.destination ? ` ${b(o.destination)}` : ''
  const hello = hi ? `Namaste${n ? ` ${n} ji` : ''}! 🙏` : `Hi${n ? ` ${n}` : ''}! 👋`
  const text = kind === 'invoice'
    ? hi ? `Aapke${d} trip ka invoice ${b(o.number || '')} (${money(o.total || 0)}) yahan hai:` : `Here is invoice ${b(o.number || '')} for your${d} trip (${money(o.total || 0)}):`
    : hi ? `Umeed hai aapka${d} trip achha raha. Do minute nikaal kar bata dijiye kaisa laga:` : `Welcome back! We hope you enjoyed your${d} trip. Could you take two minutes to tell us how it went?`
  return [hello, '', text, o.link, '', ...(o.agent ? [o.agent] : []), b(o.brand.name) + (o.brand.phone ? `  ${o.brand.phone}` : '')].join('\n')
}
