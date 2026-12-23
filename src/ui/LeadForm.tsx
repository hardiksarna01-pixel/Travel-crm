import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { ClipboardPaste, Sparkles, TriangleAlert } from 'lucide-react'
import { SOURCES, STAGE_LABEL, type Kind, type Lead } from '../../shared/types'
import { currencyForPhone, currencyIn } from '../../shared/currency'
import { DESTINATIONS, findDestination } from '../../shared/destinations'
import { areasIn } from '../../shared/places'
import { KIND_KEYS, KINDS, serviceFrom } from '../../shared/kinds'
import { api, qs } from '../lib/api'
import { oops, toast, useApp, useDebounced } from '../lib/app'
import { Area, Btn, In, Modal, Num, Pick, Rupee } from './kit'
import { CurOptions } from './Rates'

/** Pulls the obvious details out of a pasted message without any AI service. */
export function readMessage(t: string): Partial<Lead> {
  const o: Partial<Lead> = { message: t.trim().slice(0, 3900) }
  const phone = t.match(/\+(?!91)\d[\d\s()-]{7,16}\d/)?.[0] || t.match(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/)?.[0]; if (phone) o.phone = phone.trim()
  const email = t.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0]; if (email) o.email = email
  const name = t.match(/(?:name\s*[:\-]\s*|my name is\s+|this is\s+|mera naam\s+|i am\s+|i'm\s+)([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})/i)?.[1]; if (name) o.name = name.replace(/\s+(hai|and|from|looking|want|we)\b.*$/i, '').trim()
  const low = t.toLowerCase(), words = low.replace(/[^a-z\n]+/g, ' '), places = areasIn(t), place = places.find((x) => !/\b(from|ex|live in|living in|based in|settled in|staying in) $/.test(words.slice(Math.max(0, x.at - 14), x.at))) || places[0], d = place ? findDestination(place.word) || findDestination(place.area) : findDestination(low); if (d) o.destination = d.name; else if (place) o.destination = place.area
  o.service = serviceFrom(low)
  const n = low.match(/(\d{1,2})\s*(?:nights?|raat|n\b)/), dd = low.match(/(\d{1,2})\s*(?:days?|din)\b/); if (n) o.nights = +n[1]; else if (dd) o.nights = Math.max(1, +dd[1] - 1)
  const a = low.match(/(\d{1,2})\s*(?:adults?|people|persons?|pax|log|members?)/); if (a) o.adults = +a[1]; else if (/\b(honeymoon|couple|wife|husband)\b/.test(low)) o.adults = 2
  const c = low.match(/(\d{1,2})\s*(?:kids?|child(?:ren)?|bacch?e|bacha)/); if (c) o.children = +c[1]
  const b = low.match(/(?:budget|₹|rs\.?|inr|\$|£|€|\b(?:usd|gbp|eur|aed|sgd|aud|cad))[^\d]{0,14}([\d,.]+)\s*(k|lakhs?|lacs?|l\b|hazaa?r|thousand)?(?:\s*(?:usd|gbp|eur|aed|sgd|aud|cad|dollars?|pounds?|euros?|dirhams?)\b)?/); if (b) { const v = parseFloat(b[1].replace(/,/g, '')) * (/^(k|haz|tho)/.test(b[2] || '') ? 1e3 : b[2] ? 1e5 : 1); const cur = currencyIn(b[0]) || (/^l/.test(b[2] || '') ? 'INR' : currencyForPhone(o.phone || '')); if (v >= (cur === 'INR' ? 1000 : 100)) { o.budget = Math.round(v); o.currency = cur } }
  if (!o.budget && o.phone) o.currency = currencyForPhone(o.phone)
  return o
}

export function LeadForm({ onClose, lead, onSaved }: { onClose: () => void; lead?: Lead; onSaved?: (l: Lead) => void }) {
  const { brands, brandId, users, me, can, ai } = useApp(), qc = useQueryClient(), nav = useNavigate(), open = brands.filter((b) => b.active)
  const [f, setF] = useState(() => ({ brand_id: lead?.brand_id || brandId || open[0]?.id || '', name: lead?.name || '', phone: lead?.phone || '', email: lead?.email || '', city: lead?.city || '', destination: lead?.destination || '', travel_date: lead?.travel_date || '', service: lead?.service || 'package' as Kind, nights: lead?.nights ?? null as number | null, adults: lead?.adults ?? 2, children: lead?.children ?? 0, budget: lead?.budget ?? null as number | null, currency: lead?.currency || 'INR', source: lead?.source || 'Phone call', priority: lead?.priority || 'warm', message: lead?.message || '', owner_id: lead ? lead.owner_id : me.id as string | null }))
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const [busy, setBusy] = useState(false), [paste, setPaste] = useState(''), [mode, setMode] = useState(false), [reading, setReading] = useState(false), [picked, setPicked] = useState(!!lead)
  const ph = useDebounced(f.phone, 400), dup = useQuery({ queryKey: ['dup', ph], enabled: !lead && ph.replace(/\D/g, '').length >= 10, queryFn: () => api.get<{ matches: Lead[] }>(`/leads/check${qs({ phone: ph })}`) })
  useEffect(() => { if (f.owner_id && !users.some((u) => u.id === f.owner_id && u.active && (u.all_brands || u.brand_ids.includes(f.brand_id)))) set({ owner_id: me.all_brands || me.brand_ids.includes(f.brand_id) ? me.id : null }) }, [f.brand_id]) // eslint-disable-line
  const save = async () => {
    setBusy(true)
    try {
      const d = { ...f, travel_date: f.travel_date || null, ...(can('leads.assign') ? {} : { owner_id: undefined }) }
      const l = lead ? await api.patch<Lead>(`/leads/${lead.id}`, d) : await api.post<Lead>('/leads', d)
      for (const k of ['leads', 'lead', 'dashboard']) qc.invalidateQueries({ queryKey: [k] })
      toast(lead ? 'Lead updated' : `${l.name} added`); onClose(); if (onSaved) onSaved(l); else if (!lead) nav(`/leads/${l.id}`)
    } catch (e) { oops(e) } finally { setBusy(false) }
  }
  const read = async () => {
    setReading(true)
    try {
      const got = ai ? await api.post<Partial<Lead>>('/ai/lead', { text: paste }) : readMessage(paste)
      set(Object.fromEntries(Object.entries(got).filter(([, v]) => v !== '' && v != null)) as Partial<typeof f>); set({ source: 'WhatsApp' }); setMode(false); toast('Details filled in. Please check them.', 'info')
    } catch (e) { oops(e) } finally { setReading(false) }
  }
  return (
    <Modal open onClose={onClose} title={lead ? 'Edit lead' : 'Add a lead'} size="lg" foot={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="p" busy={busy} disabled={!f.name.trim() || !f.brand_id} onClick={save}>{lead ? 'Save changes' : 'Add lead'}</Btn></>}>
      {!lead && (mode
        ? <div className="bg-sand border border-line rounded-xl p-3 mb-4"><Area autoFocus label="Paste a WhatsApp chat, email or call note" rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Hi, this is Rohit. Looking for Dubai, 5 nights in January, 2 adults 1 child, budget 2 lakh" /><div className="flex gap-2 mt-2"><Btn sm kind="p" busy={reading} disabled={paste.trim().length < 5} icon={ai ? <Sparkles size={15} /> : undefined} onClick={read}>Fill the form</Btn><Btn sm onClick={() => setMode(false)}>Cancel</Btn></div></div>
        : <Btn className="mb-4" icon={<ClipboardPaste size={17} />} onClick={() => setMode(true)}>Fill from a message</Btn>)}
      <form className="grid sm:grid-cols-6 gap-x-3 gap-y-3.5" onSubmit={(e) => { e.preventDefault(); if (f.name.trim()) save() }}>
        <In wrap="sm:col-span-2" label="Guest name" required autoFocus={!lead && !mode} value={f.name} onChange={(e) => set({ name: e.target.value })} />
        <In wrap="sm:col-span-2" label="Phone or WhatsApp" type="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value, ...(picked || f.budget ? {} : { currency: currencyForPhone(e.target.value) }) })} />
        <In wrap="sm:col-span-2" label="Email" type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} />
        {!!dup.data?.matches.length && <div className="sm:col-span-6 flex gap-2.5 bg-gold-t rounded-xl px-3 py-2.5"><TriangleAlert size={18} className="text-gold2 shrink-0 mt-0.5" /><div>This number already has a lead: {dup.data.matches.map((m) => <button type="button" key={m.id} className="link mr-2" onClick={() => { nav(`/leads/${m.id}`); onClose() }}>{m.name}, {m.destination || 'no destination'} ({STAGE_LABEL[m.status]})</button>)}</div></div>}
        <Pick wrap="sm:col-span-2" label="Website" value={f.brand_id} onChange={(e) => set({ brand_id: e.target.value })}>{open.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Pick>
        <In wrap="sm:col-span-2" label="Destination" list="dests" value={f.destination} onChange={(e) => set({ destination: e.target.value })} /><datalist id="dests">{DESTINATIONS.map((d) => <option key={d.key} value={d.name} />)}</datalist>
        <Pick wrap="sm:col-span-2" label="Needs" value={f.service} onChange={(e) => set({ service: e.target.value as Kind })}>{KIND_KEYS.map((k) => <option key={k} value={k}>{KINDS[k].one}</option>)}</Pick>
        <In wrap="sm:col-span-2" label="Travelling from" value={f.city} onChange={(e) => set({ city: e.target.value })} />
        <In wrap="sm:col-span-2" label="Travel date" type="date" value={f.travel_date} onChange={(e) => set({ travel_date: e.target.value })} />
        <Num wrap="sm:col-span-1" label="Nights" value={f.nights || 0} max={90} onChange={(n) => set({ nights: n || null })} />
        <Num wrap="sm:col-span-1" label="Adults" min={1} value={f.adults} onChange={(adults) => set({ adults })} />
        <Num wrap="sm:col-span-1" label="Children" value={f.children} max={200} onChange={(children) => set({ children })} />
        <Rupee wrap="sm:col-span-2" cur={f.currency} label="Budget" value={f.budget} onChange={(n) => set({ budget: n || null })} />
        <Pick wrap="sm:col-span-1" label="Pays in" value={f.currency} onChange={(e) => { setPicked(true); set({ currency: e.target.value }) }}><CurOptions /></Pick>
        <Pick wrap="sm:col-span-2" label="Source" value={f.source} onChange={(e) => set({ source: e.target.value })}>{[...new Set([f.source, ...SOURCES])].map((s) => <option key={s}>{s}</option>)}</Pick>
        <Pick wrap="sm:col-span-2" label="Interest" value={f.priority} onChange={(e) => set({ priority: e.target.value as 'hot' })}><option value="hot">Hot: ready to book</option><option value="warm">Warm: comparing options</option><option value="cold">Cold: just looking</option></Pick>
        {can('leads.assign') && <Pick wrap="sm:col-span-2" label="Assigned to" value={f.owner_id || ''} onChange={(e) => set({ owner_id: e.target.value || null })}><option value="">Unassigned</option>{users.filter((u) => u.active && (u.all_brands || u.brand_ids.includes(f.brand_id))).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Pick>}
        <Area wrap="sm:col-span-6" label="What do they want?" value={f.message} onChange={(e) => set({ message: e.target.value })} />
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
