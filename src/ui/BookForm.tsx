import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { Plus, X } from 'lucide-react'
import type { Booking, Itinerary, Lead, ScheduleItem } from '../../shared/types'
import { isForeign, rateFor, roundTo, rupees, same, tidy } from '../../shared/currency'
import { addDays, money, todayIST, uid } from '../../shared/format'
import { span } from '../../shared/kinds'
import { netCost, priceOption } from '../../shared/pricing'
import { api } from '../lib/api'
import { oops, toast, useApp } from '../lib/app'
import { Btn, In, Modal, Pick, Rupee } from './kit'
import { CurOptions, RateIn } from './Rates'

export function ScheduleEditor({ items, total, cur, onChange, start }: { items: ScheduleItem[]; total: number; cur: string; onChange: (s: ScheduleItem[]) => void; start?: string }) {
  const sum = roundTo(items.reduce((s, i) => s + i.amount, 0), cur), t = todayIST(), before = (n: number) => (start && addDays(start, -n) > t ? addDays(start, -n) : t)
  const split = (parts: [string, number, string][]) => { let left = total; onChange(parts.map(([label, p, due], i) => { const amount = i === parts.length - 1 ? left : roundTo((total * p) / 100, cur); left = roundTo(left - amount, cur); return { id: uid(), label, amount, due } })) }
  return (
    <div><div className="flex flex-wrap items-center gap-2 mb-2"><h3 className="mr-auto">Payment schedule</h3><Btn sm onClick={() => split([['Full payment', 100, t]])}>Full now</Btn><Btn sm onClick={() => split([['Advance', 50, t], ['Balance', 50, before(7)]])}>50 / 50</Btn><Btn sm onClick={() => split([['Advance', 30, t], ['Second payment', 40, before(21)], ['Balance', 30, before(7)]])}>30 / 40 / 30</Btn></div>
      <div className="grid gap-2">{items.map((s, i) => { const set = (p: Partial<ScheduleItem>) => onChange(items.map((x, j) => (j === i ? { ...x, ...p } : x))); return <div key={s.id} className="grid grid-cols-[1fr_1fr_auto] sm:grid-cols-[1fr_140px_160px_auto] gap-2 items-end"><In label="Instalment" wrap="max-sm:col-span-2" value={s.label} onChange={(e) => set({ label: e.target.value })} /><Rupee cur={cur} label="Amount" value={s.amount} onChange={(amount) => set({ amount })} wrap="max-sm:col-start-1" /><In label="Due" type="date" value={s.due} onChange={(e) => set({ due: e.target.value })} /><Btn kind="g" aria-label={`Remove ${s.label}`} icon={<X size={16} />} onClick={() => onChange(items.filter((_, j) => j !== i))} /></div> })}</div>
      <div className="flex justify-between mt-2 text-[14px]"><button type="button" className="link inline-flex items-center gap-1" onClick={() => onChange([...items, { id: uid(), label: 'Payment', amount: Math.max(0, roundTo(total - sum, cur)), due: '' }])}><Plus size={15} />Add instalment</button>{!same(sum, total) && items.length > 0 && <span className="text-chili">Adds up to {money(sum, cur)}, not {money(total, cur)}</span>}</div></div>
  )
}
export function BookForm({ lead, it, onClose }: { lead?: Lead; it?: Itinerary; onClose: () => void }) {
  const { can, brands, brandId, settings } = useApp(), qc = useQueryClient(), nav = useNavigate(), doc = it?.doc, priced = (doc?.options || []).filter((o) => priceOption(doc!, o).total > 0)
  const [opt, setOpt] = useState(priced[0]?.id || ''), c0 = doc?.currency || lead?.currency || 'INR', fx0 = doc?.rate || rateFor(c0, settings), t0 = priced[0] ? priceOption(doc!, priced[0]).total : !lead?.value ? 0 : c0 === 'INR' ? lead.value : fx0 ? tidy(lead.value / fx0, c0) : 0, start0 = (doc && span(doc).start) || lead?.travel_date || ''
  const [f, set0] = useState({ brand_id: it?.brand_id || lead?.brand_id || brandId || brands.find((b) => b.active)?.id || '', customer: lead?.name || doc?.customer || '', phone: lead?.phone || '', email: lead?.email || '', destination: doc?.destination || lead?.destination || '', start_date: start0, end_date: doc ? span(doc).end : start0 ? addDays(start0, lead?.nights ?? 0) : '', currency: c0, fx: fx0, total: t0, cost: netCost(it?.costing) })
  const set = (p: Partial<typeof f>) => set0((x) => ({ ...x, ...p })), t = todayIST()
  const mk = (total: number, cur = f.currency): ScheduleItem[] => [{ id: uid(), label: 'Advance', amount: roundTo(total / 2, cur), due: t }, { id: uid(), label: 'Balance', amount: roundTo(total - roundTo(total / 2, cur), cur), due: start0 && addDays(start0, -7) > t ? addDays(start0, -7) : t }]
  const [sched, setSched] = useState(() => mk(t0)), [busy, setBusy] = useState(false), sum = sched.reduce((s, i) => s + i.amount, 0), abroad = isForeign(f.currency)
  const save = async () => {
    setBusy(true)
    try {
      const b = await api.post<Booking>('/bookings', { ...f, start_date: f.start_date || null, end_date: f.end_date || null, lead_id: lead?.id || it?.lead_id || null, itinerary_id: it?.id || null, schedule: sched, notes: priced.length > 1 ? `Option booked: ${priced.find((o) => o.id === opt)?.name}` : '' })
      for (const k of ['leads', 'lead', 'dashboard', 'bookings', 'itineraries']) qc.invalidateQueries({ queryKey: [k] }); toast('Booking confirmed'); nav(`/bookings/${b.id}`); onClose()
    } catch (e) { oops(e) } finally { setBusy(false) }
  }
  return (
    <Modal open size="lg" onClose={onClose} title="Confirm booking" foot={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="p" busy={busy} disabled={!f.customer.trim() || !f.total || (abroad && !f.fx) || (sched.length > 0 && !same(sum, f.total))} onClick={save}>Confirm booking</Btn></>}>
      <div className="grid sm:grid-cols-6 gap-3 mb-6">
        {!lead && !it && <Pick wrap="sm:col-span-6" label="Website" value={f.brand_id} onChange={(e) => set({ brand_id: e.target.value })}>{brands.filter((b) => b.active).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Pick>}
        {priced.length > 1 && <Pick wrap="sm:col-span-6" label="Which option did they choose?" value={opt} onChange={(e) => { setOpt(e.target.value); const v = priceOption(doc!, priced.find((o) => o.id === e.target.value)!).total; set({ total: v }); setSched(mk(v)) }}>{priced.map((o) => <option key={o.id} value={o.id}>{o.name}: {money(priceOption(doc!, o).total, f.currency)}</option>)}</Pick>}
        <In wrap="sm:col-span-3" label="Guest name" value={f.customer} onChange={(e) => set({ customer: e.target.value })} /><In wrap="sm:col-span-3" label="Phone" value={f.phone} onChange={(e) => set({ phone: e.target.value })} /><In wrap="sm:col-span-3" label="Email" type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} /><In wrap="sm:col-span-3" label="Destination" value={f.destination} onChange={(e) => set({ destination: e.target.value })} />
        <In wrap="sm:col-span-3" label="Travel starts" type="date" value={f.start_date} onChange={(e) => set({ start_date: e.target.value })} /><In wrap="sm:col-span-3" label="Travel ends" type="date" min={f.start_date} value={f.end_date} onChange={(e) => set({ end_date: e.target.value })} />
        {!priced.length && <Pick wrap="sm:col-span-3" label="Guest pays in" value={f.currency} onChange={(e) => { const currency = e.target.value; set({ currency, fx: rateFor(currency, settings) }); setSched(mk(f.total, currency)) }}><CurOptions /></Pick>}{abroad && <RateIn wrap="sm:col-span-3" cur={f.currency} value={f.fx} onChange={(fx) => set({ fx })} hint="Used for reports and margin" />}
        <Rupee cur={f.currency} wrap="sm:col-span-3" label="Total to collect" value={f.total} onChange={(total) => { set({ total }); setSched(mk(total)) }} hint={abroad && f.total && f.fx ? `About ${money(rupees(f.total, f.fx))}` : undefined} />{can('costing.view') && <Rupee wrap="sm:col-span-3" label={abroad ? 'Your net cost, in rupees' : 'Your net cost'} value={f.cost} onChange={(cost) => set({ cost })} hint={f.cost ? `Margin ${money(rupees(f.total, f.fx) - f.cost)}, before tax you pass on` : 'Fill this in to track margin'} />}
      </div>
      <ScheduleEditor items={sched} total={f.total} cur={f.currency} onChange={setSched} start={f.start_date} />
    </Modal>
  )
}
