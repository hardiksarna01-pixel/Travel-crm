/** Loads the PDF reader only when a PDF is opened. */
export const pdfjs = () => import('pdfjs-dist').then((m) => { m.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString(); return m })
