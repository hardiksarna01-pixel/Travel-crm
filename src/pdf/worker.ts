import { receiptPdf, tripPdf } from './index'
self.onmessage = async (e: MessageEvent) => {
  const { id, kind, data } = e.data
  try { self.postMessage({ id, blob: await (kind === 'trip' ? tripPdf(data) : receiptPdf(data)) }) } catch (x) { self.postMessage({ id, error: x instanceof Error ? x.message : String(x) }) }
}
