import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { FilePlus2, Search, Sparkles } from 'lucide-react'
import { THEMES, type Brand, type Itinerary, type ItineraryDoc, type Lead, type Settings, type ThemeKey } from '../../shared/types'
import { buildFromDestination, DESTINATIONS, emptyDoc, findDestination, newDay, staysFrom } from '../../shared/destinations'
import { addDays, plural } from '../../shared/format'
import type { AiTrip } from '../../server/ai'
import { api, qs } from '../lib/api'
import { oops, useApp } from '../lib/app'
import { Area, Art, Btn, Cover, Modal, Num, Pick, Seg } from './kit'
import type { ItinRow } from './Ticket'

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
type Mode = 'plan' | 'ai' | 'saved' | 'blank'
export function NewItinerary({ onClose, lead }: { onClose: () => void; lead?: Lead }) {
  const { brands, brandId, brand, settings, ai } = useApp(), nav = useNavigate(), open = brands.filter((b) => b.active)
  const match = lead ? findDestination(lead.destination) : undefined
  const [mode, setMode] = useState<Mode>('plan'), [bid, setBid] = useState(lead?.brand_id || brandId || open[0]?.id || ''), [dest, setDest] = useState(match?.key || ''), [q, setQ] = useState(''), [busy, setBusy] = useState('')
  const pick = DESTINATIONS.find((d) => d.key === dest), [nights, setNights] = useState(lead?.nights || match?.nights || 4), b = brand(bid)!
  const [theme, setTheme] = useState<ThemeKey>(b?.theme || 'essential')
  const [brief, setBrief] = useState(lead ? [`${lead.destination || 'Destination open'}${lead.nights ? `, ${plural(lead.nights, 'night')}` : ''}${lead.travel_date ? `, starting ${lead.travel_date}` : ''}`, `${plural(lead.adults, 'adult')}${lead.children ? `, ${plural(lead.children, 'child', 'children')}` : ''}${lead.city ? `, travelling from ${lead.city}` : ''}${lead.budget ? `, budget ₹${lead.budget.toLocaleString('en-IN')}` : ''}`, lead.message].filter(Boolean).join('\n') : '')
  const saved = useQuery({ queryKey: ['itineraries', 'templates'], queryFn: () => api.get<{ itineraries: ItinRow[] }>(`/itineraries${qs({ templates: 1 })}`) })
  const list = useMemo(() => DESTINATIONS.filter((d) => !q || d.name.toLowerCase().includes(q.toLowerCase()) || d.aka?.some((a) => a.includes(q.toLowerCase()))), [q])
  const personal = (d: ItineraryDoc): ItineraryDoc => {
    const start = lead ? lead.travel_date || '' : d.start_date
    return lead ? { ...d, customer: lead.name, adults: Math.max(1, lead.adults), children: lead.children, start_date: start } : d
  }
  const create = async (d: ItineraryDoc) => { const r = await api.post<Itinerary>('/itineraries', { brand_id: bid, lead_id: lead?.id || null, theme, doc: { ...personal(d), valid_till: addDays(new Date().toISOString().slice(0, 10), settings.quote_valid_days) } }); nav(`/itineraries/${r.id}`); onClose() }
  const run = async (key: string, f: () => Promise<unknown>) => { setBusy(key); try { await f() } catch (e) { oops(e) } finally { setBusy('') } }
  const go = () => run('go', async () => {
    if (mode === 'plan') return create(buildFromDestination(dest, nights, b, settings))
    if (mode === 'ai') return create(fromAi(await askAi(brief), b, settings))
    return create({ ...emptyDoc(b, settings), nights, destination: lead?.destination || '', title: lead?.destination ? `${lead.destination}, ${nights} nights` : '', days: Array.from({ length: nights + 1 }, () => newDay()), options: [{ ...emptyDoc(b, settings).options[0], hotels: [] }] })
  })
  const copy = (i: ItinRow) => run(i.id, async () => { const r = await api.post<Itinerary>(`/itineraries/${i.id}/copy`, { lead_id: lead?.id || null, brand_id: bid }); nav(`/itineraries/${r.id}`); onClose() })
  return (
    <Modal open size="xl" onClose={onClose} title={lead ? `New itinerary for ${lead.name}` : 'New itinerary'} foot={mode === 'saved' ? undefined : <><Btn onClick={onClose}>Cancel</Btn><Btn kind="p" busy={busy === 'go'} disabled={!bid || (mode === 'plan' && !dest) || (mode === 'ai' && brief.trim().length < 10)} icon={mode === 'ai' ? <Sparkles size={16} /> : undefined} onClick={go}>{mode === 'ai' ? (busy ? 'Writing the plan, about a minute' : 'Write the plan') : 'Create itinerary'}</Btn></>}>
      <div className="flex flex-wrap items-end gap-3 mb-5">
        <Seg label="Start from" value={mode} onChange={setMode} items={[['plan', 'Ready plans'], ...(ai ? [['ai', <><Sparkles size={15} />AI from a brief</>] as [Mode, React.ReactNode]] : []), ['saved', 'My templates'], ['blank', 'Blank']]} />
        <Pick wrap="w-52" label="Website" value={bid} onChange={(e) => { setBid(e.target.value); setTheme(brand(e.target.value)?.theme || theme) }}>{open.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Pick>
        {mode !== 'saved' && <Pick wrap="w-52" label="PDF design" value={theme} onChange={(e) => setTheme(e.target.value as ThemeKey)}>{THEMES.map((t) => <option key={t.key} value={t.key}>{t.name} ({t.tier})</option>)}</Pick>}
        {(mode === 'plan' || mode === 'blank') && <Num wrap="w-32" label="Nights" min={1} max={mode === 'plan' ? 21 : 60} value={nights} onChange={setNights} />}
      </div>
      {mode === 'plan' && <><div className="relative max-w-xs mb-3"><Search size={16} className="absolute left-2.5 top-2 text-ink3" /><input aria-label="Search destinations" className="field field-sm pl-8" placeholder="Search destinations" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">{list.map((d) => <button key={d.key} type="button" aria-pressed={dest === d.key} onClick={() => { setDest(d.key); if (!lead?.nights) setNights(d.nights) }} className={`text-left rounded-xl overflow-hidden border-2 transition-colors ${dest === d.key ? 'border-jamun' : 'border-line hover:border-line2'}`}><Art k={d.scene} className="w-full h-24" /><div className="px-3 py-2"><b className="font-head font-[650]">{d.name}</b><p className="text-[13px] text-ink3 leading-snug line-clamp-2">{d.tagline}</p></div></button>)}</div>
        {!list.length && <p className="text-ink2 py-6">No ready plan for that yet. {ai ? 'Use AI from a brief, or start blank.' : 'Start blank and save it as a template.'}</p>}
        {pick && nights > pick.days.length + 1 && <p className="text-[14px] text-ink2 mt-3">This plan covers {plural(pick.days.length + 1, 'night')}. The extra days are added as free days you can fill in.</p>}</>}
      {mode === 'ai' && <Area label="Describe the trip" rows={9} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder={'Dubai 5 nights for a couple, last week of January.\nThey want the desert safari, a yacht dinner and one free day for shopping. Vegetarian food.'} hint="Write it the way you would brief a colleague. Prices and hotel names are left for you to fill in." />}
      {mode === 'saved' && (saved.data?.itineraries.length ? <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">{saved.data.itineraries.map((i) => <button key={i.id} type="button" disabled={!!busy} onClick={() => copy(i)} className="text-left rounded-xl overflow-hidden border-2 border-line hover:border-jamun disabled:opacity-60"><Cover k={i.scene || 'voyage'} media={i.cover_media_id} className="w-full h-24" /><div className="px-3 py-2"><b className="font-head font-[650] block truncate">{i.title}</b><span className="text-[13px] text-ink3">{plural(Number(i.nights) || 0, 'night')}, {brand(i.brand_id)?.name}</span></div></button>)}</div> : <p className="text-ink2 py-8 text-center">No templates yet. Open any itinerary and choose “Save as template” from its menu.</p>)}
      {mode === 'blank' && <div className="flex items-start gap-3 bg-sand rounded-xl p-4"><FilePlus2 size={20} className="text-jamun mt-0.5" /><p className="text-ink2">Starts with {plural(nights + 1, 'empty day')} and your usual inclusions, exclusions and payment terms.</p></div>}
      {!lead && mode !== 'saved' && mode !== 'ai' && <p className="text-[14px] text-ink3 mt-4">You can add the guest’s name and dates in the next step. Start from a lead to fill them in automatically.</p>}
    </Modal>
  )
}
