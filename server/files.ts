import { PDFDocument } from '@cantoo/pdf-lib'

/** Checks that a PDF opens and returns how many pages it has. */
export async function readPdf(b: Buffer): Promise<number> {
  if (!b.subarray(0, 1024).includes('%PDF-')) throw new Error('This file is not a PDF.')
  const d = await PDFDocument.load(b, { ignoreEncryption: true, updateMetadata: false }).catch(() => { throw new Error('This PDF is damaged and cannot be opened.') })
  if (d.isEncrypted) throw new Error('This PDF is locked. Open it, print it to a new PDF, and add that one.')
  const n = d.getPageCount(); if (n > 60) throw new Error('This PDF has more than 60 pages. Please add only the pages the guest needs.')
  return n
}
