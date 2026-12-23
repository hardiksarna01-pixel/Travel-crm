import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Plus, Search } from 'lucide-react'
import { fmtDate, money, todayIST } from '../../shared/format'
import { isForeign, roundTo } from '../../shared/currency'
import { inRupees, invoiceTitle, KIND_NAME, paise, placeName, type Invoice, type InvoiceKind } from '../../shared/invoice'
import type { Booking } from '../../shared/types'
import { api, download, qs } from '../lib/api'
import { oops, useApp, useDebounced } from '../lib/app'
import { InvoiceForm, InvoiceRow, InvoiceSheet } from '../ui/InvoiceBox'
import { Btn, Empty, ErrorCard, Page, Skel, Tag } from '../ui/kit'

const monthsBack = (n: number) => { const [y, m] = todayIST().split('-').map(Number); return Array.from({ length: n }, (_, i) => { const d = new Date(Date.UTC(y, m - 1 - i, 1)); return d.toISOString().slice(0, 7) }) }
const lastDay = (m: string) => { const [y, x] = m.split('-').map(Number); return new Date(Date.UTC(y, x, 0)).toISOString().slice(0, 10) }
const monthName = (m: string) => new Date(m + '-15').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
const cell = (v: string | number) => { const s = String(v), t = /^[=+\-@\t]/.test(s) && typeof v === 'string' ? `'${s}` : s; return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }

export default function Invoices() {
  const { can, brand, brandId } = useApp(), qc = useQueryClient(), [month, setMonth] = useState(''), [kind, setKind] = useState<'' | InvoiceKind>(''), [text, setText] = useState(''), q = useDebounced(text.trim()), [open, setOpen] = useState<Invoice | null>(null), [add, setAdd] = useState(false)
  const r = useQuery({ queryKey: ['invoices', brandId, month, kind, q], placeholderData: (p) => p, queryFn: () => api.get<{ invoices: Invoice[] }>(`/invoices${qs({ brand: brandId, kind, q, from: month && `${month}-01`, to: month && lastDay(month) })}`) })
  const bk = useQuery({ queryKey: ['bookings', open?.booking_id], enabled: !!open?.booking_id, queryFn: () => api.get<Booking & { payments: { amount: number }[] }>(`/bookings/${open!.booking_id}`).then((b) => ({ ...b, paid: roundTo(b.payments.reduce((s, p) => s + p.amount, 0), b.currency) })) })
  // Credit notes reduce the month, proformas and cancelled bills do not count.
  const l = r.data?.invoices || [], books = l.filter((i) => i.status === 'issued' && i.kind !== 'proforma' && !i.is_sample), add2 = (f: (i: ReturnType<typeof inRupees>) => number) => books.reduce((s, i) => s + (i.kind === 'credit' ? -1 : 1) * f(inRupees(i.doc, i)), 0)
  const csv = () => {
    const rows = [['Number', 'Type', 'Date', 'Website', 'Buyer', 'Buyer GSTIN', 'Place of supply', 'SAC', 'GST %', 'Taxable value', 'CGST', 'SGST', 'IGST', 'TCS', 'Total', 'Status', 'Against invoice', 'Invoice currency', 'Exchange rate', 'Total in that currency'], ...l.filter((i) => !i.is_sample && i.kind !== 'proforma').map((i) => { const s = i.kind === 'credit' ? -1 : 1, p = i.doc.buyer.state || i.doc.seller.state, x = inRupees(i.doc, i); return [i.number, invoiceTitle(i.kind, i.doc), i.issued_on, brand(i.brand_id)?.name || '', i.doc.buyer.name, i.doc.buyer.gstin, p ? `${p}-${placeName(p)}` : '', i.doc.lines[0]?.sac || '', i.doc.gst_mode === 'none' ? 0 : i.doc.gst_pct, ...[x.taxable, x.cgst, x.sgst, x.igst, x.tcs, x.total].map((n) => (s * n).toFixed(2)).map(Number), i.status, i.doc.against, i.doc.currency || 'INR', i.doc.rate || 1, s * i.total] })]
    download(new Blob(['\ufeff' + rows.map((x) => x.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }), `Invoices-${month || 'all'}.csv`)
  }
  return (
    <Page title="Invoices" actions={<><Btn icon={<Download size={16} />} disabled={!books.length} onClick={() => { try { csv() } catch (e) { oops(e) } }}>Export for your CA</Btn>{can('invoices.manage') && <Btn kind="p" icon={<Plus size={17} />} onClick={() => setAdd(true)}>New invoice</Btn>}</>}>
      {books.some((i) => isForeign(i.doc.currency)) && <p className="text-ink2 text-[14.5px] mb-2">Totals and the CA export are in rupees, at the rate on each invoice.</p>}{books.length > 0 && <dl className="card grid grid-cols-2 lg:grid-cols-4 mb-5 overflow-hidden">{([['Billed', add2((i) => i.total)], ['Taxable value', add2((i) => i.taxable)], ['GST', add2((i) => i.cgst + i.sgst + i.igst)], ['TCS', add2((i) => i.tcs)]] as const).map(([k, v], i) => <div key={k} className={`p-4 border-line ${i % 2 ? 'border-l' : ''} ${i > 1 ? 'max-lg:border-t' : ''} lg:border-l lg:first:border-l-0`}><dt className="text-ink2 text-[14px]">{k}</dt><dd className="fig text-[24px]">{money(v)}</dd></div>)}</dl>}
      <div className="flex flex-wrap gap-2 mb-4"><div className="relative w-full sm:w-72"><Search size={16} className="absolute left-2.5 top-2 text-ink3" /><input aria-label="Search invoices" className="field field-sm pl-8" placeholder="Number, buyer or GSTIN" value={text} onChange={(e) => setText(e.target.value)} /></div><select aria-label="Month" className="field field-sm !w-auto" value={month} onChange={(e) => setMonth(e.target.value)}><option value="">All months</option>{monthsBack(18).map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select><select aria-label="Type" className="field field-sm !w-auto" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="">All types</option>{Object.entries(KIND_NAME).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>
      {r.isError ? <ErrorCard e={r.error} retry={() => r.refetch()} /> : r.isPending ? <Skel h={58} /> : l.length ? <><div className="card md:hidden divide-y divide-line overflow-hidden">{l.map((i) => <InvoiceRow key={i.id} i={i} who onOpen={() => setOpen(i)} />)}</div><div className="card scroll-x max-md:hidden"><table className="w-full min-w-[760px]"><thead className="border-b border-line bg-sand"><tr>{['Number', 'Buyer', 'Date'].map((h) => <th key={h} className="th">{h}</th>)}{['Taxable', 'GST', 'Total'].map((h) => <th key={h} className="th !text-right">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{l.map((i) => <tr key={i.id} className={`hover:bg-sand cursor-pointer ${i.status === 'cancelled' ? 'text-ink3' : ''}`} onClick={() => setOpen(i)}><td className="td"><span className="flex items-center gap-2.5"><Tag sm b={brand(i.brand_id)} /><span><button type="button" className="font-medium hover:text-jamun whitespace-nowrap">{i.number}</button><span className="block text-[13.5px] text-ink3">{KIND_NAME[i.kind]}{i.status === 'cancelled' && ', cancelled'}</span></span></span></td><td className="td">{i.doc.buyer.name}{i.doc.buyer.gstin && <span className="block text-[13.5px] text-ink3">{i.doc.buyer.gstin}</span>}</td><td className="td whitespace-nowrap">{fmtDate(i.issued_on)}</td>{[i.taxable, i.cgst + i.sgst + i.igst].map((n, x) => <td key={x} className="td text-right num">{paise(n, i.doc.currency)}</td>)}<td className={`td text-right num font-[650] ${i.status === 'cancelled' ? 'line-through' : ''}`}>{i.kind === 'credit' && '- '}{money(i.total, i.doc.currency)}</td></tr>)}</tbody></table></div></>
        : <Empty art="taj" title={q || month || kind ? 'Nothing matches' : 'No invoices yet'} text={q || month || kind ? 'Try another month or search.' : 'Open a booking and choose New invoice. The guest, trip and amount are filled in for you.'} />}
      {open && (!open.booking_id || !bk.isLoading) && <InvoiceSheet inv={open} booking={bk.data} onClose={() => setOpen(null)} />}
      {add && <InvoiceForm onClose={() => setAdd(false)} onDone={(i) => { setAdd(false); qc.invalidateQueries({ queryKey: ['invoices'] }); setOpen(i) }} />}
    </Page>
  )
}
