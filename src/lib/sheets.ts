import { decodeText, parseDelimited } from '../../shared/xlsx'

export interface Table { /** The file name, with the sheet name when a workbook has more than one. */ name: string; rows: unknown[][] }
export const SHEET_TYPES = '.xlsx,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** Reads every sheet of an Excel file, or a CSV or tab separated file, inside the browser. */
export async function readTables(f: File): Promise<Table[]> {
  const base = f.name.replace(/\.\w+$/, '')
  if (/\.xls$/i.test(f.name)) throw new Error(`“${f.name}” is in the old Excel format. Open it in Excel and save it as .xlsx or CSV.`)
  if (/\.(xlsx|xlsm)$/i.test(f.name)) {
    const { default: read } = await import('read-excel-file/browser')
    const sheets = await read(f).catch(() => { throw new Error(`“${f.name}” could not be read. If it has a password, remove it and try again.`) })
    const full = sheets.map((s) => ({ name: s.sheet, rows: s.data.filter((r) => r.some((c) => c !== null && String(c).trim() !== '')) as unknown[][] })).filter((s) => s.rows.length > 0)
    return full.map((s) => ({ name: full.length > 1 ? `${base}, ${s.name}` : base, rows: s.rows }))
  }
  if (f.size > 3e7) throw new Error(`“${f.name}” is over 30 MB. Split it into smaller files.`)
  const rows = parseDelimited(decodeText(new Uint8Array(await f.arrayBuffer()))); return rows.length ? [{ name: base, rows }] : []
}
