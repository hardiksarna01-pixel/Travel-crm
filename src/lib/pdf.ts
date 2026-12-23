import type { InvoicePdf, TripPdf, ReceiptDoc } from '../pdf'

/** PDFs are drawn in a worker so typing never stutters. If the browser blocks workers, the page draws them itself. */
let worker: Worker | null | undefined, n = 0
const wait = new Map<number, { ok: (b: Blob) => void; no: (e: Error) => void }>()
function start() {
  if (worker !== undefined) return worker
  try {
    worker = new Worker(new URL('../pdf/worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => { const p = wait.get(e.data.id); wait.delete(e.data.id); if (e.data.blob) p?.ok(e.data.blob); else p?.no(new Error(e.data.error)) }
    worker.onerror = () => { worker = null; for (const p of wait.values()) p.no(new Error('worker')); wait.clear() }
  } catch { worker = null }
  return worker
}
async function draw(kind: 'trip' | 'receipt' | 'invoice', data: unknown): Promise<Blob> {
  const w = start()
  if (w) try { return await new Promise<Blob>((ok, no) => { const id = ++n; wait.set(id, { ok, no }); w.postMessage({ id, kind, data }) }) } catch (e) { console.warn('PDF worker failed, drawing on the page instead.', e) }
  const m = await import('../pdf'); return kind === 'trip' ? m.tripPdf(data as TripPdf) : kind === 'invoice' ? m.invoicePdf(data as InvoicePdf) : m.receiptPdf(data as Parameters<typeof ReceiptDoc>[0])
}
export const makeTripPdf = (t: Omit<TripPdf, 'base'>) => draw('trip', { ...t, base: location.origin })
export const makeReceipt = (d: Omit<Parameters<typeof ReceiptDoc>[0], 'base'>) => draw('receipt', { ...d, base: location.origin })
export const makeInvoice = (d: Omit<InvoicePdf, 'base'>) => draw('invoice', { ...d, base: location.origin })
