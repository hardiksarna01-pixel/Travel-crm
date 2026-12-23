import { deep, mix } from './color'
import { payName, payRows, type PayMethod } from './pay'
import type { Brand, ID } from './types'
import type { WaLang } from './whatsapp'

export type EmailUse = 'lead' | 'quote' | 'booking' | 'invoice' | 'feedback'
export type EmailLink = 'none' | 'trip' | 'invoice' | 'feedback' | 'website' | 'whatsapp'
export interface EmailText { subject: string; body: string; button: string }
export interface EmailTemplate { id: ID; name: string; use: EmailUse; on: boolean; photo: boolean; link: EmailLink; en: EmailText; hi: EmailText }
export const EMAIL_USES: [EmailUse, string][] = [['lead', 'New enquiry'], ['quote', 'Itinerary and quote'], ['booking', 'Booking'], ['invoice', 'Invoice and payment'], ['feedback', 'After the trip']]
export const EMAIL_LINKS: [EmailLink, string][] = [['none', 'No button'], ['trip', 'Guest’s itinerary page'], ['invoice', 'Invoice page'], ['feedback', 'Feedback form'], ['website', 'Website home page'], ['whatsapp', 'WhatsApp chat']]
export const FIELDS: [string, string][] = [['guest', 'First name'], ['destination', 'Destination'], ['trip_title', 'Itinerary name'], ['dates', 'Travel dates'], ['start_date', 'First travel day'], ['duration', 'Nights and days'], ['travellers', 'Number of guests'], ['price', 'Quoted price'], ['total', 'Booking total'], ['paid', 'Amount received'], ['balance', 'Balance'], ['due_amount', 'Next instalment'], ['due_date', 'Next due date'], ['booking_no', 'Booking number'], ['invoice_no', 'Invoice number'], ['website', 'Website name'], ['agent', 'Your name'], ['agent_phone', 'Your phone']]
export const BLOCKS: [string, string][] = [['trip card', 'Dates, guests and destination'], ['payment card', 'Total, received and balance'], ['ways to pay', 'Bank, UPI and payment links']]

const t = (id: string, name: string, use: EmailUse, link: EmailLink, photo: boolean, en: [string, string, string], hi: [string, string, string]): EmailTemplate => ({ id, name, use, on: true, photo, link, en: { subject: en[0], body: en[1], button: en[2] }, hi: { subject: hi[0], body: hi[1], button: hi[2] } })
const SIGN = '\n\n{agent}\n{website}\n{agent_phone}'
export const DEFAULT_EMAILS: EmailTemplate[] = [
  t('welcome', 'Thanks for your enquiry', 'lead', 'whatsapp', true,
    ['Your {destination} trip with {website}', `Hi {guest},\n\nThank you for asking us about {destination}. I am {agent} and I will plan your trip.\n\nTo get the plan right, please tell me:\n- Your travel dates, or the month\n- How many people are travelling, and children’s ages\n- The kind of hotel you like\n- Anything you do not want to miss\n\nYou can reply to this email or message me on WhatsApp.${SIGN}`, 'Chat on WhatsApp'],
    ['{destination} trip ki planning shuru karein', `Namaste {guest} ji,\n\n{destination} ke liye humse poochne ka dhanyavaad. Aapka trip plan karne mein {agent} aapki madad karenge.\n\nBas itna bata dijiye:\n- Travel dates ya mahina\n- Kitne log hain, aur bachchon ki umar\n- Kaisa hotel pasand hai\n- Koi khaas jagah jo miss nahi karni\n\nIsi email par reply kar dijiye, ya WhatsApp par message kijiye.${SIGN}`, 'WhatsApp par baat karein']),
  t('quote', 'Your itinerary is ready', 'quote', 'trip', true,
    ['{guest}, your {destination} itinerary is ready', `Hi {guest},\n\nYour {destination} plan is ready. It has the day-by-day route, hotels, what is included and the price.\n\n[trip card]\n\nPrice: **{price}**\n\nOpen it on your phone or computer. You can accept it there, or tell me what to change.${SIGN}`, 'See your itinerary'],
    ['{guest} ji, aapka {destination} itinerary taiyaar hai', `Namaste {guest} ji,\n\nAapka {destination} plan taiyaar hai. Isme har din ka route, hotels, inclusions aur price sab diya hai.\n\n[trip card]\n\nPrice: **{price}**\n\nNeeche button se dekh lijiye. Wahin accept kar sakte hain, ya jo badalna ho bata dijiye.${SIGN}`, 'Itinerary dekhein']),
  t('follow', 'Follow up on a quote', 'quote', 'trip', false,
    ['Any thoughts on your {destination} plan?', `Hi {guest},\n\nI sent your {destination} itinerary a few days ago and wanted to check if you had time to look.\n\nIf the dates, hotel or budget need a change, tell me and I will send a new version. Hotel and flight prices for your dates may go up as rooms fill.${SIGN}`, 'Open the itinerary again'],
    ['Aapke {destination} plan ke baare mein', `Namaste {guest} ji,\n\nKuch din pehle {destination} ka itinerary bheja tha. Kya aapko dekhne ka time mila?\n\nDates, hotel ya budget mein kuch badalna ho to bata dijiye, hum naya version bhej denge. Rooms bharne par in dates ke rates badh sakte hain.${SIGN}`, 'Itinerary phir se dekhein']),
  t('booked', 'Booking confirmed', 'booking', 'trip', true,
    ['Booking confirmed: {destination}, {start_date}', `Hi {guest},\n\nYour booking is confirmed. Your booking number is **{booking_no}**.\n\n[trip card]\n\n[payment card]\n\nI will send hotel vouchers and your driver’s details before you travel. Please check that every name matches your ID or passport.${SIGN}`, 'See your itinerary'],
    ['Booking confirm ho gayi: {destination}, {start_date}', `Namaste {guest} ji,\n\nAapki booking confirm ho gayi hai. Booking number hai **{booking_no}**.\n\n[trip card]\n\n[payment card]\n\nTravel se pehle hotel vouchers aur driver ki details hum bhej denge. Ek baar check kar lijiye ki sabke naam ID ya passport se match karte hain.${SIGN}`, 'Itinerary dekhein']),
  t('payment', 'Payment reminder', 'invoice', 'none', false,
    ['Payment due for your {destination} trip: {due_amount}', `Hi {guest},\n\nA reminder that the next payment for your {destination} trip is due.\n\nAmount: **{due_amount}**\nPay by: **{due_date}**\n\n[payment card]\n\n[ways to pay]\n\nPlease send me the UTR number or a screenshot once it is done.${SIGN}`, ''],
    ['{destination} trip ka payment: {due_amount}', `Namaste {guest} ji,\n\nAapke {destination} trip ka agla payment due hai.\n\nAmount: **{due_amount}**\nIs date tak: **{due_date}**\n\n[payment card]\n\n[ways to pay]\n\nPayment ke baad UTR number ya screenshot bhej dijiye.${SIGN}`, '']),
  t('receipt', 'Payment received', 'invoice', 'none', false,
    ['We have received your payment, thank you', `Hi {guest},\n\nYour payment for the {destination} trip has reached us. Thank you.\n\n[payment card]\n\nYour receipt is attached if you need it for your records.${SIGN}`, ''],
    ['Aapka payment mil gaya, dhanyavaad', `Namaste {guest} ji,\n\n{destination} trip ka aapka payment mil gaya hai. Dhanyavaad.\n\n[payment card]\n\nReceipt attach kar di hai, apne records ke liye rakh lijiye.${SIGN}`, '']),
  t('invoice', 'Send an invoice', 'invoice', 'invoice', false,
    ['Invoice {invoice_no} from {website}', `Hi {guest},\n\nHere is invoice **{invoice_no}** for your {destination} trip.\n\n[payment card]\n\nIf your company needs a GST number or address changed on it, reply to this email before you file it.${SIGN}`, 'Open the invoice'],
    ['Invoice {invoice_no}, {website}', `Namaste {guest} ji,\n\nAapke {destination} trip ka invoice **{invoice_no}** yeh raha.\n\n[payment card]\n\nGST number ya address mein kuch badalna ho to isi email par reply kar dijiye.${SIGN}`, 'Invoice dekhein']),
  t('pretrip', 'Ready to travel', 'booking', 'trip', true,
    ['{destination} in a few days: your checklist', `Hi {guest},\n\nYour {destination} trip starts on **{start_date}**. Here is a short checklist.\n\n- Original photo ID for every guest, or passports and visas for trips abroad\n- Hotel vouchers and tickets saved on your phone\n- Medicines you use daily, with the prescription\n- My number saved: {agent_phone}\n\nYour driver or our local team will contact you the day before. Call me any time during the trip.${SIGN}`, 'Open your itinerary'],
    ['{destination} trip aa gaya: yeh checklist dekh lijiye', `Namaste {guest} ji,\n\nAapka {destination} trip **{start_date}** se shuru ho raha hai. Nikalne se pehle yeh check kar lijiye.\n\n- Sabki original photo ID, ya videsh ke liye passport aur visa\n- Hotel vouchers aur tickets phone mein save\n- Roz ki dawaiyan, prescription ke saath\n- Mera number save kar lijiye: {agent_phone}\n\nEk din pehle driver ya hamari local team aapse baat karegi. Trip ke dauraan kabhi bhi call kijiye.${SIGN}`, 'Itinerary kholein']),
  t('feedback', 'Ask for feedback', 'feedback', 'feedback', true,
    ['How was {destination}, {guest}?', `Hi {guest},\n\nWelcome back. I hope {destination} was everything you wanted.\n\nCould you tell us how it went? It takes about two minutes, and we use it to choose hotels and drivers for the next guests.${SIGN}`, 'Give feedback'],
    ['{guest} ji, {destination} trip kaisa raha?', `Namaste {guest} ji,\n\nWelcome back! Umeed hai {destination} mein khoob maza aaya.\n\nTrip kaisa raha, bata dijiye. Sirf do minute lagenge, aur isse hum agle guests ke liye sahi hotel aur driver chunte hain.${SIGN}`, 'Feedback dein']),
  t('again', 'Plan the next trip', 'feedback', 'website', true,
    ['Where to next, {guest}?', `Hi {guest},\n\nIt was good to plan your {destination} trip. If you have the next holiday in mind, tell me the month and I will send two or three ideas that suit your family.${SIGN}`, 'See more trips'],
    ['{guest} ji, agla trip kahan ka?', `Namaste {guest} ji,\n\nAapka {destination} trip plan karke achha laga. Agli chhuttiyon ka mahina bata dijiye, hum aapki family ke hisaab se do-teen ideas bhejenge.${SIGN}`, 'Aur trips dekhein']),
]
export const emailsOf = (saved?: EmailTemplate[]) => [...DEFAULT_EMAILS.map((d) => saved?.find((s) => s.id === d.id) || d), ...(saved || []).filter((s) => !DEFAULT_EMAILS.some((d) => d.id === s.id))]
export const newEmail = (id: string): EmailTemplate => ({ id, name: 'New template', use: 'lead', on: true, photo: false, link: 'none', en: { subject: '', body: `Hi {guest},\n\n${SIGN.trim()}`, button: '' }, hi: { subject: '', body: `Namaste {guest} ji,\n\n${SIGN.trim()}`, button: '' } })

export type EmailFacts = Partial<Record<string, string>>
/** These read naturally when removed from a sentence. A line that needs any other missing detail is left out whole. */
const SOFT = ['guest', 'destination', 'agent', 'website']
export function fillEmail(s: string, f: EmailFacts, oneLine = false): string {
  const put = (l: string) => l.replace(/( ?)\{(\w+)\}( ji\b)?/g, (_, sp, k, ji) => (f[k] ? `${sp}${f[k]}${ji || ''}` : ''))
  const need = (l: string) => [...l.matchAll(/\{(\w+)\}/g)].some((m) => !f[m[1]] && !SOFT.includes(m[1]))
  if (oneLine) return put(s).replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s,:]+|[\s,:]+$/g, '').replace(/^./, (c) => c.toUpperCase())
  const out = s.split('\n').filter((l) => !need(l)).map((l) => { const had = /\{\w+\}/.test(l), x = put(l); return had && !x.trim() ? null : x })
  return out.filter((l): l is string => l !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export interface EmailParts {
  brand: Pick<Brand, 'name' | 'domain' | 'tagline' | 'color' | 'accent' | 'logo_id' | 'phone' | 'email' | 'address'> & { pay?: PayMethod[] }
  /** Where pictures and pages are served from. */
  origin: string; photo?: string; href?: string; button?: string; facts: EmailFacts
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const rich = (s: string, c: string) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/https?:\/\/[^\s<]+[^\s<.,)]/g, (u) => `<a href="${u}" style="color:${c}">${u}</a>`)
const rowsOf = (block: string, f: EmailFacts): [string, string][] => ((block === 'trip card'
  ? [['Destination', f.destination], ['Travel dates', f.dates], ['Duration', f.duration], ['Guests', f.travellers], ['Booking number', f.booking_no]]
  : [['Total', f.total], ['Received', f.paid], ['Balance', f.balance]]) as [string, string][]).filter(([, v]) => v)

/** Email apps ignore most modern CSS, so the layout is plain tables with inline styles. Light in every app. */
export function emailHtml(subject: string, body: string, p: EmailParts): string {
  const b = p.brand, main = deep(b.color), page = mix(b.color, '#fffaf4', 0.95), line = mix(b.color, '#ffffff', 0.84), tint = mix(b.color, '#ffffff', 0.94), font = "'Segoe UI',Roboto,Helvetica,Arial,sans-serif", ink = '#2b2226', soft = '#6b5d63'
  const P = (h: string, more = '') => `<p style="margin:0 0 16px;font:16px/1.6 ${font};color:${ink};${more}">${h}</p>`
  const table = (rows: [string, string][]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;background:${tint};border:1px solid ${line};border-radius:10px">${rows.map(([k, v], i) => `<tr><td style="padding:10px 16px;font:14px/1.4 ${font};color:${soft};${i ? `border-top:1px solid ${line};` : ''}">${esc(k)}</td><td align="right" style="padding:10px 16px;font:600 15px/1.4 ${font};color:${ink};${i ? `border-top:1px solid ${line};` : ''}">${esc(v)}</td></tr>`).join('')}</table>`
  const button = p.href && p.button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 24px"><tr><td bgcolor="${main}" style="border-radius:9px"><a href="${esc(p.href)}" style="display:inline-block;padding:13px 26px;font:600 16px/1.2 ${font};color:#ffffff;text-decoration:none">${esc(p.button)}</a></td></tr></table>` : ''
  let placed = false; const out: string[] = []
  // The button goes above the signature, which is the last paragraph.
  const paras = body.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean)
  paras.forEach((x, i) => {
    if (button && !placed && i === paras.length - 1 && paras.length > 1) { out.push(button); placed = true }
    const m = /^\[([a-z ]+)\]$/i.exec(x), k = m?.[1].toLowerCase()
    if (k === 'trip card' || k === 'payment card') { const r = rowsOf(k, p.facts); if (r.length) out.push(table(r)); return }
    if (k === 'ways to pay') {
      for (const w of b.pay || []) out.push(`<p style="margin:0 0 6px;font:600 15px/1.4 ${font};color:${ink}">${esc(payName(w))}</p>${payRows(w).length ? table(payRows(w)) : ''}${w.note ? P(rich(w.note, main), `font-size:14px;color:${soft}`) : ''}${w.kind === 'link' ? P(`<a href="${esc(w.url)}" style="color:${main};font-weight:600">Pay online</a>`) : ''}`)
      return
    }
    const l = x.split('\n'); let para: string[] = [], list: string[] = []
    const flush = () => { if (para.length) out.push(P(para.join('<br>'))); if (list.length) out.push(`<ul style="margin:0 0 16px;padding:0 0 0 22px;font:16px/1.6 ${font};color:${ink}">${list.map((y) => `<li style="margin:0 0 5px">${y}</li>`).join('')}</ul>`); para = []; list = [] }
    for (const y of l) { const li = /^\s*[-•]\s+(.*)/.exec(y); if (li) { if (para.length) flush(); list.push(rich(li[1], main)) } else { if (list.length) flush(); para.push(rich(y, main)) } }
    flush()
  })
  if (button && !placed) out.push(button)
  const site = b.domain.includes('.') ? b.domain : '', logo = b.logo_id ? `<img src="${esc(p.origin)}/api/media/${esc(b.logo_id)}" alt="${esc(b.name)}" height="38" style="height:38px;max-width:220px;border:0;display:block">` : `<span style="font:700 22px/1.2 ${font};color:${main}">${esc(b.name)}</span>`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${esc(subject)}</title></head><body style="margin:0;padding:0;background:${page}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${page}"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid ${line};border-radius:14px;overflow:hidden"><tr><td style="height:5px;line-height:5px;font-size:0;background:${main}">&nbsp;</td></tr><tr><td style="padding:22px 28px 18px">${logo}</td></tr>${p.photo ? `<tr><td><img src="${esc(p.photo)}" alt="" width="600" style="width:100%;height:auto;max-height:300px;object-fit:cover;display:block;border:0"></td></tr>` : ''}<tr><td style="padding:26px 28px 10px">${out.join('')}</td></tr><tr><td style="padding:16px 28px 24px;border-top:1px solid ${line};font:13px/1.6 ${font};color:${soft}">${[`<strong style="color:${ink}">${esc(b.name)}</strong>${b.tagline ? `, ${esc(b.tagline)}` : ''}`, [b.phone, b.email].filter(Boolean).map(esc).join(' &nbsp; '), site && `<a href="https://${esc(site)}" style="color:${main}">${esc(site)}</a>`, esc((b.address || '').replace(/\n/g, ', '))].filter(Boolean).join('<br>')}</td></tr></table></td></tr></table></body></html>`
}
/** The same message for apps that show plain text, and for Gmail’s compose window. */
export function emailText(body: string, p: EmailParts): string {
  const paras = body.split(/\n{2,}/), out: string[] = []
  paras.forEach((x, i) => {
    if (p.href && p.button && i === paras.length - 1 && paras.length > 1) out.push(`${p.button}:\n${p.href}`)
    const k = /^\[([a-z ]+)\]$/i.exec(x.trim())?.[1].toLowerCase()
    if (k === 'trip card' || k === 'payment card') { const r = rowsOf(k, p.facts); if (r.length) out.push(r.map(([a, v]) => `${a}: ${v}`).join('\n')) }
    else if (k === 'ways to pay') { for (const w of p.brand.pay || []) out.push([payName(w), ...payRows(w).map(([a, v]) => `${a}: ${v}`), w.kind === 'link' ? w.url : '', w.note].filter(Boolean).join('\n')) }
    else out.push(x.replace(/\*\*([^*]+)\*\*/g, '$1'))
  })
  if (p.href && p.button && paras.length === 1) out.push(`${p.button}:\n${p.href}`)
  return out.join('\n\n')
}
export const emailIn = (x: EmailTemplate, l: WaLang) => (l === 'hinglish' && x.hi.body.trim() ? x.hi : x.en)

/** Stand-in details for previews in Admin. */
export const SAMPLE_FACTS: EmailFacts = { guest: 'Ananya', destination: 'Dubai', trip_title: 'Dubai, desert and skyline', dates: '14 Mar 2027 to 19 Mar 2027', start_date: '14 Mar 2027', duration: '5 nights, 6 days', travellers: '2 adults, 1 child', price: '₹1,84,500', total: '₹1,84,500', paid: '₹55,350', balance: '₹1,29,150', due_amount: '₹73,800', due_date: '21 Feb 2027', booking_no: 'TD-1042', invoice_no: 'TD/2627/0018' }
