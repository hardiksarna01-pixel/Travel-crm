import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { CalendarDays, MapPlus, MessageCircle, Pencil, Plus, Trash2, X } from 'lucide-react'
import { fmtDate, money, phoneDigits, plural, todayIST, uid } from '../../shared/format'
import { KIND_KEYS, KINDS } from '../../shared/kinds'
import type { Kind } from '../../shared/types'
import { CURRENCIES, expired, inr, openDates, shown, UNITS, type Draft, type Offer, type Unit, type Vendor } from '../../shared/vendor'
import { api } from '../lib/api'
import { oops, toast, useApp } from '../lib/app'
import { Area, Btn, confirmBox, In, LineList, Modal, Pick, Seg, Skel } from './kit'
import { TOUR_ITEMS } from './kinds'

export const useVendors = () => useQuery({ queryKey: ['vendors'], queryFn: () => api.get<Vendor[]>('/vendors') })
/** "₹38,500 per person", with rupees beside a foreign rate. */
export function Net({ o, className = '' }: { o: Pick<Offer, 'price' | 'currency' | 'unit'>; className?: string }) {
  const { settings } = useApp(), r = o.currency !== 'INR' ? inr(o, settings.fx) : null
  if (!o.price) return null
  return <span className={className}><b className="num font-[650]">{shown(o)}</b> <span className="text-ink3 text-[13.5px]">{UNITS[o.unit]}{r ? `, about ${money(r)}` : ''}</span></span>
}
export const what = (o: Pick<Offer, 'kind' | 'nights' | 'destination' | 'tour' | 'departures'> & Partial<Pick<Offer, 'hotels'>>) => [o.kind === 'package' ? (o.nights !== null ? plural(o.nights, 'night') : 'Package') : KINDS[o.kind].one, o.kind === 'hotels' && o.hotels?.[0]?.city ? o.hotels[0].city : o.destination, o.departures.length ? 'fixed departure' : o.tour === 'group' ? 'group tour' : ''].filter(Boolean).join(', ')
export function life(o: Pick<Offer, 'valid_to' | 'departures' | 'tour'>): [string, boolean] {
  if (o.departures.length) { const open = openDates(o); return open.length ? [`${fmtDate(open[0].date)}${open.length > 1 ? ` and ${open.length - 1} more` : ''}`, false] : ['All departures have left', true] }
  return o.valid_to ? [`${expired(o) ? 'Expired' : 'Valid till'} ${fmtDate(o.valid_to)}`, expired(o)] : ['No expiry given', false]
}

export function OfferView({ id, onClose }: { id: string; onClose: () => void }) {
  const { can, brandId, brands } = useApp(), nav = useNavigate(), qc = useQueryClient(), q = useQuery({ queryKey: ['offer', id], queryFn: () => api.get<Offer>(`/vendors/offers/${id}`) }), vs = useVendors(), o = q.data
  const [edit, setEdit] = useState(false), [busy, setBusy] = useState(''), [bid, setBid] = useState(brandId || brands.find((b) => b.active)?.id || ''), costs = can('costing.view'), v = vs.data?.find((x) => x.id === o?.vendor_id), ph = phoneDigits(v?.phone || '')
  const done = () => { for (const k of ['offers', 'vendors', 'offer', 'have']) qc.invalidateQueries({ queryKey: [k] }) }
  const run = async (k: string, f: () => Promise<unknown>) => { setBusy(k); try { await f() } catch (e) { oops(e) } finally { setBusy('') } }
  const use = (departure_id?: string) => run(departure_id || 'use', async () => { const r = await api.post<{ id: string; checks: string[] }>(`/vendors/offers/${id}/use`, { brand_id: bid, departure_id }); qc.invalidateQueries({ queryKey: ['itineraries'] }); onClose(); nav(`/itineraries/${r.id}`, { state: { checks: r.checks } }) })
  if (edit && o) return <OfferForm offer={o} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); done() }} />
  const list = (t: string, l: string[]) => l.length > 0 && <section><h3 className="mb-1.5">{t}</h3><ul className="grid gap-1 text-ink2">{l.map((x, i) => <li key={i} className="pl-3.5 relative before:absolute before:left-0 before:top-[10px] before:w-1.5 before:h-px before:bg-ink3">{x}</li>)}</ul></section>
  return (
    <Modal open drawer size="lg" onClose={onClose} title={o?.title || 'Package'} foot={o && <>{can('vendors.edit') && <><Btn kind="g" icon={<Trash2 size={16} />} busy={busy === 'del'} onClick={async () => { if (await confirmBox('Delete this package?', 'Itineraries already made from it are not changed.')) run('del', async () => { await api.del(`/vendors/offers/${id}`); done(); onClose() }) }}>Delete</Btn>{costs && <Btn icon={<Pencil size={16} />} onClick={() => setEdit(true)}>Edit</Btn>}</>}
      {can('itineraries.create') && <span className="ml-auto flex gap-2 flex-wrap"><select aria-label="Website" className="field w-44" value={bid} onChange={(e) => setBid(e.target.value)}>{brands.filter((b) => b.active).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select><Btn kind="p" icon={<MapPlus size={17} />} busy={busy === 'use'} onClick={() => use()}>Make a quote</Btn></span>}</>}>
      {!o ? <Skel n={3} /> : <div className="grid gap-6">
        <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-ink2">{what(o)}</p><p className="mt-1">{o.vendor_name}{v?.contact && <span className="text-ink3">, {v.contact}</span>}</p>{ph && <a className="link inline-flex items-center gap-1.5 text-[14.5px] mt-1" href={`https://wa.me/${ph}`} target="_blank" rel="noreferrer"><MessageCircle size={15} />Message {v?.phone}</a>}</div>
          <div className="text-right">{costs && (o.price ? <><b className="fig text-[24px] block leading-tight">{shown(o)}</b><Sub o={o} /></> : <span className="text-[#8a5a00]">No price saved</span>)}<p className={`text-[14.5px] mt-1 ${life(o)[1] ? 'text-chili' : 'text-ink2'}`}>{o.departures.length ? '' : life(o)[0]}</p></div></div>
        {o.departures.length > 0 && <section><h3 className="mb-1.5">Departures</h3><div className="card divide-y divide-line">{o.departures.map((d) => { const gone = d.date < todayIST(); return <div key={d.id} className={`flex items-center gap-3 px-3.5 py-2.5 ${gone ? 'text-ink3' : ''}`}><CalendarDays size={16} className="text-jamun shrink-0" /><span className="grow">{fmtDate(d.date, { weekday: true })}</span><span className={`text-[14.5px] ${d.seats === 0 ? 'text-chili' : 'text-ink2'}`}>{gone ? 'Left' : d.seats === 0 ? 'Sold out' : d.seats ? plural(d.seats, 'seat') : ''}</span>{costs && !!d.price && <span className="num">{shown({ price: d.price, currency: o.currency })}</span>}{!gone && d.seats !== 0 && can('itineraries.create') && <Btn sm busy={busy === d.id} onClick={() => use(d.id)}>Quote</Btn>}</div> })}</div></section>}
        {o.rates.length > 0 && <section><h3 className="mb-1.5">Other rates</h3><dl className="grid sm:grid-cols-2 gap-x-8">{o.rates.map((r, i) => <div key={i} className="flex justify-between gap-3 py-1 border-b border-line"><dt className="text-ink2">{r.label}</dt><dd className="num">{shown({ price: r.amount, currency: o.currency })}</dd></div>)}</dl></section>}
        {(o.flight || o.from) && <section><h3 className="mb-1">Flights</h3><p className="text-ink2">{[o.from && `From ${o.from}`, o.flight].filter(Boolean).join('. ')}</p></section>}
        {o.hotels.length > 0 && <section><h3 className="mb-1.5">Stay</h3><ul className="text-ink2">{o.hotels.map((h, i) => <li key={i}>{[h.nights ? plural(h.nights, 'night') : '', h.city].filter(Boolean).join(' in ')}{h.name && `${h.city || h.nights ? ': ' : ''}${h.name}`}{h.stars ? `, ${h.stars} star` : ''}</li>)}</ul></section>}
        {o.days.length > 0 && <section><h3 className="mb-2">Day plan</h3><ol className="grid gap-3">{o.days.map((d, i) => <li key={i} className="grid grid-cols-[52px_1fr] gap-2"><span className="num text-ink3">Day {i + 1}</span><div><b className="font-medium">{d.title}</b>{d.text && <p className="text-ink2">{d.text}</p>}{d.activities.length > 0 && <p className="text-ink2">{d.activities.join(', ')}</p>}</div></li>)}</ol></section>}
        <div className="grid sm:grid-cols-2 gap-6">{list('Included', o.inclusions)}{list('Not included', o.exclusions)}</div>{list('Notes', o.notes)}
        {!!o.history?.length && <section><h3 className="mb-1.5">Earlier rates</h3><ul className="text-ink2">{o.history.map((h, i) => <li key={i}><span className="num">{shown(h)}</span>, until {fmtDate(h.at)}</li>)}</ul></section>}
        {o.raw && <details><summary className="link w-fit">What the vendor sent</summary><pre className="mt-2 bg-sand rounded-xl p-3 whitespace-pre-wrap break-words font-sans text-[14.5px] text-ink2 max-h-96 overflow-y-auto">{o.raw}</pre></details>}
        <p className="text-[14px] text-ink3">{[o.source, `updated ${fmtDate(o.updated_at.slice(0, 10))}${o.user_name ? ` by ${o.user_name}` : ''}`].filter(Boolean).join(', ')}</p>
      </div>}
    </Modal>
  )
}
const Sub = ({ o }: { o: Offer }) => { const { settings } = useApp(), r = o.currency !== 'INR' ? inr(o, settings.fx) : null; return <span className="text-ink3 text-[14px]">net, {UNITS[o.unit]}{o.currency !== 'INR' ? r ? `, about ${money(r)}` : '. No exchange rate set' : ''}</span> }

/** Edits a saved package, a new one, or one still waiting to be imported. */
export function OfferForm({ offer, draft, vendorId, onClose, onSaved, onDraft }: { offer?: Offer; draft?: Draft; vendorId?: string; onClose: () => void; onSaved?: () => void; onDraft?: (d: Draft) => void }) {
  const first = (offer || draft)!, vs = useVendors(), [v, setV] = useState<Draft>({ ...first, raw: first.raw || '' }), [vid, setVid] = useState(offer?.vendor_id || vendorId || ''), [busy, setBusy] = useState(false), set = (p: Partial<Draft>) => setV((x) => ({ ...x, ...p }))
  const save = async () => {
    const d = { ...v, title: v.title.trim(), departures: v.departures.filter((x) => x.date), rates: v.rates.filter((r) => r.label.trim() && r.amount), hotels: v.hotels.filter((h) => h.name || h.city), days: v.days.filter((x) => x.title || x.text || x.activities.length) }
    if (onDraft) return onDraft(d)
    if (!vid) return toast('Choose the vendor.', 'bad')
    setBusy(true); try { if (offer) await api.put(`/vendors/offers/${offer.id}`, { ...d, vendor_id: vid }); else await api.post('/vendors/offers', { ...d, vendor_id: vid }); toast('Saved'); onSaved?.() } catch (e) { oops(e) } finally { setBusy(false) }
  }
  const price = (label: string, value: number | null, on: (n: number) => void, hint?: string, wrap?: string) => <In wrap={wrap} label={label} hint={hint} inputMode="decimal" value={value ? value.toLocaleString('en-IN') : ''} onChange={(e) => on(+e.target.value.replace(/[^\d.]/g, '') || 0)} />
  const add = 'link text-[14.5px] inline-flex items-center gap-1 w-fit mt-2', x = (l: string, f: () => void) => <Btn kind="g" sm aria-label={l} icon={<X size={15} />} onClick={f} />
  return (
    <Modal open size="xl" onClose={onClose} title={offer ? 'Edit package' : onDraft ? 'Check this package' : 'Add a package or rate'} foot={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="p" busy={busy} disabled={!v.title.trim()} onClick={save}>{onDraft ? 'Done' : 'Save'}</Btn></>}>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start"><div className="grid gap-5 min-w-0">
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
          {!onDraft && <Pick wrap="col-span-2 sm:col-span-3" label="Vendor" value={vid} onChange={(e) => setVid(e.target.value)}><option value="">Choose a vendor</option>{vs.data?.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</Pick>}
          <Pick wrap={onDraft ? 'col-span-1 sm:col-span-2' : 'col-span-2 sm:col-span-3'} label="Type" value={v.kind} onChange={(e) => { const kind = e.target.value as Kind; set({ kind, unit: kind === 'hotels' ? 'night' : kind === 'cabs' ? 'vehicle' : 'person' }) }}>{KIND_KEYS.map((k) => <option key={k} value={k}>{KINDS[k].one}</option>)}</Pick>
          <In wrap={onDraft ? 'col-span-2 sm:col-span-4' : 'col-span-2 sm:col-span-6'} label="Name" value={v.title} onChange={(e) => set({ title: e.target.value })} />
          <In wrap="col-span-2 sm:col-span-3" label="Destination" value={v.destination} onChange={(e) => set({ destination: e.target.value })} />
          {v.kind === 'package' && <In label="Nights" type="number" min={0} max={90} value={v.nights ?? ''} onChange={(e) => set({ nights: e.target.value === '' ? null : +e.target.value })} />}
          <In wrap={v.kind === 'package' ? 'sm:col-span-2' : 'col-span-2 sm:col-span-3'} label={v.kind === 'cabs' ? 'Pick-up from' : 'Leaves from'} value={v.from} onChange={(e) => set({ from: e.target.value })} />
          <Pick wrap="sm:col-span-1" label="Currency" value={v.currency} onChange={(e) => set({ currency: e.target.value })}>{CURRENCIES.map((k) => <option key={k}>{k}</option>)}</Pick>{price('Net price', v.price, (n) => set({ price: n }), undefined, 'sm:col-span-2')}
          <Pick wrap="col-span-2 sm:col-span-3" label="Price is" value={v.unit} onChange={(e) => set({ unit: e.target.value as Unit })}>{Object.entries(UNITS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Pick>
          <In wrap="sm:col-span-3" label="Rate valid from" type="date" value={v.valid_from} onChange={(e) => set({ valid_from: e.target.value })} /><In wrap="sm:col-span-3" label="Rate valid till" type="date" value={v.valid_to} onChange={(e) => set({ valid_to: e.target.value })} />
        </div>
        {v.kind === 'package' && <Seg label="Who travels" value={v.tour} onChange={(tour) => set({ tour })} items={TOUR_ITEMS} />}
        {(v.tour === 'group' || v.departures.length > 0) && <section><h3 className="mb-2">Departure dates</h3><div className="grid gap-2">{v.departures.map((d) => { const up = (p: object) => set({ departures: v.departures.map((y) => y.id === d.id ? { ...y, ...p } : y) }); return <div key={d.id} className="grid grid-cols-[minmax(0,1fr)_84px_minmax(0,120px)_auto] gap-2 items-end"><In label="Date" type="date" value={d.date} onChange={(e) => up({ date: e.target.value })} /><In label="Seats" inputMode="numeric" placeholder="Not said" value={d.seats ?? ''} onChange={(e) => up({ seats: e.target.value === '' ? null : +e.target.value.replace(/\D/g, '') })} />{price('Own price', d.price, (n) => up({ price: n || null }))}{x(`Remove ${fmtDate(d.date)}`, () => set({ departures: v.departures.filter((y) => y.id !== d.id) }))}</div> })}</div><button type="button" className={add} onClick={() => set({ departures: [...v.departures, { id: uid(), date: '', seats: v.departures.at(-1)?.seats ?? null, price: null, note: '' }] })}><Plus size={15} />Add a date</button></section>}
        <section><h3 className="mb-2">Other rates</h3><div className="grid gap-2">{v.rates.map((r, i) => { const up = (p: object) => set({ rates: v.rates.map((y, n) => n === i ? { ...y, ...p } : y) }); return <div key={i} className="grid grid-cols-[minmax(0,1fr)_130px_auto] gap-2 items-end"><In label="For" value={r.label} onChange={(e) => up({ label: e.target.value })} />{price('Net', r.amount, (n) => up({ amount: n }))}{x(`Remove ${r.label}`, () => set({ rates: v.rates.filter((_, n) => n !== i) }))}</div> })}</div><button type="button" className={add} onClick={() => set({ rates: [...v.rates, { label: ['Triple sharing', 'Child with bed', 'Child without bed', 'Single room'].find((l) => !v.rates.some((r) => r.label === l)) || '', amount: 0 }] })}><Plus size={15} />Add a rate</button></section>
        {(v.kind === 'package' || v.kind === 'hotels') && <section><h3 className="mb-2">Hotels</h3><div className="grid gap-2">{v.hotels.map((h, i) => { const up = (p: object) => set({ hotels: v.hotels.map((y, n) => n === i ? { ...y, ...p } : y) }); return <div key={i} className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_70px_70px_auto] gap-2 items-end"><In label="City" value={h.city} onChange={(e) => up({ city: e.target.value })} /><In label="Hotel" value={h.name} onChange={(e) => up({ name: e.target.value })} /><In label="Stars" type="number" min={0} max={7} value={h.stars || ''} onChange={(e) => up({ stars: +e.target.value })} /><In label="Nights" type="number" min={0} max={90} value={h.nights || ''} onChange={(e) => up({ nights: +e.target.value })} />{x(`Remove ${h.name || h.city}`, () => set({ hotels: v.hotels.filter((_, n) => n !== i) }))}</div> })}</div><button type="button" className={add} onClick={() => set({ hotels: [...v.hotels, { city: '', name: '', stars: 0, nights: 0 }] })}><Plus size={15} />Add a hotel</button></section>}
        {v.kind !== 'hotels' && v.kind !== 'visa' && <In label="Flights, as the vendor wrote them" value={v.flight} onChange={(e) => set({ flight: e.target.value })} />}
        <div className="grid sm:grid-cols-2 gap-5"><section><h3 className="mb-2">Included</h3><LineList items={v.inclusions} onChange={(inclusions) => set({ inclusions })} add="Add line" label="Included" /></section><section><h3 className="mb-2">Not included</h3><LineList items={v.exclusions} onChange={(exclusions) => set({ exclusions })} add="Add line" label="Not included" /></section></div>
        {v.kind === 'package' && <section><h3 className="mb-2">Day plan</h3><div className="grid gap-3">{v.days.map((d, i) => { const up = (p: object) => set({ days: v.days.map((y, n) => n === i ? { ...y, ...p } : y) }); return <div key={i} className="bg-sand rounded-xl p-3 grid grid-cols-[minmax(0,1fr)_minmax(0,140px)_auto] gap-2 items-end"><In label={`Day ${i + 1}`} value={d.title} onChange={(e) => up({ title: e.target.value })} /><In label="Night in" value={d.city} onChange={(e) => up({ city: e.target.value })} />{x(`Remove day ${i + 1}`, () => set({ days: v.days.filter((_, n) => n !== i) }))}<Area wrap="col-span-full" label="Plan" rows={2} value={[d.text, ...d.activities.map((a) => `• ${a}`)].filter(Boolean).join('\n')} onChange={(e) => { const l = e.target.value.split('\n'); up({ text: l.filter((y) => !y.startsWith('•')).join('\n'), activities: l.filter((y) => y.startsWith('•')).map((y) => y.replace(/^•\s?/, '')) }) }} /></div> })}</div><button type="button" className={add} onClick={() => set({ days: [...v.days, { title: '', city: v.days.at(-1)?.city || '', text: '', activities: [], meals: { b: v.days.length > 0, l: false, d: false } }] })}><Plus size={15} />Add a day</button></section>}
        <section><h3 className="mb-2">Notes</h3><LineList items={v.notes} onChange={(notes) => set({ notes })} add="Add line" label="Note" /></section></div>
        <aside className="lg:sticky lg:top-0 min-w-0"><h3 className="mb-2">What the vendor sent</h3>{v.raw ? <pre className="bg-sand rounded-xl p-3 whitespace-pre-wrap break-words font-sans text-[14.5px] text-ink2 max-h-[62vh] overflow-y-auto">{v.raw}</pre> : <p className="text-ink3">Typed in by hand, or read from a picture.</p>}</aside></div>
    </Modal>
  )
}

export function RatesBox({ onClose }: { onClose: () => void }) {
  const { settings, reload } = useApp(), qc = useQueryClient(), [fx, setFx] = useState<Record<string, string>>(Object.fromEntries(Object.entries(settings.fx || {}).map(([k, n]) => [k, String(n)]))), [mk, setMk] = useState(String(settings.markup ?? 15)), [busy, setBusy] = useState(false)
  const save = async () => { setBusy(true); try { await api.put('/vendors/rates', { fx: Object.fromEntries(Object.entries(fx).map(([k, n]) => [k, +n || 0])), markup: +mk || 0 }); await reload(); qc.invalidateQueries({ queryKey: ['have'] }); toast('Saved'); onClose() } catch (e) { oops(e) } finally { setBusy(false) } }
  return <Modal open onClose={onClose} title="Markup and exchange rates" foot={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="p" busy={busy} onClick={save}>Save</Btn></>}>
    <In wrap="max-w-40" label="Usual markup %" type="number" min={0} step="0.5" value={mk} onChange={(e) => setMk(e.target.value)} /><p className="text-ink2 mt-1.5 mb-5">Added to a vendor’s net rate when a quote is made from it. You can change it on every quote.</p>
    <h3>Rupees for one unit</h3><p className="text-ink2 mb-3">Enter the rate you buy at, with bank charges. {settings.fx_on ? `Last changed ${fmtDate(settings.fx_on)}.` : 'Rates in these currencies cannot be priced until this is filled in.'}</p>
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{CURRENCIES.filter((c) => c !== 'INR').map((c) => <In key={c} label={`1 ${c}`} type="number" min={0} step="0.01" value={fx[c] || ''} onChange={(e) => setFx({ ...fx, [c]: e.target.value })} />)}</div></Modal>
}
