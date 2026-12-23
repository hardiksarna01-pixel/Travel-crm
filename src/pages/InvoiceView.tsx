import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { FileDown, MessageCircle } from 'lucide-react'
import type { Brand } from '../../shared/types'
import { roundTo } from '../../shared/currency'
import { fmtDate, money, phoneDigits } from '../../shared/format'
import { invoiceSum, invoiceTitle, type Invoice } from '../../shared/invoice'
import { payIn, payName, payRows, upiLink } from '../../shared/pay'
import { api, download, fileSafe, mediaUrl } from '../lib/api'
import { makeInvoice } from '../lib/pdf'
import { oops } from '../lib/app'
import { Btn, ErrorCard, Skel } from '../ui/kit'
import { PdfView } from '../ui/PdfView'

type Data = { invoice: Pick<Invoice, 'kind' | 'number' | 'status' | 'issued_on' | 'doc' | 'is_sample'>; brand: Brand }
/** What the guest opens from an invoice link. */
export default function InvoiceView() {
  const { token } = useParams(), q = useQuery({ queryKey: ['public-invoice', token], queryFn: () => api.get<Data>(`/public/invoice/${token}`), refetchOnWindowFocus: false, staleTime: Infinity }), [busy, setBusy] = useState(false)
  useEffect(() => { if (q.data) document.title = `${q.data.invoice.number}, ${q.data.brand.name}` }, [q.data])
  if (q.isError) return <div className="px-4 py-16"><ErrorCard e={q.error} retry={() => q.refetch()} /></div>
  if (!q.data) return <div className="max-w-3xl mx-auto p-6"><Skel n={2} h={180} /></div>
  const { invoice: i, brand: b } = q.data, t = invoiceSum(i.doc), cur = i.doc.currency, bal = Math.max(0, roundTo(t.total - i.doc.received, cur)), dead = i.status === 'cancelled', wa = phoneDigits(b.whatsapp || b.phone), pay = bal > 0 ? payIn(b.pay, cur) : []
  const save = async () => { setBusy(true); try { download(await makeInvoice({ inv: i, brand: b }), `${fileSafe(i.number)}.pdf`) } catch (e) { oops(e) } finally { setBusy(false) } }
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 text-[16px]">
      <header className="flex items-center justify-between gap-3 mb-6">{b.logo_id ? <img src={mediaUrl(b.logo_id)} alt={b.name} className="h-10 max-w-52 object-contain" /> : <b className="head text-[21px]" style={{ color: b.color }}>{b.name}</b>}{wa && <a className="btn btn-s" href={`https://wa.me/${wa}?text=${encodeURIComponent(`Hi, about invoice ${i.number}`)}`} target="_blank" rel="noreferrer"><MessageCircle size={17} className="text-[#157347]" />Ask a question</a>}</header>
      <section className="card p-5 sm:p-7 mb-5" style={{ borderTop: `5px solid ${b.color}` }}><p className="text-ink2">{invoiceTitle(i.kind, i.doc)} {i.number} for {i.doc.buyer.name}, {fmtDate(i.issued_on)}</p>{dead ? <p className="text-chili font-medium mt-2 text-[18px]">This invoice has been cancelled. Please do not pay it.</p> : <><p className="fig text-[40px] leading-tight mt-1">{i.kind !== 'credit' && !bal ? 'Paid in full' : money(i.kind === 'credit' ? t.total : bal, cur)}</p><p className="text-ink2">{i.kind === 'credit' ? 'Credited to you' : i.doc.received ? (bal ? `Balance of ${money(t.total, cur)}. We have received ${money(i.doc.received, cur)}.` : `Total ${money(t.total, cur)}. Thank you.`) : i.doc.due_on ? `Please pay by ${fmtDate(i.doc.due_on)}` : i.doc.trip}</p></>}<Btn kind="s" className="mt-4" busy={busy} icon={<FileDown size={17} />} onClick={save}>Download PDF</Btn></section>
      {pay.length > 0 && <section className="mb-6"><h2 className="mb-3">How to pay</h2><div className="grid sm:grid-cols-2 gap-4">{pay.map((m) => <div key={m.id} className="card p-5"><h3 className="mb-1.5">{payName(m)}</h3><dl className="grid gap-1 text-[15px]">{payRows(m).map(([k, v]) => <div key={k} className="flex gap-3"><dt className="text-ink3 w-32 shrink-0">{k}</dt><dd className="font-medium select-all break-all">{v}</dd></div>)}</dl>{m.note && <p className="text-ink2 text-[15px] mt-1">{m.note}</p>}{m.kind === 'upi' && <a className="btn text-white mt-3 sm:hidden" style={{ background: b.color }} href={upiLink(m.upi, m.holder || b.name, bal, i.number)}>Pay {money(bal)} by UPI</a>}{m.kind === 'link' && <a className="btn text-white mt-3" style={{ background: b.color }} href={m.url} target="_blank" rel="noreferrer">Pay online</a>}</div>)}</div></section>}
      <PdfView input={{ inv: i, brand: b }} />
    </div>
  )
}
