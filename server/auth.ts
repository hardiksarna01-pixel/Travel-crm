import { createHash, randomBytes, scrypt as _s, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { Q } from './db'
const scrypt = promisify(_s) as (p: string, s: Buffer, n: number) => Promise<Buffer>

export async function hashPassword(p: string) { const s = randomBytes(16); return `${s.toString('hex')}:${(await scrypt(p, s, 64)).toString('hex')}` }
export async function checkPassword(p: string, stored: string) {
  const [s, h] = (stored || '').split(':'); if (!s || !h) return false
  const got = await scrypt(p, Buffer.from(s, 'hex'), 64), want = Buffer.from(h, 'hex')
  return got.length === want.length && timingSafeEqual(got, want)
}
export const sha = (s: string) => createHash('sha256').update(s).digest('hex')
export const token = (n = 32) => randomBytes(n).toString('base64url')
export const tempPassword = () => `${randomBytes(3).toString('hex')}-${randomBytes(3).toString('hex')}`

/** Returns true while the caller is within `max` hits per window. */
export async function allow(q: Q, key: string, max: number, minutes: number) {
  const { rows } = await q.query(
    `INSERT INTO throttle (key,n,reset_at) VALUES ($1,1,now() + $2 * interval '1 minute')
     ON CONFLICT (key) DO UPDATE SET n = CASE WHEN throttle.reset_at < now() THEN 1 ELSE throttle.n + 1 END,
       reset_at = CASE WHEN throttle.reset_at < now() THEN now() + $2 * interval '1 minute' ELSE throttle.reset_at END RETURNING n`, [key, minutes])
  return rows[0].n <= max
}
