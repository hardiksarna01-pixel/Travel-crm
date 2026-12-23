import type { DocFile } from '../../shared/types'
import { isBuiltIn, photoPath } from '../../shared/photos'
export class ApiError extends Error { constructor(public status: number, m: string) { super(m) } }
async function call<T>(method: string, path: string, data?: unknown): Promise<T> {
  let r: Response
  const raw = data instanceof Blob
  try { r = await fetch('/api' + path, { method, headers: { 'x-crm': '1', ...(data !== undefined && !raw ? { 'content-type': 'application/json' } : {}) }, body: data === undefined ? undefined : raw ? data : JSON.stringify(data) }) }
  catch { throw new ApiError(0, 'You are offline. Check your connection and try again.') }
  const j = await r.json().catch(() => null)
  if (!r.ok) {
    if (r.status === 401 && !path.startsWith('/login')) window.dispatchEvent(new Event('signed-out'))
    throw new ApiError(r.status, j?.error || 'The server did not respond properly. Please try again.')
  }
  return j as T
}
export const api = {
  get: <T,>(p: string) => call<T>('GET', p), post: <T,>(p: string, d: unknown = {}) => call<T>('POST', p, d), put: <T,>(p: string, d: unknown) => call<T>('PUT', p, d),
  patch: <T,>(p: string, d: unknown) => call<T>('PATCH', p, d), del: <T,>(p: string) => call<T>('DELETE', p),
}
export const qs = (o: Record<string, string | number | undefined | null | false>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v) p.set(k, String(v)); const s = p.toString(); return s ? '?' + s : '' }

/** Shrinks photos in the browser so uploads stay fast on mobile data. */
export async function uploadImage(file: File, kind: 'photo' | 'logo' | 'scan' = 'photo'): Promise<string> {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('This file is not an image we can read. Use JPG or PNG.') })
  const max = kind === 'logo' ? 600 : 1800, k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); const x = c.getContext('2d')!
  if (kind !== 'logo') { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height) }
  x.drawImage(bmp, 0, 0, c.width, c.height)
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Could not read this image.'))), kind === 'logo' ? 'image/png' : 'image/jpeg', 0.82))
  return (await api.post<{ id: string }>(`/library?kind=${kind}&name=${encodeURIComponent(file.name)}`, blob)).id
}
/** A ticket, voucher or form. PDFs keep every page, pictures become one page. */
export async function uploadDoc(f: File): Promise<DocFile> {
  if (f.type.startsWith('image/')) return { id: await uploadImage(f, 'scan'), name: f.name.replace(/\.\w+$/, '').slice(0, 120), kind: 'image', pages: 1 }
  if (f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) throw new Error(`“${f.name}” is not a PDF or picture. Save it as a PDF first.`)
  if (f.size > 4.2e6) throw new Error(`“${f.name}” is over 4 MB. Please use a smaller PDF.`)
  return api.post<DocFile>(`/library/file?name=${encodeURIComponent(f.name)}`, f)
}
/** Works for uploaded photos and for the built-in ones, whose id starts with p: */
export const mediaUrl = (id: string, small = false) => (isBuiltIn(id) ? photoPath(id, small) : `/api/media/${id}`)
export function download(blob: Blob, name: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000) }
export const fileSafe = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 70) || 'itinerary'
export async function copyText(s: string) { try { await navigator.clipboard.writeText(s) } catch { const t = document.createElement('textarea'); t.value = s; document.body.append(t); t.select(); document.execCommand('copy'); t.remove() } }
