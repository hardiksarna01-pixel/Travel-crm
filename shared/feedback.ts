import type { ID } from './types'

export type QKind = 'stars' | 'scale' | 'choice' | 'yesno' | 'text'
export const Q_KINDS: [QKind, string][] = [['stars', 'Stars, 1 to 5'], ['scale', 'Scale, 0 to 10'], ['choice', 'Pick one'], ['yesno', 'Yes or no'], ['text', 'Written answer']]
export interface Question { id: ID; label: string; kind: QKind; options: string[]; required: boolean }
export interface FeedbackForm { id: ID; name: string; title: string; intro: string; thanks: string; consent: boolean; review: boolean; questions: Question[] }
export interface Answer { q: string; kind: QKind; v: string | number }
export interface Feedback {
  id: ID; token: string; form_id: ID; form_name: string; brand_id: ID; booking_id: ID | null; lead_id: ID | null; customer: string; phone: string
  rating: number | null; nps: number | null; answers: Answer[]; publish: boolean; user_id: ID | null; opened_at: string | null; done_at: string | null; created_at: string
}
const q = (id: string, label: string, kind: QKind, required = false, options: string[] = []): Question => ({ id, label, kind, options, required })
export const DEFAULT_FORMS: FeedbackForm[] = [
  { id: 'trip', name: 'After the trip', title: 'How was your trip?', intro: 'Two minutes of your time helps us plan the next one better.', thanks: 'Thank you for telling us. We read every word.', consent: true, review: true, questions: [
    q('overall', 'Your trip overall', 'stars', true), q('hotels', 'Hotels', 'stars'), q('transport', 'Car and driver', 'stars'), q('sights', 'Sightseeing and activities', 'stars'), q('team', 'Help from our team', 'stars'),
    q('best', 'What was the best part?', 'text'), q('better', 'What should we do better?', 'text'), q('nps', 'How likely are you to suggest us to a friend?', 'scale')] },
  { id: 'during', name: 'During the trip', title: 'Is everything going well?', intro: 'Tell us now and we can fix it while you are still travelling.', thanks: 'Got it. If something needs fixing, we will call you today.', consent: false, review: false, questions: [
    q('overall', 'Your trip so far', 'stars', true), q('ok', 'Is your hotel as promised?', 'yesno'), q('driver', 'Is your driver on time?', 'yesno'), q('fix', 'Anything we should fix today?', 'text')] },
  { id: 'service', name: 'Enquiry service', title: 'How did we do with your enquiry?', intro: 'Even if you did not book, your answer helps us.', thanks: 'Thank you. We hope to plan a trip for you soon.', consent: false, review: false, questions: [
    q('overall', 'How we handled your enquiry', 'stars', true), q('speed', 'How quickly we replied', 'stars'), q('why', 'What decided it for you?', 'choice', false, ['Booked with you', 'Price', 'Dates did not work', 'Booked elsewhere', 'Still deciding']), q('note', 'Anything else?', 'text')] },
]
/** Built-in forms stay available even if an older save does not list them. */
export const formsOf = (saved?: FeedbackForm[]) => [...(saved || []), ...DEFAULT_FORMS.filter((d) => !saved?.some((s) => s.id === d.id))]

/** Keeps only answers that fit the form. Returns a message when something required is missing. */
export function readAnswers(form: FeedbackForm, raw: Record<string, unknown>): { answers: Answer[]; rating: number | null; nps: number | null; problem: string } {
  const answers: Answer[] = []; let rating: number | null = null, nps: number | null = null, problem = ''
  for (const x of form.questions) {
    const v = raw[x.id]; let ok: string | number | null = null
    if (x.kind === 'stars' && Number.isInteger(v) && +(v as number) >= 1 && +(v as number) <= 5) ok = v as number
    else if (x.kind === 'scale' && Number.isInteger(v) && +(v as number) >= 0 && +(v as number) <= 10) ok = v as number
    else if (x.kind === 'yesno' && (v === 'Yes' || v === 'No')) ok = v
    else if (x.kind === 'choice' && typeof v === 'string' && x.options.includes(v)) ok = v
    else if (x.kind === 'text' && typeof v === 'string' && v.trim()) ok = v.trim().slice(0, 2000)
    if (ok === null) { if (x.required && !problem) problem = `Please answer “${x.label}”.`; continue }
    answers.push({ q: x.label, kind: x.kind, v: ok })
    if (x.kind === 'stars' && rating === null) rating = ok as number
    if (x.kind === 'scale' && nps === null) nps = ok as number
  }
  return { answers, rating, nps, problem: problem || (answers.length ? '' : 'Please answer at least one question.') }
}
/** Net promoter score: people giving 9 or 10, minus people giving 6 or less. */
export const npsOf = (v: number[]) => (v.length ? Math.round(((v.filter((x) => x >= 9).length - v.filter((x) => x <= 6).length) / v.length) * 100) : null)
/** A link that works for anyone, for a website footer, a QR code at check-out or a WhatsApp status. */
export const openLink = (form: ID, slug: string) => `${form}~${slug}`
