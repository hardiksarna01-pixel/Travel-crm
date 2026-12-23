import type { AiOffer } from '../../server/ai'
import { decodeText } from '../../shared/xlsx'
import { uid } from '../../shared/format'
import { blankOffer, readSheet, readText, type Batch, type Draft } from '../../shared/vendor'
import { pdfjs } from './pdfjs'
import { readTables } from './sheets'

export const VENDOR_TYPES = '.pdf,.docx,.xlsx,.csv,.txt,.zip,.jpg,.jpeg,.png,.webp,image/*'
export interface AiFile { mime: 'application/pdf' | 'image/jpeg'; data: string }
/** One thing the user added, and what was found in it. */
export interface Read { id: string; name: string; /** What was read, for a second look by AI. */ text: string; file?: AiFile; batches: Batch[]; /** Why nothing was found. */ problem: '' | 'scan' | 'none' | 'error'; note: string }
const made = (name: string, text: string, batches: Batch[], p: Partial<Read> = {}): Read => ({ id: uid(), name, text, batches: batches.filter((b) => b.offers.length), problem: batches.some((b) => b.offers.length) ? '' : 'none', note: '', ...p })

const b64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('This file could not be read.')); r.readAsDataURL(b) })
async function shrink(f: Blob): Promise<AiFile> {
  const bmp = await createImageBitmap(f).catch(() => { throw new Error('This picture could not be opened. Save it as JPG or PNG.') }), k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height)
  return { mime: 'image/jpeg', data: await b64(await new Promise<Blob>((ok, no) => c.toBlob((b) => b ? ok(b) : no(new Error('This picture could not be read.')), 'image/jpeg', .85))) }
}
/** Text of a PDF, line by line. Pieces far apart on one line are kept apart, so table columns stay readable. */
async function pdfText(data: ArrayBuffer): Promise<string> {
  const task = (await pdfjs()).getDocument({ data }), pdf = await task.promise, out: string[] = []
  try {
    for (let n = 1; n <= Math.min(pdf.numPages, 40); n++) {
      const items = (await (await pdf.getPage(n)).getTextContent()).items.flatMap((i) => 'str' in i && i.str.trim() ? [{ s: i.str, x: i.transform[4] as number, y: i.transform[5] as number, w: i.width, h: Math.abs(i.transform[3] as number) || i.height || 10 }] : []).sort((a, b) => b.y - a.y || a.x - b.x)
      let y = NaN, end = 0, line = '', h = 10; const row: typeof items = []
      const flush = () => { row.sort((a, b) => a.x - b.x); line = ''; end = 0; for (const i of row) { const gap = i.x - end; line += !line ? i.s : gap > i.h * 1.6 ? `  ${i.s}` : gap > i.h * .12 && !/\s$/.test(line) ? ` ${i.s}` : i.s; end = i.x + i.w } if (line.trim()) out.push(line.trim()); row.length = 0 }
      for (const i of items) { if (row.length && Math.abs(i.y - y) > Math.max(2, h * .45)) { flush(); if (y - i.y > h * 2.2) out.push('') } if (!row.length) { y = i.y; h = i.h } row.push(i) }
      flush(); out.push('')
    }
  } finally { task.destroy() }
  return out.join('\n').trim()
}
async function docxText(b: Uint8Array): Promise<string> {
  const { unzipSync } = await import('fflate'), f = unzipSync(b, { filter: (x) => x.name === 'word/document.xml' && x.originalSize < 3e7 })['word/document.xml']; if (!f) throw new Error('This Word file has no text.')
  const x = new DOMParser().parseFromString(new TextDecoder().decode(f), 'application/xml'), para = (p: Element) => [...p.getElementsByTagName('*')].map((n) => n.localName === 't' ? n.textContent : n.localName === 'tab' || n.localName === 'br' ? (n.localName === 'br' ? '\n' : '  ') : '').join('')
  const walk = (e: Element): string[] => [...e.children].flatMap((n) => n.localName === 'p' ? [para(n)] : n.localName === 'tbl' ? [...n.children].filter((r) => r.localName === 'tr').map((r) => [...r.children].filter((c) => c.localName === 'tc').map((c) => walk(c).join(' ').trim()).filter(Boolean).join('  ')) : n.localName === 'sdt' || n.localName === 'sdtContent' ? walk(n) : [])
  return walk(x.getElementsByTagNameNS('*', 'body')[0]).join('\n').trim()
}

export async function readVendorFile(f: File, deep = false): Promise<Read[]> {
  const name = f.name, ext = /\.(\w+)$/.exec(name)?.[1].toLowerCase() || ''
  try {
    if (f.size > 4e7) throw new Error('This file is over 40 MB. Split it or export a smaller copy.')
    if (f.type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp'].includes(ext)) return [made(name, '', [], { file: await shrink(f), problem: 'scan', note: 'A picture. AI reads the text in it.' })]
    if (ext === 'pdf') {
      const text = await pdfText(await f.arrayBuffer()).catch(() => { throw new Error('This PDF could not be opened. If it has a password, remove it first.') }), file = f.size < 4e6 ? { mime: 'application/pdf' as const, data: await b64(f) } : undefined
      if (text.replace(/\s/g, '').length < 80) return [made(name, '', [], { file, problem: file ? 'scan' : 'error', note: file ? 'A scanned PDF. AI reads the text in it.' : 'A scanned PDF over 4 MB. Export a smaller copy so AI can read it.' })]
      return [made(name, text, readText(text, name), { file })]
    }
    if (ext === 'docx') { const t = await docxText(new Uint8Array(await f.arrayBuffer())); return [made(name, t, readText(t, name))] }
    if (ext === 'txt') { const t = decodeText(new Uint8Array(await f.arrayBuffer())); return [made(name, t, readText(t, name))] }
    if (['xlsx', 'xlsm', 'xls', 'csv', 'tsv'].includes(ext)) return (await readTables(f)).map((t) => made(t.name, t.rows.map((r) => r.map((c) => c instanceof Date ? c.toISOString().slice(0, 10) : String(c ?? '')).join('\t')).join('\n').slice(0, 60000), readSheet(t.rows, t.name)))
    if (ext === 'zip' && !deep) {
      const { unzipSync } = await import('fflate'); let n = 0, size = 0
      const files = unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: (x) => { const ok = /\.(pdf|docx|xlsx|csv|txt|jpe?g|png|webp)$/i.test(x.name) && !/(^|\/)(\.|__MACOSX)/.test(x.name) && n < 60 && size + x.originalSize < 1.5e8; if (ok) { n++; size += x.originalSize } return ok } })
      const out: Read[] = []; for (const [k, v] of Object.entries(files)) out.push(...await readVendorFile(new File([v as BlobPart], k.split('/').pop()!, { type: '' }), true))
      if (!out.length) throw new Error('Nothing in this zip can be read.'); return out
    }
    throw new Error(ext === 'doc' ? 'Old Word format. Save it as .docx or PDF.' : 'This type of file cannot be read. Use PDF, Word, Excel, CSV, text or a picture.')
  } catch (e) { return [made(name, '', [], { problem: 'error', note: e instanceof Error ? e.message : 'This file could not be read.' })] }
}

const day = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) ? s : ''
/** Sends one thing to the AI and turns the answer into the same shape as our own reader. */
export async function aiRead(r: Read): Promise<Batch[]> {
  const res = await fetch('/api/ai/offers', { method: 'POST', headers: { 'x-crm': '1', 'content-type': 'application/json' }, body: JSON.stringify(r.text ? { text: r.text.slice(0, 60000) } : { files: r.file ? [r.file] : [] }) })
  let j: { offers?: AiOffer[]; error?: string }; try { j = JSON.parse((await res.text()).trim().split('\n').pop()!) } catch { throw new Error('The AI did not finish. Please try again.') }
  if (!j.offers) throw new Error(j.error || 'The AI did not finish. Please try again.')
  const by = new Map<string, Batch>()
  for (const o of j.offers) {
    const d: Draft = blankOffer({ kind: o.kind, tour: o.fixed_departure ? 'group' : 'private', title: o.title.slice(0, 160) || o.destination || 'Package', destination: o.destination, nights: o.nights, price: Math.max(0, o.price), currency: o.currency, unit: o.unit, valid_from: day(o.valid_from), valid_to: day(o.valid_to), departures: o.departures.filter((x) => day(x.date)).map((x) => ({ id: uid(), date: x.date, seats: x.seats, price: x.price, note: '' })), days: o.days.map((x) => ({ title: x.title, city: x.city, text: x.text, activities: x.activities, meals: { b: x.breakfast, l: x.lunch, d: x.dinner } })), hotels: o.hotels, rates: o.rates, inclusions: o.inclusions, exclusions: o.exclusions, notes: o.notes, from: o.departs_from, flight: o.flight, min: Math.max(0, o.minimum_guests), source: r.name, raw: r.text })
    const k = o.vendor_name || o.vendor_phone, b = by.get(k) || { sender: { name: o.vendor_name, phone: o.vendor_phone, email: o.vendor_email }, offers: [] }; b.offers.push(d); by.set(k, b)
  }
  return [...by.values()]
}
