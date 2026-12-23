import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { InvoicePdf, TripPdf } from '../pdf'
import { makeInvoice, makeTripPdf } from '../lib/pdf'
import { plural } from '../../shared/format'
import { useDebounced } from '../lib/app'

const lib = () => import('pdfjs-dist').then((m) => { m.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString(); return m })
/** Shows the real PDF, page by page. Old pages stay up while the next version is drawn. */
export function PdfView({ input }: { input: Omit<TripPdf, 'base'> | Omit<InvoicePdf, 'base'> }) {
  const key = useDebounced(JSON.stringify(input), 700), box = useRef<HTMLDivElement>(null), run = useRef(0), [busy, setBusy] = useState(true), [err, setErr] = useState(''), [pages, setPages] = useState(0)
  useEffect(() => {
    const me = ++run.current; setBusy(true)
    ;(async () => {
      try {
        const d = JSON.parse(key), blob = await ('inv' in d ? makeInvoice(d) : makeTripPdf(d)); if (me !== run.current) return
        const task = (await lib()).getDocument({ data: await blob.arrayBuffer() }), pdf = await task.promise, w = Math.max(280, box.current?.clientWidth || 600), dpr = Math.min(2, window.devicePixelRatio || 1), out: HTMLCanvasElement[] = []
        for (let i = 1; i <= pdf.numPages; i++) {
          const p = await pdf.getPage(i), v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: (w * dpr) / v0.width }), c = document.createElement('canvas')
          c.width = v.width; c.height = v.height; c.className = 'w-full h-auto rounded-md shadow-soft bg-white mb-4'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Page ${i} of ${pdf.numPages}`)
          await p.render({ canvas: c, viewport: v }).promise; if (me !== run.current) return void task.destroy()
          out.push(c)
        }
        box.current?.replaceChildren(...out); setPages(pdf.numPages); setErr(''); task.destroy()
      } catch (e) { if (me === run.current) { console.error(e); setErr('The preview could not be drawn. Your work is saved. Try another design or remove the last photo you added.') } } finally { if (me === run.current) setBusy(false) }
    })()
    return () => { run.current++ }
  }, [key])
  return <div className="relative"><div className="flex items-center justify-between text-[13.5px] text-ink3 mb-2 h-5"><span>{pages ? `${plural(pages, 'page')}, A4` : ''}</span>{busy && <span className="inline-flex items-center gap-1.5" role="status"><Loader2 size={14} className="animate-spin" />Drawing PDF</span>}</div>{err && <p className="bg-chili-t text-chili rounded-xl p-3 mb-3">{err}</p>}<div ref={box}><div className="skel w-full aspect-[210/297]" /></div></div>
}
