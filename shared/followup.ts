import { addDays, todayIST } from './format'
import type { ID, Stage } from './types'
import { nextDue } from './whatsapp'

export type TextUse = 'lead' | 'quote' | 'pay' | 'trip' | 'after'
export const TEXT_USES: [TextUse, string][] = [['lead', 'New enquiry'], ['quote', 'After sending a quote'], ['pay', 'Payment'], ['trip', 'Before and during the trip'], ['after', 'After the trip and old leads']]
/** A short message for WhatsApp or SMS. */
export interface FollowText { id: ID; name: string; use: TextUse; on: boolean; en: string; hi: string }
export const TEXT_FIELDS: [string, string][] = [['guest', 'First name'], ['destination', 'Destination'], ['agent', 'Your name'], ['agent_phone', 'Your phone'], ['website', 'Website name'], ['price', 'Quoted price'], ['valid_till', 'Price valid till'], ['itinerary_link', 'Itinerary link'], ['start_date', 'First travel day'], ['due_amount', 'Amount due'], ['due_date', 'Due date'], ['ways_to_pay', 'Ways to pay'], ['feedback_link', 'Feedback link'], ['booking_no', 'Booking number']]

const t = (id: string, name: string, use: TextUse, en: string, hi: string): FollowText => ({ id, name, use, on: true, en, hi })
export const DEFAULT_TEXTS: FollowText[] = [
  t('hello', 'First hello', 'lead',
    'Hi {guest}, this is {agent} from {website}. You asked us about {destination}.\n\nWhich dates are you looking at, and how many of you are travelling?',
    'Namaste {guest} ji, main {agent}, {website} se. Aapne {destination} ke liye enquiry ki thi.\n\nKaunsi dates dekh rahe hain, aur kitne log jaayenge?'),
  t('no_answer', 'Could not reach on call', 'lead',
    'Hi {guest}, I tried calling you about your {destination} trip.\n\nWhat time suits you for a short call? You can also send me your dates here.\n\n{agent}, {website}',
    'Namaste {guest} ji, {destination} trip ke liye aapko call kiya tha, baat nahi ho paayi.\n\nKis time call karoon? Chahein to dates yahin bhej dijiye.\n\n{agent}, {website}'),
  t('details', 'Ask for trip details', 'lead',
    'Hi {guest}, I need three things to make your {destination} plan:\n\n1. Travel dates, or the month\n2. How many people, with children’s ages\n3. Budget per person, roughly\n\nI will send the plan as soon as I have these.',
    'Namaste {guest} ji, aapka {destination} plan banane ke liye teen cheezein chahiye:\n\n1. Travel dates ya mahina\n2. Kitne log, aur bachchon ki umar\n3. Per person budget, lagbhag\n\nYeh milte hi plan bhej denge.'),
  t('two_options', 'Offer two budgets', 'lead',
    'Hi {guest}, still planning {destination}?\n\nIf the dates are open, just tell me the month. I will send two plans at different budgets so you can compare.',
    'Namaste {guest} ji, {destination} ka plan abhi bhi hai?\n\nDates fix nahi hain to sirf mahina bata dijiye. Alag budget ke do plan bhej denge, aap compare kar lijiye.'),
  t('last_try', 'Last message', 'lead',
    'Hi {guest}, I have not heard back, so I will stop messaging about {destination}.\n\nIf you plan it later, reply here and we will start from where we left.\n\n{agent}, {website}',
    'Namaste {guest} ji, aapka reply nahi aaya, isliye {destination} ke liye ab aur message nahi karenge.\n\nJab bhi plan bane, yahin reply kar dijiye, wahin se aage badhenge.\n\n{agent}, {website}'),
  t('seen', 'Have you seen the plan?', 'quote',
    'Hi {guest}, did you get time to look at the {destination} plan?\n{itinerary_link}\n\nIf the hotel, dates or budget need a change, tell me and I will redo it.',
    'Namaste {guest} ji, {destination} ka plan dekh paaye?\n{itinerary_link}\n\nHotel, dates ya budget mein kuch badalna ho to bata dijiye, naya plan bana denge.'),
  t('opened', 'Opened it, no reply yet', 'quote',
    'Hi {guest}, any questions on the {destination} plan?\n\nI can change the hotel, drop a sight or add a free day. Tell me what does not fit.',
    'Namaste {guest} ji, {destination} plan mein koi sawaal hai?\n\nHotel badal sakte hain, koi jagah hata sakte hain, ya ek free day add kar sakte hain. Jo theek na lage bata dijiye.'),
  t('budget', 'Price is a concern', 'quote',
    'Hi {guest}, if {price} is more than you had in mind, there is room to bring it down: another hotel, fewer paid entries, or midweek dates.\n\nWhat budget per person should I work to?',
    'Namaste {guest} ji, agar {price} budget se zyada lag raha hai to kam ho sakta hai: doosra hotel, kam paid entries, ya beech hafte ki dates.\n\nPer person kitne budget mein banaoon?'),
  t('family', 'Discussing at home', 'quote',
    'Hi {guest}, were you able to discuss the {destination} plan at home?\n\nIf it helps, we can do a short call with everyone and go through it together.',
    'Namaste {guest} ji, ghar par {destination} plan ki baat ho gayi?\n\nChahein to sabke saath ek chhoti call kar lete hain, plan saath mein dekh lenge.'),
  t('hold', 'Price about to expire', 'quote',
    'Hi {guest}, the price in your {destination} plan is valid till {valid_till}.\n\nShall I go ahead and book, or do you need a few more days? After that date I will have to check the rates again.',
    'Namaste {guest} ji, aapke {destination} plan ka price {valid_till} tak valid hai.\n\nBooking kar doon, ya kuch din aur chahiye? Us date ke baad rates phir se check karne padenge.'),
  t('close', 'Keep it open or close it?', 'quote',
    'Hi {guest}, should I keep your {destination} plan open or close it for now?\n\nOne word is enough. If you went with someone else, that is fine too.',
    'Namaste {guest} ji, aapka {destination} plan open rakhoon ya abhi ke liye close kar doon?\n\nEk word mein bata dijiye. Kahin aur se book kar liya ho to bhi koi baat nahi.'),
  t('advance', 'Collect the advance', 'pay',
    'Hi {guest}, to confirm your {destination} trip please pay the advance of *{due_amount}*.\n\n{ways_to_pay}\n\nSend me the screenshot or UTR number and I will start the bookings.',
    'Namaste {guest} ji, {destination} trip confirm karne ke liye *{due_amount}* advance bhej dijiye.\n\n{ways_to_pay}\n\nScreenshot ya UTR number bhejte hi booking shuru kar denge.'),
  t('due', 'Payment due soon', 'pay',
    'Hi {guest}, the next payment for your {destination} trip is *{due_amount}*.\nPlease pay by *{due_date}*.\n\n{ways_to_pay}\n\nSend me the screenshot or UTR number once it is done.',
    'Namaste {guest} ji, {destination} trip ka agla payment *{due_amount}* hai.\n*{due_date}* tak bhej dijiye.\n\n{ways_to_pay}\n\nHo jaaye to screenshot ya UTR number bhej dijiye.'),
  t('late', 'Payment is late', 'pay',
    'Hi {guest}, the payment of *{due_amount}* for your {destination} trip was due on {due_date} and has not reached us.\n\nHave you already sent it? If not, please pay today so we can pay the hotels on time.\n\n{ways_to_pay}',
    'Namaste {guest} ji, {destination} trip ka *{due_amount}* payment {due_date} tak aana tha, abhi tak nahi mila.\n\nBhej diya hai kya? Nahi to aaj kar dijiye, taaki hotel ko time par payment ho jaaye.\n\n{ways_to_pay}'),
  t('docs', 'Collect travel documents', 'trip',
    'Hi {guest}, your {destination} trip starts on {start_date}. Please send me:\n\n• Photo ID of every guest. For a trip abroad, the first and last page of each passport\n• Your arrival flight or train number\n• Food preference, or any health condition the hotel should know',
    'Namaste {guest} ji, aapka {destination} trip {start_date} se hai. Yeh bhej dijiye:\n\n• Sabki photo ID. Videsh trip ke liye har passport ka pehla aur aakhri page\n• Aane wali flight ya train ka number\n• Khaane ki pasand, ya koi health condition jo hotel ko batani ho'),
  t('before', 'The day before', 'trip',
    'Hi {guest}, all set for {destination} tomorrow?\n\nPlease keep the original IDs, tickets and hotel vouchers handy. If the pick-up is late or anything is wrong, call me on {agent_phone}.\n\nHave a good journey!',
    'Namaste {guest} ji, kal {destination} ke liye sab taiyaar?\n\nOriginal ID, tickets aur hotel vouchers saath rakhiye. Pick-up late ho ya koi dikkat ho to {agent_phone} par call kijiye.\n\nShubh yatra!'),
  t('during', 'Check in on the trip', 'trip',
    'Hi {guest}, how is {destination} so far? Are the room and the car as you expected?\n\nIf anything is off, tell me now and I will get it fixed today.',
    'Namaste {guest} ji, {destination} kaisa chal raha hai? Room aur gaadi theek hai?\n\nKuch bhi gadbad ho to abhi bata dijiye, aaj hi theek karwa denge.'),
  t('feedback', 'Welcome back and feedback', 'after',
    'Welcome back, {guest}! How was {destination}?\n\nCould you fill this short form? It helps us choose hotels and drivers for the next guests.\n{feedback_link}\n\nThank you for travelling with {website}.',
    'Welcome back, {guest} ji! {destination} kaisa raha?\n\nYeh chhota sa form bhar dijiye. Isse agle guests ke liye sahi hotel aur driver chunne mein madad milti hai.\n{feedback_link}\n\n{website} ke saath travel karne ke liye dhanyavaad.'),
  t('refer', 'Ask for a referral', 'after',
    'Hi {guest}, glad we could plan {destination} for you.\n\nIf a friend or relative is planning a holiday, please share my number: {agent_phone}. I will look after them the same way.',
    'Namaste {guest} ji, aapka {destination} trip plan karke achha laga.\n\nKoi dost ya rishtedaar trip plan kar raha ho to mera number de dijiye: {agent_phone}. Unka bhi poora dhyaan rakhenge.'),
  t('next_year', 'Next holiday', 'after',
    'Hi {guest}, it is almost a year since your {destination} trip.\n\nWhere to next? Tell me the month and I will send a couple of ideas that suit your family.',
    'Namaste {guest} ji, aapke {destination} trip ko lagbhag ek saal ho gaya.\n\nAgli baar kahan? Mahina bata dijiye, family ke hisaab se do-teen ideas bhej denge.'),
  t('old_lead', 'Old enquiry', 'after',
    'Hi {guest}, we spoke some time ago about {destination}. Did the trip happen?\n\nIf you are still planning it, send me the new dates and I will check fresh prices.\n\n{agent}, {website}',
    'Namaste {guest} ji, kuch time pehle {destination} ke baare mein baat hui thi. Trip ho gaya?\n\nAbhi bhi plan hai to nayi dates bhej dijiye, fresh rates check kar denge.\n\n{agent}, {website}'),
]
const merged = <T extends { id: string }>(base: T[], saved?: T[]) => [...base.map((d) => saved?.find((s) => s.id === d.id) || d), ...(saved || []).filter((s) => !base.some((d) => d.id === s.id))]
export const textsOf = (saved?: FollowText[]) => merged(DEFAULT_TEXTS, saved)

/* ---------- plans: which reminder is made when ---------- */
export type TaskKind = 'call' | 'whatsapp' | 'email'
/** For leads, `days` counts from the step before. For bookings it counts from the date in `from`, and minus means before it. */
export interface PlanStep { id: ID; days: number; type: TaskKind; text: ID; title: string; from?: 'due' | 'start' | 'end' }
export type PlanKey = 'lead' | 'quote' | 'booking'
export interface Plan { id: PlanKey; on: boolean; steps: PlanStep[] }
export const PLAN_INFO: Record<PlanKey, [string, string]> = {
  lead: ['New enquiry', 'Starts when a lead comes in. Stops when a quote is sent, the guest replies, or the lead is booked or lost.'],
  quote: ['Quote sent', 'Starts when a quote is sent. Stops when the guest replies or accepts, or the lead is booked or lost.'],
  booking: ['Booked trip', 'Counts from the payment and travel dates of each booking, and moves when those dates change.'],
}
export const DEFAULT_PLANS: Plan[] = [
  { id: 'lead', on: true, steps: [
    { id: 'l1', days: 1, type: 'call', text: 'no_answer', title: 'Call again' },
    { id: 'l2', days: 2, type: 'whatsapp', text: 'two_options', title: 'Offer two budgets' },
    { id: 'l3', days: 4, type: 'whatsapp', text: 'last_try', title: 'Send a last message' }] },
  { id: 'quote', on: true, steps: [
    { id: 'q1', days: 1, type: 'whatsapp', text: 'seen', title: 'Ask if they saw the plan' },
    { id: 'q2', days: 2, type: 'call', text: 'opened', title: 'Call about the quote' },
    { id: 'q3', days: 3, type: 'whatsapp', text: 'hold', title: 'Tell them the price is about to expire' },
    { id: 'q4', days: 5, type: 'whatsapp', text: 'close', title: 'Ask whether to keep it open' }] },
  { id: 'booking', on: true, steps: [
    { id: 'b1', from: 'due', days: -3, type: 'whatsapp', text: 'due', title: 'Remind about the payment' },
    { id: 'b2', from: 'due', days: 1, type: 'whatsapp', text: 'late', title: 'Chase the late payment' },
    { id: 'b3', from: 'start', days: -14, type: 'whatsapp', text: 'docs', title: 'Collect travel documents' },
    { id: 'b4', from: 'start', days: -1, type: 'whatsapp', text: 'before', title: 'Wish them a good journey' },
    { id: 'b5', from: 'start', days: 1, type: 'whatsapp', text: 'during', title: 'Check in on the trip' },
    { id: 'b6', from: 'end', days: 1, type: 'whatsapp', text: 'feedback', title: 'Ask for feedback' },
    { id: 'b7', from: 'end', days: 330, type: 'whatsapp', text: 'next_year', title: 'Suggest the next holiday' }] },
]
export const plansOf = (saved?: Plan[]) => merged(DEFAULT_PLANS, saved)
export const TEXT_FOR: Record<Stage, ID> = { new: 'hello', contacted: 'details', quoted: 'details', negotiation: 'details', won: 'docs', lost: 'old_lead' }

/** 11 am in India on that day. Late in the day, today's reminders are due at once. */
export const at11 = (day: string) => { const d = new Date(`${day}T05:30:00Z`); return d < new Date() ? new Date() : d }
export interface BookingDates { start_date: string | null; end_date: string | null; total: number; paid: number; currency: string; schedule: { id: string; label: string; amount: number; due: string }[] }
/** Reminders a booking still needs. Anything whose moment has passed is left out, so an old booking does not fill the list. */
export function bookingSteps(b: BookingDates, steps: PlanStep[], today = todayIST()): { key: string; step: PlanStep; day: string; note: string }[] {
  const out: { key: string; step: PlanStep; day: string; note: string }[] = []; let left = b.paid
  const open = b.schedule.filter((s) => { if (left >= s.amount - 0.005) { left -= s.amount; return false } left = 0; return !!s.due })
  const add = (step: PlanStep, anchor: string, key: string, note = '') => {
    let day = addDays(anchor, step.days)
    if (day < today) { if (step.days < 0 ? anchor < today : step.from === 'start' ? (b.end_date || anchor) < today : addDays(day, 14) < today) return; day = today }
    out.push({ key, step, day, note })
  }
  for (const s of steps) {
    if (s.from === 'due') for (const x of open) add(s, x.due, `${s.id}:${x.id}`, x.label)
    else { const a = s.from === 'end' ? b.end_date || b.start_date : b.start_date; if (a) add(s, a, s.id) }
  }
  return out.sort((x, y) => x.day.localeCompare(y.day))
}

/* ---------- filling a message in ---------- */
export interface Facts {
  lead: { id: ID; name: string; phone: string; email: string; destination: string; brand_id: ID; status: Stage; travel_date: string | null } | null
  booking: (BookingDates & { id: ID; ref: number; customer: string; phone: string; email: string; destination: string; brand_id: ID; status: string; itinerary_id: ID | null }) | null
  it: { id: ID; title: string; destination: string; total: number; currency: string; status: string; share_token: string | null; view_count: number; valid_till: string | null; start_date: string | null } | null
}
/** The message that fits where this guest is now. A planned message gives way when things have moved on. */
export function suggestText(f: Facts, msg = '', today = todayIST()): ID {
  const b = f.booking && f.booking.status !== 'cancelled' ? f.booking : null, due = b && nextDue(b), seen = !!f.it && f.it.view_count > 0, old = !f.it?.valid_till || f.it.valid_till < today
  if (msg) return msg === 'seen' && seen ? 'opened' : msg === 'hold' && old ? (seen ? 'opened' : 'seen') : msg === 'due' && due?.due && due.due < today ? 'late' : msg
  if (b) {
    if (due && !b.paid) return 'advance'
    if (due?.due) { if (due.due < today) return 'late'; if (due.due <= addDays(today, 5)) return 'due' }
    const end = b.end_date || b.start_date
    if (end && end < today) return 'feedback'
    if (b.start_date && b.start_date <= today) return 'during'
    return b.start_date && b.start_date <= addDays(today, 2) ? 'before' : 'docs'
  }
  if (f.lead?.status === 'lost') return 'old_lead'
  if (f.it?.status === 'accepted') return 'advance'
  if (f.it && f.it.status !== 'draft') return seen ? 'opened' : 'seen'
  return TEXT_FOR[f.lead?.status || 'new']
}
export const fieldsIn = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))]
/** What this message needs and we do not have. The name and place can be left out, the rest cannot. */
export const missingIn = (s: string, v: Record<string, string>) => fieldsIn(s).filter((k) => !v[k] && k !== 'guest' && k !== 'destination' && k !== 'ways_to_pay' && k !== 'agent')
export function fillText(s: string, v: Record<string, string>, hi = false): string {
  if (!v.destination) s = s.replace(/\{destination\} (?=trip|plan|itinerary)/g, '').replace(/\{destination\}/g, hi ? 'trip' : 'your trip')
  if (!v.guest) s = s.replace(/,? \{guest\}( ji)?(?=[,!])/g, '')
  return s.replace(/\{(\w+)\}/g, (_, k) => v[k] || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().replace(/^[a-z]/, (c) => c.toUpperCase())
}
