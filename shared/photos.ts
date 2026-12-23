import type { Day, ItineraryDoc, Sight } from './types'
import data from './photos.json'

/** A built-in photograph. `m` holds phrases that identify it; a phrase starting with ~ also needs the place (`at`) to appear nearby. */
export interface Photo { id: string; name: string; at: string; m: string[]; low?: boolean; /** How far across the subject stands, in percent, for upright crops. */ x?: number; cover?: string[]; by: string; lic: string; url: string }
export const PHOTOS = data as Photo[]
const byId = new Map(PHOTOS.map((p) => [p.id, p]))
const norm = (s: string) => ` ${s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim()} `
const KEYS = PHOTOS.map((p) => ({ p, at: p.at.split('|').map(norm).filter((x) => x.trim()), m: p.m.map((x) => ({ near: x.startsWith('~'), t: norm(x.replace(/^~/, '')) })) }))

/** Finds the photo that best fits an activity. `ctx` is where it happens: city, destination and day title. */
export function photoFor(text: string, ctx = ''): Photo | undefined {
  const t = norm(text), c = norm(ctx); let best: Photo | undefined, top = 0
  for (const k of KEYS) {
    const here = k.at.some((a) => c.includes(a) || t.includes(a)); let s = 0
    for (const m of k.m) if (t.includes(m.t) && (!m.near || here)) s = Math.max(s, m.t.length + (here ? 40 : 0))
    if (s > top) { top = s; best = k.p }
  }
  return best
}
export const isBuiltIn = (ref: string) => ref.startsWith('p:')
export const photoPath = (ref: string, small = false) => `/photos/${small ? 's/' : ''}${ref.slice(2)}.jpg`
/** CSS object-position that keeps the subject in view. */
export const focus = (ref?: string | null) => `${(ref && isBuiltIn(ref) && byId.get(ref.slice(2))?.x) || 50}% 50%`
export const creditOf = (ref: string, doc?: Pick<ItineraryDoc, 'credits'>) => { const p = isBuiltIn(ref) ? byId.get(ref.slice(2)) : null; return p ? `${p.by} (${p.lic})` : doc?.credits?.[ref] || '' }

export function coverRef(doc: Pick<ItineraryDoc, 'cover_media_id' | 'pictures' | 'destination' | 'title'> & { highlights?: string[] }): string | null {
  if (doc.cover_media_id) return doc.cover_media_id === 'art' ? null : doc.cover_media_id
  if (doc.pictures === 'art') return null
  const d = norm(`${doc.destination} ${doc.title}`), hit = PHOTOS.map((p) => [p, Math.max(0, ...(p.cover || []).filter((c) => d.includes(norm(c))).map((c) => c.length))] as const).filter((x) => x[1]).sort((a, b) => b[1] - a[1])[0]
  if (hit) return `p:${hit[0].id}`
  for (const x of [doc.destination, ...(doc.highlights || [])]) { const p = photoFor(x, doc.destination); if (p && !p.low) return `p:${p.id}` }
  return null
}
export interface Pic { ref: string; label: string }
export interface DayPics { main: string | null; mainLabel: string; cards: Pic[]; rest: string[] }
/** Each day's lead picture, captioned pictures for its activities, and the activities left to list as text. */
export function dayPics(doc: ItineraryDoc, cards = 3): DayPics[] {
  const used = new Set<string>([coverRef(doc) || '']), shown = new Set<string>()
  return doc.days.map((d) => {
    if (!doc.show.dayArt) return { main: d.media_id, mainLabel: '', cards: [], rest: d.activities }
    const all = d.activities.map((a) => ({ label: a, ...pickFor(d, a, doc) })), good = all.filter((p) => p.ref && !p.low), seen = new Set<string>()
    const list = (good.length ? good : all.filter((p) => p.ref)).filter((p) => !seen.has(p.ref!) && seen.add(p.ref!) && (p.own || !shown.has(p.ref!))) as (Pic & { low: boolean })[]
    let main = d.media_id, mainLabel = ''
    if (!main && list.length) { const i = Math.max(0, list.findIndex((p) => !used.has(p.ref))), [m] = list.splice(i, 1); main = m.ref; mainLabel = m.label }
    if (!main && doc.pictures !== 'art') { const p = photoFor(d.title, `${d.city} ${doc.destination}`) || photoFor(d.city, doc.destination); if (p && !shown.has(`p:${p.id}`)) main = `p:${p.id}` }
    if (main) { used.add(main); shown.add(main) }
    const c = list.filter((p) => p.ref !== main).slice(0, cards).map(({ ref, label }) => ({ ref, label })); c.forEach((p) => { used.add(p.ref); shown.add(p.ref) })
    return { main, mainLabel, cards: c, rest: d.activities.filter((a) => !c.some((p) => p.label === a)) }
  })
}
/** The picture for one activity: the one staff chose, or the best built-in match. */
export function pickFor(d: Day, a: string, doc: ItineraryDoc): { ref: string | null; low: boolean; own?: boolean } {
  const own = d.pics?.[a]; if (own !== undefined) return { ref: own || null, low: false, own: true }
  if (doc.pictures === 'art') return { ref: null, low: false }
  const p = photoFor(a, `${d.city} ${d.title} ${doc.destination}`); return { ref: p ? `p:${p.id}` : null, low: !!p?.low }
}
/** Everyone whose photo appears, for the credit line that the licences ask for. */
export function photoCredits(doc: ItineraryDoc, cards = 3): Credit[] {
  const refs = [coverRef(doc), ...dayPics(doc, cards).flatMap((d) => [d.main, ...d.cards.map((c) => c.ref)]), ...doc.sights.map((s) => sightPic(s, doc))].filter(Boolean) as string[]
  const out: Credit[] = []
  for (const r of new Set(refs)) {
    const text = creditOf(r, doc), url = isBuiltIn(r) ? byId.get(r.slice(2))?.url || '' : '', had = out.find((c) => c.text === text)
    if (had) { if (url) had.more.push(url) } else if (text) out.push({ text, url, more: [] })
  }
  return out
}
/** `more` holds links to further photos by the same person. */
export interface Credit { text: string; url: string; more: string[] }
export function sightPic(s: Sight, doc: Pick<ItineraryDoc, 'pictures' | 'destination'>): string | null {
  if (s.pic !== undefined) return s.pic || null
  const p = doc.pictures === 'art' ? null : photoFor(s.title, `${s.place} ${doc.destination}`); return p ? `p:${p.id}` : null
}
