import { addDays, todayIST, uid } from '../shared/format'
import { at11, bookingSteps, plansOf, type PlanKey } from '../shared/followup'
import { insert, type Q, type Row } from './db'

const plan = async (q: Q, k: PlanKey) => { const p = plansOf((await q.query('SELECT data FROM settings WHERE id = 1')).rows[0]?.data.plans).find((x) => x.id === k)!; return p.on ? p.steps : [] }
/** Removes reminders that no longer make sense. What people added by hand stays. */
export const stopPlans = (q: Q, lead: string) => q.query(`DELETE FROM tasks WHERE lead_id = $1 AND done_at IS NULL AND plan IN ('lead', 'quote')`, [lead])

/** Starts the reminders for a lead. One is open at a time; the next is made when it is done. */
export async function startPlan(q: Q, k: 'lead' | 'quote', lead: { id: string; owner_id: string | null }, by?: string) {
  const owner = lead.owner_id || by; if (!owner) return
  await stopPlans(q, lead.id); const s = (await plan(q, k))[0]; if (!s) return
  if ((await q.query('SELECT 1 FROM tasks WHERE lead_id = $1 AND done_at IS NULL LIMIT 1', [lead.id])).rows[0]) return
  await insert(q, 'tasks', { id: uid(), lead_id: lead.id, owner_id: owner, title: s.title, type: s.type, due_at: at11(addDays(todayIST(), s.days)), plan: k, step: s.id, msg: s.text })
}
/** The step after this one, due on its own day or on the day the person picked. */
export async function nextStep(q: Q, t: Row, when?: string) {
  if (!t.lead_id || !['lead', 'quote'].includes(t.plan)) return false
  const l = (await q.query('SELECT status FROM leads WHERE id = $1', [t.lead_id])).rows[0]; if (!l || l.status === 'won' || l.status === 'lost') return false
  if ((await q.query('SELECT 1 FROM tasks WHERE lead_id = $1 AND done_at IS NULL LIMIT 1', [t.lead_id])).rows[0]) return false
  const all = await plan(q, t.plan), s = all[all.findIndex((x) => x.id === t.step) + 1]; if (!s || !all.some((x) => x.id === t.step)) return false
  await insert(q, 'tasks', { id: uid(), lead_id: t.lead_id, owner_id: t.owner_id, title: s.title, type: s.type, due_at: when || at11(addDays(todayIST(), s.days)), plan: t.plan, step: s.id, msg: s.text }); return true
}
/** Makes the reminders of a booking match its dates and payments. Safe to call after every change. */
export async function planBooking(q: Q, id: string) {
  await q.query(`DELETE FROM tasks WHERE booking_id = $1 AND plan = 'booking' AND done_at IS NULL`, [id])
  const b = (await q.query(`SELECT b.*, COALESCE((SELECT owner_id FROM leads l WHERE l.id = b.lead_id), b.owner_id) AS owner_id, COALESCE((SELECT sum(amount) FROM payments p WHERE p.booking_id = b.id), 0) AS paid FROM bookings b WHERE b.id = $1`, [id])).rows[0]
  if (!b || b.status === 'cancelled' || !b.owner_id) return
  const done = new Set((await q.query(`SELECT step FROM tasks WHERE booking_id = $1 AND plan = 'booking'`, [id])).rows.map((r) => r.step))
  for (const x of bookingSteps({ ...b, paid: +b.paid } as never, await plan(q, 'booking'))) {
    if (done.has(x.key)) continue
    await insert(q, 'tasks', { id: uid(), lead_id: b.lead_id, booking_id: id, owner_id: b.owner_id, title: x.note ? `${x.step.title}: ${x.note.toLowerCase()}` : x.step.title, type: x.step.type, due_at: at11(x.day), plan: 'booking', step: x.key, msg: x.step.text })
  }
}

/** After a change to the plan, bookings that are still running get the new reminders. */
export async function replanBookings(q: Q) {
  for (const b of (await q.query(`SELECT id FROM bookings WHERE status <> 'cancelled' AND (COALESCE(end_date, start_date) IS NULL OR COALESCE(end_date, start_date) > now() - interval '340 days')`)).rows) await planBooking(q, b.id)
}
