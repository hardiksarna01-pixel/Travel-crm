import { useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { Check, Plus, TriangleAlert } from 'lucide-react'
import type { Brand, Itinerary, Kind } from '../../shared/types'
import { fmtDate, money, plural } from '../../shared/format'
import { KINDS } from '../../shared/kinds'
import { UNITS, type Match } from '../../shared/vendor'
import { api, qs } from '../lib/api'
import { oops, toast, useApp } from '../lib/app'
import { Btn, Modal, Skel, Tag } from './kit'
import { OfferView } from './Offers'

export interface Want { kind: Kind; destination: string; nights?: number | null; date?: string | null; pax?: number; /** In rupees. */ budget?: number | null; /** Leave this itinerary out. */ not?: string }
export interface Ours { id: string; title: string; destination: string; status: string; total: number; currency: string; is_template: boolean; brand_id: string; updated_at: string; nights: number; tour: string; adults: number; lead_name: string | null }
type Found = { offers: (Match & { net: number | null })[]; ours: Ours[] }
/** What vendors have sent, and what we have made before, for the same trip. */
export const useHave = (w: Want, on = true) => useQuery({ queryKey: ['have', w], enabled: on && w.destination.trim().length > 1, staleTime: 60000, placeholderData: keepPreviousData, queryFn: () => api.get<Found>(`/vendors/suggest${qs({ kind: w.kind, destination: w.destination, nights: w.nights, date: w.date, pax: w.pax, budget: w.budget, not: w.not })}`) })
const old = (i: Ours) => i.is_template ? 'Template' : i.status === 'accepted' ? 'Accepted quote' : 'Earlier quote'

export function HaveList({ want, brandId, leadId, onDone, max = 30, add }: { want: Want; brandId: string; leadId?: string | null; onDone?: () => void; max?: number; /** Adds to an open itinerary instead of starting a new one. */ add?: (offerId: string, departure?: string) => Promise<unknown> }) {
  const { brand } = useApp(), q = useHave(want), nav = useNavigate(), qc = useQueryClient(), [busy, setBusy] = useState(''), [see, setSee] = useState('')
  const run = async (k: string, f: () => Promise<unknown>) => { setBusy(k); try { await f() } catch (e) { oops(e) } finally { setBusy('') } }
  const open = (id: string, checks: string[] = []) => { for (const k of ['itineraries', 'lead']) qc.invalidateQueries({ queryKey: [k] }); onDone?.(); nav(`/itineraries/${id}`, { state: { checks } }) }
  const use = (m: Match) => run(m.offer.id, async () => { if (add) return add(m.offer.id, m.departure?.id); const r = await api.post<{ id: string; checks: string[] }>(`/vendors/offers/${m.offer.id}/use`, { brand_id: brandId, lead_id: leadId || null, departure_id: m.departure?.id, start_date: want.date || '', ...(want.nights && want.kind !== 'package' ? { nights: want.nights } : {}), adults: leadId ? undefined : want.pax || 2 }); open(r.id, r.checks) })
  const copy = (i: Ours) => run(i.id, async () => open((await api.post<Itinerary>(`/itineraries/${i.id}/copy`, { lead_id: leadId || null, brand_id: brandId })).id))
  if (q.isPending) return want.destination.trim().length > 1 ? <Skel n={2} h={64} /> : <p className="text-ink2 py-4">Enter a destination first.</p>
  if (q.isError) return <p className="text-chili py-3">{q.error instanceof Error ? q.error.message : 'This list could not load.'}</p>
  const offers = q.data.offers.filter((m) => !add || m.offer.kind === want.kind).slice(0, max), ours = add ? [] : q.data.ours.slice(0, max)
  if (!offers.length && !ours.length) return <p className="text-ink2 py-4">{add ? `No ${KINDS[want.kind].name.toLowerCase()} from vendors for ${want.destination} yet.` : `Nothing saved for ${want.destination} yet.`} Import what your vendors send, and it shows up here.</p>
  return <div className="grid gap-5">
    {offers.length > 0 && <section>{(ours.length > 0 || max > 5) && <h3 className="mb-1">From vendors</h3>}<ul className="divide-y divide-line">{offers.map((m) => { const o = m.offer; return <li key={o.id} className="py-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 items-start">
      <div className="min-w-0 leading-snug"><button type="button" className="font-medium text-left hover:text-jamun" onClick={() => setSee(o.id)}>{o.title}</button><p className="text-[14.5px] text-ink2">{[o.kind === 'package' && o.nights !== null && !new RegExp(`${o.nights} night`, 'i').test(o.title) ? plural(o.nights, 'night') : '', o.vendor_name].filter(Boolean).join(', ')}</p>
        {m.why.length > 0 && <p className="text-[14.5px] text-leaf flex gap-1.5 mt-0.5"><Check size={15} className="shrink-0 mt-[3px]" /><span>{m.why.join('. ')}</span></p>}{m.warn.length > 0 && <p className="text-[14.5px] text-[#8a5a00] flex gap-1.5 mt-0.5"><TriangleAlert size={14} className="shrink-0 mt-[3px]" /><span>{m.warn.join('. ')}</span></p>}</div>
      <div className="text-right">{m.net ? <p className="leading-tight mb-1.5"><b className="num">{money(m.net)}</b><span className="block text-[13px] text-ink3">net, {UNITS[o.unit]}</span></p> : null}<Btn sm busy={busy === o.id} disabled={!!busy} icon={add ? <Plus size={15} /> : undefined} onClick={() => use(m)}>{add ? o.kind === 'package' ? 'Add cost' : 'Add' : 'Use this'}</Btn></div></li> })}</ul></section>}
    {ours.length > 0 && <section>{offers.length > 0 && <h3 className="mb-1">Made by us</h3>}<ul className="divide-y divide-line">{ours.map((i) => <li key={i.id} className="py-3 flex items-center gap-3"><Tag sm b={brand(i.brand_id) as Brand | undefined} /><div className="min-w-0 grow leading-snug"><b className="font-medium block truncate">{i.title || 'Untitled'}</b><span className="text-[14.5px] text-ink2">{[old(i), i.lead_name && !i.is_template ? `for ${i.lead_name}` : '', fmtDate(i.updated_at.slice(0, 10))].filter(Boolean).join(', ')}</span></div>{i.total > 0 && !i.is_template && <span className="num text-ink2 max-sm:hidden">{money(i.total, i.currency)}</span>}<Btn sm busy={busy === i.id} disabled={!!busy} onClick={() => copy(i)}>Copy</Btn></li>)}</ul></section>}
    {see && <OfferView id={see} onClose={() => setSee('')} />}
  </div>
}
/** Shown on a lead, only when there is something to offer. */
export function HaveCard({ want, brandId, leadId }: { want: Want; brandId: string; leadId: string }) {
  const q = useHave(want), n = (q.data?.offers.length || 0) + (q.data?.ours.length || 0), [all, setAll] = useState(false)
  if (!n) return null
  return <section className="card p-5"><div className="flex items-center justify-between gap-3 mb-1"><h2 className="text-[17px]">What we have for {want.destination}</h2>{(q.data!.offers.length > 3 || q.data!.ours.length > 3) && <button type="button" className="link text-[14px]" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${n}`}</button>}</div><HaveList want={want} brandId={brandId} leadId={leadId} max={all ? 30 : 3} /></section>
}
/** Opened from the editor: adds a vendor's rate to the itinerary being worked on. */
export function HaveBox({ want, itinerary, onClose, onAdded }: { want: Want; itinerary: { id: string; version: () => number; before: () => Promise<void>; brand_id: string }; onClose: () => void; onAdded: () => void }) {
  const [kind, setKind] = useState<Kind>('hotels'), w = { ...want, kind }
  const kinds: [Kind, string][] = [['hotels', 'Hotels'], ['flights', 'Flights'], ['cabs', 'Cabs'], ['activities', 'Activities'], ['visa', 'Visa'], ['package', 'Packages']]
  const add = async (offer: string, departure_id?: string) => { await itinerary.before(); const r = await api.post<{ checks: string[] }>(`/vendors/offers/${offer}/add`, { itinerary_id: itinerary.id, version: itinerary.version(), departure_id }); toast(r.checks[0] ? `Added. ${r.checks.join(' ')}` : 'Added to the itinerary and its price'); onAdded() }
  return <Modal open size="lg" onClose={onClose} title={`Vendor rates for ${want.destination || 'this trip'}`}><div className="scroll-x -mx-1 px-1 mb-3"><div role="group" aria-label="Type" className="inline-flex gap-1.5">{kinds.map(([k, n]) => <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)} className={`h-9 px-3 rounded-lg border font-head font-[600] text-[14.5px] whitespace-nowrap ${k === kind ? 'bg-jamun-t border-jamun text-jamun' : 'border-line2 hover:bg-sand'}`}>{n}</button>)}</div></div>
    <HaveList want={w} brandId={itinerary.brand_id} add={add} /></Modal>
}
