import { addDays } from './format'
import type { Bill, Booking, Traveller } from './types'

/** Age on the day the trip starts, which is what airlines and hotels charge by. */
export function ageOn(born: string, day: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(born) || !day || born > day) return null
  return +day.slice(0, 4) - +born.slice(0, 4) - (day.slice(5) < born.slice(5) ? 1 : 0)
}
/** Same day, six months on. */
export const sixMonths = (day: string) => { const y = +day.slice(0, 4), m = +day.slice(5, 7) + 6, d = +day.slice(8, 10), yy = m > 12 ? y + 1 : y, mm = m > 12 ? m - 12 : m, last = new Date(Date.UTC(yy, mm, 0)).getUTCDate(); return `${yy}-${String(mm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}` }
/** What could stop this guest from travelling. Many countries want six months left on a passport on arrival. */
export function passportProblem(t: Traveller, start: string | null, abroad: boolean): string {
  if (!abroad && !t.passport && !t.expires) return ''
  if (abroad && !t.passport) return 'No passport number yet'
  if (!t.expires) return abroad ? 'No passport expiry date yet' : ''
  if (!start) return ''
  return t.expires < start ? 'Passport expires before the trip' : abroad && t.expires < sixMonths(start) ? 'Less than 6 months left on the passport on arrival' : ''
}
export const unpaid = (b: Bill[] = []) => b.filter((x) => !x.paid_on)
export interface Payable { booking: Booking; bill: Bill; late: boolean; soon: boolean }
/** Every vendor bill still to be paid, most urgent first. Bills without a date come last. */
export function payables(list: Booking[], today: string): Payable[] {
  return list.filter((b) => b.status !== 'cancelled').flatMap((booking) => unpaid(booking.bills).filter((x) => x.amount > 0).map((bill) => ({ booking, bill, late: !!bill.due && bill.due < today, soon: !!bill.due && bill.due >= today && bill.due <= addDays(today, 7) })))
    .sort((a, b) => (a.bill.due || '9999').localeCompare(b.bill.due || '9999'))
}
/** For hotels and drivers: names and ages, without passport numbers. */
export const nameList = (b: Pick<Booking, 'travellers' | 'start_date'>) => b.travellers.filter((t) => t.name.trim()).map((t, i) => { const a = ageOn(t.born, b.start_date || ''); return `${i + 1}. ${t.name.trim()}${a !== null && a < 18 ? ` (${a} yrs)` : ''}${t.note ? `, ${t.note}` : ''}` }).join('\n')
