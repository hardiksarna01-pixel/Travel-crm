import type { Row } from './db'

/** Freely licensed photographs from Wikimedia Commons. Only licences that allow commercial use are returned, always with the credit they ask for. */
export interface Found { title: string; name: string; thumb: string; url: string; w: number; h: number; by: string; lic: string; page: string }
const API = 'https://commons.wikimedia.org/w/api.php', UA = { 'user-agent': 'TravelCRM/1.0 (itinerary photo search)' }
const text = (s = '') => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim()
export const okLicence = (l: string) => /^(cc0|public domain|pdm|cc[ -]by([ -]sa)?[ -][\d.]+)/i.test(l) && !/\b(nc|nd)\b/i.test(l)

async function ask(p: Record<string, string>): Promise<Row[]> {
  const r = await fetch(`${API}?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiextmetadatafilter: 'Artist|LicenseShortName|ImageDescription|Assessments', ...p })}`, { headers: UA, signal: AbortSignal.timeout(9000) })
  if (!r.ok) throw new Error(`Commons ${r.status}`)
  return ((await r.json()) as Row).query?.pages || []
}
export const shape = (p: Row): Found | null => {
  const i = p.imageinfo?.[0], m = i?.extmetadata || {}, lic = text(m.LicenseShortName?.value)
  if (!i || !/jpeg|png/.test(i.mime) || !okLicence(lic) || !i.thumburl) return null
  const by = text(m.Artist?.value).replace(/^(photo(graph)?( by)?:?|user:)\s*/i, '').slice(0, 70) || 'Wikimedia Commons'
  return { title: p.title, name: p.title.replace(/^File:/, '').replace(/\.\w+$/, '').replace(/_/g, ' '), thumb: i.thumburl, url: i.url, w: i.width, h: i.height, by, lic, page: i.descriptionurl }
}
export async function searchPhotos(q: string, n = 24): Promise<Found[]> {
  const pages = await ask({ generator: 'search', gsrsearch: `${q} filetype:bitmap`, gsrnamespace: '6', gsrlimit: String(Math.min(50, n * 2)), iiurlwidth: '500' })
  // Travel pages want landscape photos that are big enough to print.
  return pages.sort((a, b) => a.index - b.index).map(shape).filter((x): x is Found => !!x && x.w >= 1000 && x.w / x.h >= 1.1 && x.w / x.h <= 2.4).slice(0, n)
}
export async function fetchPhoto(title: string): Promise<{ found: Found; bytes: Buffer } | null> {
  const p = (await ask({ titles: title, iiurlwidth: '1280' }))[0], found = p && shape(p); if (!found || new URL(found.thumb).hostname !== 'upload.wikimedia.org') return null
  const r = await fetch(found.thumb, { headers: UA, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(`Photo ${r.status}`)
  return { found, bytes: Buffer.from(await r.arrayBuffer()) }
}
