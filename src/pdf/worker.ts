// Vite's dev client expects a window, which workers do not have. Production builds do not need this.
if (import.meta.env.DEV) (globalThis as { window?: unknown }).window ??= globalThis
const pdf = import('./index')
self.onmessage = async (e: MessageEvent) => {
  const { id, kind, data } = e.data
  try { const m = await pdf; self.postMessage({ id, blob: await (kind === 'trip' ? m.tripPdf(data) : kind === 'invoice' ? m.invoicePdf(data) : m.receiptPdf(data)) }) } catch (x) { self.postMessage({ id, error: x instanceof Error ? x.message : String(x) }) }
}
