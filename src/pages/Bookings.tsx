import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Plus, Search } from 'lucide-react'
import type { Booking } from '../../shared/types'
import { fmtDate, money, moneyShort, plural, todayIST } from '../../shared/format'
import { nextDue } from '../../shared/whatsapp'
import { api, qs } from '../lib/api'
import { useApp, useDebounced } from '../lib/app'
import { BookForm } from '../ui/BookForm'
import { Btn, Empty, ErrorCard, Page, Skel, Tag } from '../ui/kit'

export const BK: Record<Booking['status'], [string, string]> = { confirmed: ['Confirmed', 'bg-teal-t text-teal'], travelling: ['Travelling', 'bg-gold-t text-gold2'], completed: ['Completed', 'bg-leaf-t text-leaf'], cancelled: ['Cancelled', 'bg-chili-t text-chili'] }
export const BkStatus = ({ s }: { s: Booking['status'] }) => <span className={`chip ${BK[s][1]}`}>{BK[s][0]}</span>
export const PaidBar = ({ paid, total }: { paid: number; total: number }) => <span className="block h-1.5 rounded-full bg-[#f0e2d4] overflow-hidden" role="img" aria-label={`${total ? Math.min(100, Math.round((paid / total) * 100)) : 0}% paid`}><span className="block h-full bg-leaf rounded-full" style={{ width: `${total ? Math.min(100, (paid / total) * 100) : 0}%` }} /></span>

export default function Bookings() {
  const { can, brand, brandId } = useApp(), [status, setStatus] = useState(''), [text, setText] = useState(''), q = useDebounced(text.trim()), [add, setAdd] = useState(false)
  const r = useQuery({ queryKey: ['bookings', brandId, status, q], queryFn: () => api.get<{ bookings: Booking[] }>(`/bookings${qs({ brand: brandId, status, q })}`), placeholderData: (p) => p })
  const l = r.data?.bookings || [], live = l.filter((b) => b.status !== 'cancelled'), t = todayIST(), due = live.map((b) => [b, nextDue(b)] as const), late = due.filter(([, n]) => n?.due && n.due < t)
  const sum = [['Booked value', live.reduce((s, b) => s + b.total, 0)], ['Received', live.reduce((s, b) => s + b.paid, 0)], ['Still to collect', live.reduce((s, b) => s + Math.max(0, b.total - b.paid), 0)], ['Overdue', late.reduce((s, [, n]) => s + n!.amount, 0)]] as const
  return (
    <Page title="Bookings" actions={can('bookings.manage') ? <Btn kind="p" icon={<Plus size={17} />} onClick={() => setAdd(true)}>Add booking</Btn> : undefined}>
      {l.length > 0 && <dl className="card grid grid-cols-2 lg:grid-cols-4 mb-5 overflow-hidden">{sum.map(([k, v], i) => <div key={k} className={`p-4 border-line ${i % 2 ? 'border-l' : ''} ${i > 1 ? 'max-lg:border-t' : ''} lg:border-l lg:first:border-l-0`}><dt className="text-ink2 text-[14px]">{k}</dt><dd className={`fig text-[24px] ${k === 'Overdue' && v > 0 ? 'text-chili' : ''}`} title={money(v)}>{moneyShort(v)}</dd></div>)}</dl>}
      <div className="flex flex-wrap gap-2 mb-4"><div className="relative w-full sm:w-72"><Search size={16} className="absolute left-2.5 top-2 text-ink3" /><input aria-label="Search bookings" className="field field-sm pl-8" placeholder="Guest, phone or destination" value={text} onChange={(e) => setText(e.target.value)} /></div><select aria-label="Status" className="field field-sm !w-auto" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Any status</option>{Object.entries(BK).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select></div>
      {r.isError ? <ErrorCard e={r.error} retry={() => r.refetch()} /> : r.isPending ? <Skel /> : l.length ? <div className="card divide-y divide-line overflow-hidden">{due.concat(l.filter((b) => b.status === 'cancelled').map((b) => [b, null] as const)).map(([b, n]) => <Link key={b.id} to={`/bookings/${b.id}`} className="grid grid-cols-[1fr_auto] md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_110px] gap-x-5 gap-y-1.5 items-center px-4 py-3 hover:bg-sand">
        <div className="min-w-0"><div className="flex items-center gap-2"><Tag b={brand(b.brand_id)} /><b className="font-medium truncate">{b.customer}</b></div><div className="text-[14px] text-ink2 truncate">{b.destination || 'Destination not set'}</div></div>
        <div className="text-[14px] max-md:order-3">{b.start_date ? <>{fmtDate(b.start_date)}{b.end_date && b.end_date !== b.start_date && <span className="text-ink3"> to {fmtDate(b.end_date, { year: false })}</span>}</> : <span className="text-ink3">Dates open</span>}</div>
        <div className="max-md:col-span-2 max-md:order-4"><div className="flex justify-between text-[14px] mb-1"><span className="num">{money(b.paid)} <span className="text-ink3">of {money(b.total)}</span></span></div><PaidBar paid={b.paid} total={b.total} />{n && <div className={`text-[13px] mt-1 ${n.due && n.due < t ? 'text-chili font-medium' : 'text-ink3'}`}>{money(n.amount)} {n.due ? `${n.due < t ? 'was due' : 'due'} ${fmtDate(n.due, { year: false })}` : 'to collect'}</div>}</div>
        <div className="justify-self-end max-md:order-2"><BkStatus s={b.status} /></div></Link>)}</div>
        : <Empty art="taj" title={q || status ? 'Nothing matches' : 'No bookings yet'} text={q || status ? 'Try another search or status.' : 'When a guest says yes, open their lead or itinerary and choose Confirm booking. Payments and dates are tracked here.'} />}
      {l.length === 500 && <p className="text-ink3 text-center mt-3">Showing the latest {plural(500, 'booking')}. Search to find older ones.</p>}
      {add && <BookForm onClose={() => setAdd(false)} />}
    </Page>
  )
}
