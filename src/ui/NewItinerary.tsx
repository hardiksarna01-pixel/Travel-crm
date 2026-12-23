import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { FilePlus2, Search, Sparkles } from 'lucide-react'
import { THEMES, type Brand, type Itinerary, type ItineraryDoc, type Kind, type Lead, type Settings, type ThemeKey } from '../../shared/types'
import { buildFromDestination, DESTINATIONS, emptyDoc, findDestination, newDay, REGIONS, regionOf, staysFrom } from '../../shared/destinations'
import { inCurrency, isForeign, rateFor, rupees } from '../../shared/currency'
import { addDays, money, plural } from '../../shared/format'
import { KINDS } from '../../shared/kinds'
import { coverRef } from '../../shared/photos'
import { newQuote, sightsOf } from '../../shared/services'
import type { AiTrip } from '../../server/ai'
import { api, qs } from '../lib/api'
import { oops, toast, useApp, useDebounced } from '../lib/app'
import { newGroup } from './ServiceEditors'
import { KindPicker, TOUR_ITEMS } from './kinds'
import { Area, Btn, Cover, In, Modal, Num, Pick, Seg } from './kit'
import type { ItinRow } from './Ticket'
import { HaveList, useHave, type Want } from './WhatWeHave'

export function fromAi(t: AiTrip, brand: Partial<Brand>, s: Settings): ItineraryDoc {
  const d = emptyDoc(brand, s), days = t.days.map((x) => newDay({ title: x.title, city: x.city, stay: x.city, text: x.text, activities: x.activities, meals: { b: x.breakfast, l: x.lunch, d: x.dinner } }))
  return { ...d, title: t.title, subtitle: t.subtitle, destination: t.destination, customer: t.customer, international: t.international, scene: t.scene, start_date: /^\d{4}-\d\d-\d\d$/.test(t.start_date) ? t.start_date : '', adults: Math.max(1, t.adults), children: Math.max(0, t.children), intro: t.intro, highlights: t.highlights, days, nights: Math.max(0, days.length - 1), inclusions: t.inclusions.length ? t.inclusions : d.inclusions, exclusions: t.exclusions.length ? t.exclusions : d.exclusions, notes: t.notes, options: [{ ...d.options[0], hotels: staysFrom(days) }] }
}
/** The AI route sends blank lines while it works so the connection stays open; the last line is the answer. */
export async function askAi(brief: string): Promise<AiTrip> {
  const r = await fetch('/api/ai/itinerary', { method: 'POST', headers: { 'x-crm': '1', 'content-type': 'application/json' }, body: JSON.stringify({ brief }) }), t = await r.text()
  let j: { trip?: AiTrip; error?: string }; try { j = JSON.parse(t.trim().split('\n').pop()!) } catch { throw new Error('The AI did not finish. Please try again.') }
  if (!j.trip) throw new Error(j.error || 'The AI did not finish. Please try again.'); return j.trip
}
type Mode = 'plan' | 'have' | 'ai' | 'saved' | 'blank'
export function NewItinerary({ onClose, lead }: { onClose: () => void; lead?: Lead }) {
  const { brands, brandId, brand, settings, ai } = useApp(), nav = useNavigate(), open = brands.filter((b) => b.active)
  const match = lead ? findDestination(lead.destination) : undefined
  const [mode, setMode] = useState<Mode>('plan'), [bid, setBid] = useState(lead?.brand_id || brandId || open[0]?.id || ''), [dest, setDest] = useState(match?.key || ''), [q, setQ] = useState(''), [busy, setBusy] = useState('')
  const pick = DESTINATIONS.find((d) => d.key === dest), [nights, setNights] = useState(lead?.nights || match?.nights || 4), b = brand(bid)!
  const [kind, setKind0] = useState<Kind>(lead?.service || 'package'), [tour, setTour] = useState<'private' | 'group'>('private'), solo = kind !== 'package'
  const [theme, setTheme] = useState<ThemeKey>((lead?.service || 'package') === 'package' ? b?.theme || 'essential' : 'essential')
  const [s, setS0] = useState({ to: lead?.destination || '', from: lead?.city || '', date: lead?.travel_date || '', picks: [] as string[] }), setS = (p: Partial<typeof s>) => setS0((x) => ({ ...x, ...p })), sights = kind === 'activities' ? sightsOf(s.to) : []
  // A single service reads best on the one-page design. A full trip uses the website's own.
  const setKind = (k: Kind) => { setKind0(k); setTheme(k === 'package' ? b?.theme || 'essential' : 'essential'); if (k !== 'package' && mode !== 'saved' && mode !== 'have') setMode('plan') }
  // Looks through vendor packages and earlier quotes as soon as the destination is known.
  const [where, setWhere] = useState(lead?.destination || ''), place = useDebounced(solo ? s.to : where, 350), want: Want = { kind, destination: place, nights: lead?.nights || (kind === 'hotels' ? nights : null), date: solo ? s.date || null : lead?.travel_date || null, pax: lead ? lead.adults + lead.children : undefined, budget: lead?.budget ? rupees(lead.budget, rateFor(lead.currency, settings)) || null : null }, have = useHave(want), n = place ? (have.data?.offers.length || 0) + (have.data?.ours.length || 0) : 0
  const [brief, setBrief] = useState(lead ? [`${lead.destination || 'Destination open'}${lead.nights ? `, ${plural(lead.nights, 'night')}` : ''}${lead.travel_date ? `, starting ${lead.travel_date}` : ''}`, `${plural(lead.adults, 'adult')}${lead.children ? `, ${plural(lead.children, 'child', 'children')}` : ''}${lead.city ? `, travelling from ${lead.city}` : ''}${lead.budget ? `, budget ${money(lead.budget, lead.currency)}` : ''}`, lead.message].filter(Boolean).join('\n') : '')
  const saved = useQuery({ queryKey: ['itineraries', 'templates'], queryFn: () => api.get<{ itineraries: ItinRow[] }>(`/itineraries${qs({ templates: 1 })}`) })
  const mine = (saved.data?.itineraries || []).filter((i) => (i.kind || 'package') === kind)
  const [region, setRegion] = useState(match ? regionOf(match) : ''), list = useMemo(() => DESTINATIONS.filter((d) => q ? true : !region || regionOf(d) === region).filter((d) => !q || d.name.toLowerCase().includes(q.toLowerCase()) || d.aka?.some((a) => a.includes(q.toLowerCase())) || d.days.some((x) => x[1].toLowerCase().includes(q.toLowerCase()))).sort((a, b) => +(b.key === match?.key) - +(a.key === match?.key)), [q, region, match?.key])
  const personal = (d: ItineraryDoc): ItineraryDoc => {
    const start = lead ? lead.travel_date || d.start_date : d.start_date
    return lead ? { ...d, customer: lead.name, adults: Math.max(1, lead.adults), children: lead.children, start_date: start } : d
  }
  const create = async (d0: ItineraryDoc) => { const d = inCurrency(d0, lead?.currency, settings), r = await api.post<Itinerary>('/itineraries', { brand_id: bid, lead_id: lead?.id || null, theme, doc: { ...personal(d), ...(tour === 'group' && !solo ? { tour, group: newGroup(d) } : {}), valid_till: addDays(new Date().toISOString().slice(0, 10), settings.quote_valid_days) } }); if (isForeign(lead?.currency) && d.currency === 'INR') toast(`No exchange rate is saved for ${lead.currency}, so this quote is in rupees. Change it under Price.`, 'info'); nav(`/itineraries/${r.id}`); onClose() }
  const run = async (key: string, f: () => Promise<unknown>) => { setBusy(key); try { await f() } catch (e) { oops(e) } finally { setBusy('') } }
  const go = () => run('go', async () => {
    if (kind !== 'package') return create(newQuote(kind, { destination: s.to, from: s.from, start_date: s.date, nights, picks: s.picks }, b, settings))
    if (mode === 'plan') return create(buildFromDestination(dest, nights, b, settings))
    if (mode === 'ai') return create(fromAi(await askAi(brief), b, settings))
    return create({ ...emptyDoc(b, settings), nights, destination: lead?.destination || '', title: lead?.destination ? `${lead.destination}, ${nights} nights` : '', days: Array.from({ length: nights + 1 }, () => newDay()), options: [{ ...emptyDoc(b, settings).options[0], hotels: [] }] })
  })
  const copy = (i: ItinRow) => run(i.id, async () => { const r = await api.post<Itinerary>(`/itineraries/${i.id}/copy`, { lead_id: lead?.id || null, brand_id: bid }); nav(`/itineraries/${r.id}`); onClose() })
  return (
    <Modal open size="xl" onClose={onClose} title={lead ? `New quote for ${lead.name}` : 'New itinerary'} foot={mode === 'saved' || mode === 'have' ? undefined : <><Btn onClick={onClose}>Cancel</Btn><Btn kind="p" busy={busy === 'go'} disabled={!bid || (solo ? !s.to.trim() : mode === 'plan' && !dest) || (mode === 'ai' && brief.trim().length < 10)} icon={mode === 'ai' ? <Sparkles size={16} /> : undefined} onClick={go}>{mode === 'ai' ? (busy ? 'Writing the plan, about a minute' : 'Write the plan') : solo ? 'Create quote' : 'Create itinerary'}</Btn></>}>
      <div className="mb-5"><KindPicker value={kind} onChange={setKind} /></div>
      <div className="flex flex-wrap items-end gap-3 mb-5">
        <Seg label="Start from" value={mode} onChange={setMode} items={solo ? [['plan', 'New quote'], ['have', `What we have${n ? ` (${n})` : ''}`], ['saved', 'My templates']] : [['plan', 'Ready plans'], ['have', `What we have${n ? ` (${n})` : ''}`], ...(ai ? [['ai', <><Sparkles size={15} />AI from a brief</>] as [Mode, React.ReactNode]] : []), ['saved', 'My templates'], ['blank', 'Blank']]} />
        <Pick wrap="w-52" label="Website" value={bid} onChange={(e) => { setBid(e.target.value); if (!solo) setTheme(brand(e.target.value)?.theme || theme) }}>{open.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Pick>
        {mode !== 'saved' && mode !== 'have' && <Pick wrap="w-52" label="PDF design" value={theme} onChange={(e) => setTheme(e.target.value as ThemeKey)}>{THEMES.map((t) => <option key={t.key} value={t.key}>{t.name} ({t.tier})</option>)}</Pick>}
        {!solo && mode !== 'saved' && mode !== 'have' && <div><span className="lab">Who travels</span><Seg label="Who travels" value={tour} onChange={setTour} items={TOUR_ITEMS} /></div>}
        {!solo && (mode === 'plan' || mode === 'blank') && <Num wrap="w-32" label="Nights" min={1} max={mode === 'plan' ? 21 : 60} value={nights} onChange={setNights} />}
      </div>
      {mode === 'have' && <><In wrap="max-w-sm mb-2" label="Destination" list="haveplaces" value={solo ? s.to : where} onChange={(e) => solo ? setS({ to: e.target.value, picks: [] }) : setWhere(e.target.value)} /><datalist id="haveplaces">{DESTINATIONS.map((d) => <option key={d.key} value={d.name} />)}</datalist><HaveList want={want} brandId={bid} leadId={lead?.id} onDone={onClose} /></>}
      {mode === 'plan' && n > 0 && <button type="button" onClick={() => setMode('have')} className="w-full text-left bg-gold-t rounded-xl px-4 py-3 mb-4 flex flex-wrap items-center gap-x-3"><span className="grow">You already have {[have.data!.offers.length && `${plural(have.data!.offers.length, 'vendor rate')}`, have.data!.ours.length && `${plural(have.data!.ours.length, 'itinerary', 'itineraries')} of your own`].filter(Boolean).join(' and ')} for {place}.</span><span className="link">Look at them</span></button>}
      {solo && mode === 'plan' && <div className="grid sm:grid-cols-6 gap-3">
        {(kind === 'flights' || kind === 'cabs') && <In wrap="sm:col-span-2" label={kind === 'flights' ? 'Flying from' : 'Pick-up from'} value={s.from} onChange={(e) => setS({ from: e.target.value })} />}
        <In wrap="sm:col-span-2" label={kind === 'visa' ? 'Country' : kind === 'flights' ? 'Flying to' : kind === 'cabs' ? 'Going to' : 'City or destination'} list="places" value={s.to} onChange={(e) => setS({ to: e.target.value, picks: [] })} /><datalist id="places">{DESTINATIONS.map((d) => <option key={d.key} value={d.name} />)}</datalist>
        {kind !== 'visa' && <In wrap="sm:col-span-2" label={kind === 'hotels' ? 'Check-in' : 'Date'} type="date" value={s.date} onChange={(e) => setS({ date: e.target.value })} />}{kind === 'hotels' && <Num wrap="sm:col-span-2" label="Nights" min={1} max={60} value={nights} onChange={setNights} />}
        {sights.length > 0 && <fieldset className="sm:col-span-6"><legend className="lab">Pick from {findDestination(s.to)?.name}</legend><div className="flex flex-wrap gap-2">{sights.map((a) => { const on = s.picks.includes(a); return <button key={a} type="button" aria-pressed={on} onClick={() => setS({ picks: on ? s.picks.filter((x) => x !== a) : [...s.picks, a] })} className={`px-3 py-1.5 rounded-lg border text-[14.5px] ${on ? 'bg-jamun-t border-jamun text-jamun font-medium' : 'border-line2 hover:bg-sand'}`}>{a}</button> })}</div></fieldset>}
      </div>}
      {!solo && mode === 'plan' && <><div className="flex flex-wrap items-center gap-2 mb-3"><div className="relative w-full sm:w-64"><Search size={16} className="absolute left-2.5 top-2 text-ink3" /><input aria-label="Search destinations" className="field field-sm pl-8" placeholder="Country or city" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div role="group" aria-label="Region" className="flex flex-wrap gap-1.5">{['', ...REGIONS].map((r) => <button key={r} type="button" aria-pressed={!q && region === r} onClick={() => { setRegion(r); setQ('') }} className={`px-3 py-1 rounded-lg border text-[14.5px] ${!q && region === r ? 'bg-jamun-t border-jamun text-jamun font-medium' : 'border-line2 hover:bg-sand'}`}>{r || 'All'}</button>)}</div></div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">{list.map((d) => <button key={d.key} type="button" aria-pressed={dest === d.key} onClick={() => { setDest(d.key); setWhere(d.name); if (!lead?.nights) setNights(d.nights) }} className={`flex flex-col items-stretch text-left rounded-xl overflow-hidden border-2 transition-colors ${dest === d.key ? 'border-jamun' : 'border-line hover:border-line2'}`}><Cover small k={d.scene} media={coverRef({ cover_media_id: null, pictures: 'photo', destination: d.name, title: '' })} className="w-full h-24" /><div className="px-3 py-2"><b className="font-head font-[650]">{d.name}</b><p className="text-[13px] text-ink3 leading-snug line-clamp-2">{d.tagline}</p></div></button>)}</div>
        {!list.length && <p className="text-ink2 py-6">No ready plan for that yet. {ai ? 'Use AI from a brief, or start blank.' : 'Start blank and save it as a template.'}</p>}
        {pick && nights > pick.days.length + 1 && <p className="text-[14px] text-ink2 mt-3">This plan covers {plural(pick.days.length + 1, 'night')}. The extra days are added as free days you can fill in.</p>}</>}
      {mode === 'ai' && <Area label="Describe the trip" rows={9} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder={'Dubai 5 nights for a couple, last week of January.\nThey want the desert safari, a yacht dinner and one free day for shopping. Vegetarian food.'} hint="Write it the way you would brief a colleague. Prices and hotel names are left for you to fill in." />}
      {mode === 'saved' && (mine.length ? <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">{mine.map((i) => <button key={i.id} type="button" disabled={!!busy} onClick={() => copy(i)} className="text-left rounded-xl overflow-hidden border-2 border-line hover:border-jamun disabled:opacity-60"><Cover k={i.scene || 'voyage'} media={i.cover_media_id} className="w-full h-24" /><div className="px-3 py-2"><b className="font-head font-[650] block truncate">{i.title}</b><span className="text-[13px] text-ink3">{[Number(i.nights) ? plural(Number(i.nights), 'night') : '', i.tour === 'group' ? 'group tour' : '', brand(i.brand_id)?.name].filter(Boolean).join(', ')}</span></div></button>)}</div> : <p className="text-ink2 py-8 text-center">{solo ? `No ${KINDS[kind].name.toLowerCase()} templates yet.` : 'No templates yet.'} Open any itinerary and choose “Save as template” from its menu.</p>)}
      {mode === 'blank' && <div className="flex items-start gap-3 bg-sand rounded-xl p-4"><FilePlus2 size={20} className="text-jamun mt-0.5" /><p className="text-ink2">Starts with {plural(nights + 1, 'empty day')} and your usual inclusions, exclusions and payment terms.</p></div>}
      {!lead && !solo && mode !== 'saved' && mode !== 'have' && mode !== 'ai' && <p className="text-[14px] text-ink3 mt-4">You can add the guest’s name and dates in the next step. Start from a lead to fill them in automatically.</p>}
    </Modal>
  )
}
