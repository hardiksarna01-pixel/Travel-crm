import { strToU8, zipSync } from 'fflate'

export type Cell = string | number | null | undefined
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const col = (n: number): string => (n >= 26 ? col(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + (n % 26))

/** An Excel workbook with one sheet: bold headings that stay in view, filters, and column widths that fit. Text is stored as text, so nothing in it can run as a formula and phone numbers keep every digit. */
export function toXlsx(rows: Cell[][], sheet = 'Leads'): Uint8Array {
  const w = (rows[0] || []).map((_, i) => Math.min(48, Math.max(9, ...rows.slice(0, 300).map((r) => String(r[i] ?? '').split('\n')[0].length + 2)))), last = `${col(Math.max(0, w.length - 1))}${Math.max(1, rows.length)}`
  const body = rows.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => v === null || v === undefined || v === '' ? '' : typeof v === 'number' && Number.isFinite(v) ? `<c r="${col(x)}${y + 1}"${y ? '' : ' s="1"'}><v>${v}</v></c>` : `<c r="${col(x)}${y + 1}" t="inlineStr" s="${y ? 0 : 1}"><is><t xml:space="preserve">${esc(String(v)).slice(0, 32000)}</t></is></c>`).join('')}</row>`).join('')
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', pkg = 'http://schemas.openxmlformats.org/package/2006', name = esc(sheet.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))
  const f: Record<string, string> = {
    '[Content_Types].xml': `<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${w.map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${x}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`,
  }
  return zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, strToU8(head + v)])))
}

/** Comma separated text. A leading =, +, - or @ is quoted so a spreadsheet never runs it, except in plain phone numbers. */
export function toCsv(rows: Cell[][]): string {
  const cell = (v: Cell) => { let s = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s.-]+$/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s }
  return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')
}

/** Reads comma, semicolon or tab separated text, with quoted cells and line breaks inside cells. */
export function parseDelimited(text: string): string[][] {
  const t = text.replace(/^\ufeff/, ''), first = t.slice(0, (t + '\n').search(/\r?\n/)), n = (c: string) => first.split(c).length
  const sep = n('\t') > 1 && n('\t') >= n(',') ? '\t' : n(';') > n(',') ? ';' : ','
  const rows: string[][] = []; let row: string[] = [], cur = '', q = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++ } else q = false } else cur += c }
    else if (c === '"' && !cur) q = true
    else if (c === sep) { row.push(cur); cur = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = '' }
    else cur += c
  }
  if (cur || row.length) { row.push(cur); rows.push(row) }
  return rows.filter((r) => r.some((x) => x.trim()))
}
/** Text files from ad platforms are often UTF-16. */
export function decodeText(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b)
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b) } catch { return new TextDecoder('windows-1252').decode(b) }
}
