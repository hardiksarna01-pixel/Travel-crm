import { Hono, type Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { ZodType } from 'zod'
import type { Brand, Me, Permission } from '../shared/types'
import type { Db, Q, Row } from './db'
import { insert, Where } from './db'
import { uid } from '../shared/format'

export type Env = { Bindings: { site?: string }; Variables: { db: Db; me: Me } }
export type C = Context<Env>
export const router = () => new Hono<Env>()

export const fail = (status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 502 | 503, message: string): never => { throw new HTTPException(status, { message }) }
export const can = (me: Me, p: Permission) => me.permissions.includes(p)
export const need = (c: C, p: Permission) => { if (!can(c.get('me'), p)) fail(403, 'You do not have permission to do this. Ask an admin to update your role.') }

export async function body<T>(c: C, schema: ZodType<T>): Promise<T> {
  const raw = await c.req.json().catch(() => fail(400, 'The request was not valid.'))
  const r = schema.safeParse(raw)
  if (!r.success) { const i = r.error.issues[0]; fail(400, i.message.startsWith('Invalid') || i.message.startsWith('Too') ? `Check the “${i.path.join(' › ') || 'form'}” field.` : i.message) }
  return r.data as T
}

/** Limits a query to the websites and owners this user may see. Used by every list and every single-record read. */
export function scope(w: Where, me: Me, alias: string, viewAll: Permission, extraOwn?: string) {
  if (!me.all_brands) w.and(`${alias}.brand_id = ANY(${w.p(me.brand_ids)})`)
  if (!can(me, viewAll)) { const p = w.p(me.id); w.and(extraOwn ? `(${alias}.owner_id = ${p} OR ${extraOwn.replaceAll('$ME', p)})` : `${alias}.owner_id = ${p}`) }
  return w
}
export const canBrand = (me: Me, id: string) => me.all_brands || me.brand_ids.includes(id)
export const needBrand = (c: C, id: string) => { if (!canBrand(c.get('me'), id)) fail(403, 'You do not have access to this website.') }

export async function getLead(c: C, id: string): Promise<Row> {
  const w = new Where(); w.and(`l.id = ${w.p(id)}`); scope(w, c.get('me'), 'l', 'leads.view_all')
  return (await c.get('db').query(`SELECT l.* FROM leads l ${w.sql}`, w.params)).rows[0] || fail(404, 'This lead does not exist, or it is assigned to someone else.')
}
export async function getItinerary(c: C, id: string): Promise<Row> {
  const w = new Where(); w.and(`i.id = ${w.p(id)}`)
  const me = c.get('me')
  if (!me.all_brands) w.and(`i.brand_id = ANY(${w.p(me.brand_ids)})`)
  if (!can(me, 'itineraries.view_all')) { const p = w.p(me.id); w.and(`(i.is_template OR i.owner_id = ${p} OR EXISTS (SELECT 1 FROM leads l WHERE l.id = i.lead_id AND l.owner_id = ${p}))`) }
  return (await c.get('db').query(`SELECT i.*, l.name AS lead_name, l.phone AS lead_phone FROM itineraries i LEFT JOIN leads l ON l.id = i.lead_id ${w.sql}`, w.params)).rows[0] || fail(404, 'This itinerary does not exist, or you do not have access to it.')
}
export async function getBooking(c: C, id: string): Promise<Row> {
  const w = new Where(); w.and(`b.id = ${w.p(id)}`); scope(w, c.get('me'), 'b', 'leads.view_all')
  return (await c.get('db').query(`SELECT b.*, COALESCE((SELECT sum(amount) FROM payments p WHERE p.booking_id = b.id),0) AS paid FROM bookings b ${w.sql}`, w.params)).rows[0] || fail(404, 'This booking does not exist, or it belongs to someone else.')
}

export const log = (q: Q, lead_id: string, user_id: string | null, type: string, text = '') => insert(q, 'activities', { id: uid(), lead_id, user_id, type, body: text })
export const audit = (c: C, action: string, detail = '', q: Q = c.get('db')) => insert(q, 'audit', { id: uid(), user_id: c.get('me').id, user_name: c.get('me').name, action, detail })
export const brandOut = (r: Row, admin = false): Brand => ({ ...r.data, id: r.id, slug: r.slug, name: r.name, domain: r.domain, active: r.active, created_at: r.created_at, capture_key: admin ? r.capture_key : '' })

/** True for a lead that nobody can work on: no owner, or an owner who has left or lost this website. Never widens who may see it; always use it together with scope(). */
export const NO_OWNER = `(l.owner_id IS NULL OR NOT EXISTS (SELECT 1 FROM users ou WHERE ou.id = l.owner_id AND ou.active AND (ou.all_brands OR l.brand_id = ANY(ou.brand_ids))))`

/** Picks the person who has waited longest for a lead from this website, only from those ticked for it in Admin, Websites.
 *  Null when nobody is ticked, or nobody ticked is active with access. The lead then stays unassigned, for people who may see everyone's leads. */
export async function nextOwner(q: Q, brand: Row): Promise<string | null> {
  if (brand.data.assign_mode !== 'round_robin' || !brand.data.assign_user_ids?.length) return null
  const { rows } = await q.query(
    `SELECT u.id FROM users u LEFT JOIN (SELECT owner_id, max(created_at) AS t FROM leads WHERE brand_id = $1 GROUP BY owner_id) x ON x.owner_id = u.id
     WHERE u.id = ANY($2) AND u.active AND (u.all_brands OR $1 = ANY(u.brand_ids)) ORDER BY x.t NULLS FIRST, u.name LIMIT 1`, [brand.id, brand.data.assign_user_ids])
  return rows[0]?.id || null
}
