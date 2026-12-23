import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { ArrowLeft, BookmarkPlus, Check, CircleCheckBig, Combine, CopyPlus, FileDown, Handshake, ImagePlus, MoreHorizontal, Send, Trash2, TriangleAlert } from 'lucide-react'
import { THEMES, type Itinerary, type ItineraryDoc, type Lead, type ThemeKey } from '../../shared/types'
import { money } from '../../shared/format'
import { payName } from '../../shared/pay'
import { coverRef } from '../../shared/photos'
import { quoteTotal } from '../../shared/pricing'
import { KIND_KEYS, KINDS, span } from '../../shared/kinds'
import { api, ApiError, download, fileSafe } from '../lib/api'
import { makeTripPdf } from '../lib/pdf'
import { oops, toast, useApp } from '../lib/app'
import { Item, Menu } from '../Shell'
import { Area, Btn, confirmBox, Cover, ErrorCard, In, LineList, Num, Pick, Seg, Skel, Switch, Tag } from '../ui/kit'
import { BookForm } from '../ui/BookForm'
import { DayEditor } from '../ui/DayEditor'
import { CostEditor, PriceEditor } from '../ui/PriceEditor'
import { CabEditor, FlightEditor, GroupEditor, newGroup, OrderEditor, SightEditor, VisaEditor } from '../ui/ServiceEditors'
import { TOUR_ITEMS } from '../ui/kinds'
import { PdfView } from '../ui/PdfView'
import { PicPicker } from '../ui/Photos'
import { SendBox } from '../ui/Send'
import { ItStatus } from '../ui/Ticket'
import { HaveBox } from '../ui/WhatWeHave'

type Tab = 'trip' | 'days' | 'group' | 'what' | 'price' | 'details' | 'files' | 'cost'
/** Little paper sheet that hints at each design's character. */
function ThemeChip({ t, on, color, onClick }: { t: (typeof THEMES)[number]; on: boolean; color: string; onClick: () => void }) {
  const art: Record<ThemeKey, React.ReactNode> = {
    essential: <><path d="M4 4h32v2H4z" fill={color} /><path d="M4 9h32v9H4z" fill="#F6CFA0" /><path d="M4 22h14v2H4zM4 28h32M4 33h32M4 38h32" stroke="#D8C6B6" fill="#5b4a50" /></>,
    postcard: <><path d="M0 0h40v52H0z" fill="#FFF2DA" /><path d="M5 6l30-1v19l-30 1z" fill="#8ED2CB" stroke="#fff" strokeWidth="2.5" /><path d="M27 7h7v8h-7z" fill={color} stroke="#fff" /><rect x="5" y="30" width="30" height="7" rx="2.5" fill="#FFD9C7" /><rect x="5" y="40" width="30" height="7" rx="2.5" fill="#CDE9E1" /></>,
    signature: <><path d="M0 0h40v36H0z" fill="#F7B98D" /><circle cx="26" cy="14" r="7" fill="#FFE9B8" /><path d="M0 27q12-7 22-2t18-3v14H0z" fill="#3E9C95" /><path d="M5 31h30v17H5z" fill="#FFFDF9" /><path d="M9 36h17v2.5H9zM9 42h10v1H9z" fill={color} /></>,
    maharaja: <><path d="M0 0h40v52H0z" fill="#FFFAEE" /><path d="M2 2h36v48H2z" fill="none" stroke="#B98226" /><path d="M8 34V18q0-5 5-6 1-4 7-6 6 2 7 6 5 1 5 6v16z" fill="#F0A469" stroke="#B98226" /><path d="M12 40h16v2.5H12z" fill={color} /></>,
    wilderness: <><path d="M0 0h40v52H0z" fill="#F8EFD6" /><path d="M5 5h22v3.500H5z" fill="#3E6130" /><g transform="rotate(-3 20 26)"><path d="M6 14h28v22H6z" fill="#fff" /><path d="M8 16h24v15H8z" fill="#9CBB74" /><circle cx="20" cy="27" r="4" fill="#E8892B" /></g><circle cx="10" cy="44" r="4" fill="none" stroke="#A8481F" /></>,
  }
  return <button type="button" aria-pressed={on} onClick={onClick} title={t.blurb} className={`min-w-0 rounded-xl p-1.5 border-2 text-center transition-colors ${on ? 'border-jamun bg-jamun-t' : 'border-transparent hover:bg-sand'}`}><svg viewBox="0 0 40 52" className="w-full h-[72px] rounded bg-white shadow-soft mx-auto" preserveAspectRatio="xMidYMid meet" aria-hidden>{art[t.key]}</svg><span className="block font-head font-[650] text-[14px] mt-1 leading-tight">{t.name}</span><span className="block text-[12.5px] text-ink3 leading-tight">{t.tier}</span></button>
}

export default function Editor() { const { id = '' } = useParams(); return <Loaded key={id} id={id} /> }
function Loaded({ id }: { id: string }) {
  const [n, setN] = useState(0), q = useQuery({ queryKey: ['itinerary', id, n], queryFn: () => api.get<Itinerary>(`/itineraries/${id}`), staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false })
  if (q.isError) return <ErrorCard e={q.error} retry={() => q.refetch()} />
  if (!q.data) return <div className="p-6"><Skel n={3} h={160} /></div>
  return <Edit key={n} first={q.data} reload={() => setN(n + 1)} />
}
function Edit({ first, reload }: { first: Itinerary; reload: () => void }) {
  const { can, brands, brand, me } = useApp(), nav = useNavigate(), qc = useQueryClient(), id = first.id
  const [it, setIt] = useState(first), [v, setV] = useState({ doc: first.doc, theme: first.theme, brand_id: first.brand_id, costing: first.costing }), [state, setState] = useState<'saved' | 'dirty' | 'saving' | 'error' | 'conflict'>('saved')
  const [tab, setTab] = useState<Tab>('trip'), [side, setSide] = useState<'edit' | 'preview'>('edit'), [box, setBox] = useState<'' | 'send' | 'book' | 'cover' | 'have'>(''), loc = useLocation(), [checks, setChecks] = useState<string[]>(() => (loc.state as { checks?: string[] } | null)?.checks || []), [busy, setBusy] = useState('')
  const live = useRef(v), version = useRef(first.version), saving = useRef<Promise<void> | null>(null), dirty = useRef(false); 
  const editable = can('itineraries.create') && (!it.is_template || can('templates.manage')), b = brand(v.brand_id) || brands[0], doc = v.doc
  const lead = useQuery({ queryKey: ['lead', it.lead_id], enabled: !!it.lead_id, retry: false, queryFn: () => api.get<{ lead: Lead }>(`/leads/${it.lead_id}`) })

  const save = useCallback(async (): Promise<void> => {
    if (saving.current) { await saving.current; if (!dirty.current) return }
    if (!dirty.current) return
    const run = async () => {
      dirty.current = false; setState('saving'); const s = live.current
      try {
        const r = await api.put<{ version: number; total: number }>(`/itineraries/${id}`, { ...s, lead_id: first.lead_id, is_template: first.is_template, version: version.current })
        version.current = r.version; setIt((x) => ({ ...x, total: r.total })); setState(dirty.current ? 'dirty' : 'saved'); qc.invalidateQueries({ queryKey: ['itineraries'] }); qc.invalidateQueries({ queryKey: ['lead'] })
      } catch (e) { if (e instanceof ApiError && e.status === 409) setState('conflict'); else { dirty.current = true; setState('error'); throw e } }
    }
    saving.current = run(); try { await saving.current } finally { saving.current = null }
  }, [id, first.lead_id, first.is_template, qc])
  const change = (p: Partial<typeof v>) => { if (!editable || state === 'conflict') return; live.current = { ...live.current, ...p }; setV(live.current); dirty.current = true; setState('dirty') }
  const set = (p: Partial<ItineraryDoc> | ((d: ItineraryDoc) => Partial<ItineraryDoc>)) => change({ doc: { ...live.current.doc, ...(typeof p === 'function' ? p(live.current.doc) : p) } })
  useEffect(() => { if (state !== 'dirty') return; const t = setTimeout(() => { save().catch(() => {}) }, 1200); return () => clearTimeout(t) }, [v, state, save])
  useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (dirty.current || saving.current) e.preventDefault() }; window.addEventListener('beforeunload', f); return () => { window.removeEventListener('beforeunload', f); if (dirty.current) save().catch(oops) } }, [save])
  /** Saves first, so what is sent is always what is stored. */
  const after = async (key: string, f: () => unknown) => { setBusy(key); try { await save(); await f() } catch (e) { oops(e) } finally { setBusy('') } }
  const pdfIn = { doc, brand: b, theme: v.theme, ref: it.ref, agent: { name: me.name, phone: me.phone } }
  const savePdf = () => after('pdf', async () => { download(await makeTripPdf(pdfIn), `${fileSafe([doc.title || doc.destination, doc.customer].filter(Boolean).join(' '))}.pdf`); if (it.status === 'draft' && !it.is_template) toast('PDF saved', 'ok', { label: 'Mark as sent', run: () => { api.post(`/itineraries/${id}/sent`, { channel: 'PDF' }).then(() => setIt((x) => ({ ...x, status: 'sent' })), oops) } }) })
  const copy = (as_template: boolean) => after('copy', async () => { const r = await api.post<Itinerary>(`/itineraries/${id}/copy`, { as_template }); qc.invalidateQueries({ queryKey: ['itineraries'] }); toast(as_template ? 'Saved as a template' : 'Copy created', 'ok', as_template ? { label: 'Open template', run: () => nav(`/itineraries/${r.id}`) } : undefined); if (!as_template) nav(`/itineraries/${r.id}`) })
  const del = async () => { if (!(await confirmBox(it.is_template ? 'Delete this template?' : 'Delete this itinerary?', it.share_token ? 'The guest link stops working. This cannot be undone.' : 'This cannot be undone.'))) return; try { dirty.current = false; await api.del(`/itineraries/${id}`); qc.invalidateQueries({ queryKey: ['itineraries'] }); qc.invalidateQueries({ queryKey: ['lead'] }); nav(it.lead_id ? `/leads/${it.lead_id}` : '/itineraries') } catch (e) { oops(e) } }
  const total = quoteTotal(doc), show = (k: keyof ItineraryDoc['show'], label: string, sub?: string) => <Switch key={k} label={label} sub={sub} on={doc.show[k]} onChange={(on) => set({ show: { ...doc.show, [k]: on } })} />
  return (
    <div className="max-w-[1600px] mx-auto">
      <header className="px-4 md:px-7 pt-4 pb-3 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 grow"><Link to={it.lead_id ? `/leads/${it.lead_id}` : '/itineraries'} className="link text-[14px] inline-flex items-center gap-1"><ArrowLeft size={15} />{it.lead_id ? lead.data?.lead.name || 'Lead' : 'Itineraries'}</Link><div className="flex items-center gap-2.5 flex-wrap"><h1 className="truncate text-[25px]">{doc.title || 'Untitled itinerary'}</h1>{it.is_template ? <span className="chip bg-gold-t text-gold2">Template</span> : <ItStatus s={it.status} />}<span role="status" className={`text-[14px] inline-flex items-center gap-1 ${state === 'error' || state === 'conflict' ? 'text-chili' : 'text-ink3'}`}>{state === 'saved' && <Check size={14} />}{{ saved: 'Saved', dirty: 'Editing', saving: 'Saving', error: 'Not saved', conflict: 'Not saved' }[state]}</span>{state === 'error' && <button type="button" className="link text-[14px]" onClick={() => save().catch(oops)}>Try again</button>}</div></div>
        <div className="flex gap-2 items-center"><span className="fig text-[22px] mr-2 max-sm:hidden">{total ? money(total, doc.currency) : ''}</span><Btn busy={busy === 'pdf'} icon={<FileDown size={17} />} onClick={savePdf}><span className="max-sm:hidden">Download PDF</span><span className="sm:hidden">PDF</span></Btn>{!it.is_template && editable && <Btn kind="w" busy={busy === 'send'} icon={<Send size={17} />} onClick={() => after('send', () => setBox('send'))}>Send</Btn>}
          {editable && <Menu right label="More actions" w="w-60" button={() => <span className="btn btn-s btn-i"><MoreHorizontal size={18} /></span>}>{(close) => <>{!it.is_template && can('bookings.manage') && <Item onClick={() => { close(); after('book', () => setBox('book')) }}><CircleCheckBig size={16} />Confirm booking</Item>}{!it.is_template && <Item onClick={() => { close(); after('mix', () => nav(`/itineraries/combine?ids=${id}${it.lead_id ? `&lead=${it.lead_id}` : ''}`)) }}><Combine size={16} />Combine with other quotes</Item>}{can('vendors.view') && <Item onClick={() => { close(); setBox('have') }}><Handshake size={16} />Add a vendor rate</Item>}<Item onClick={() => { close(); copy(false) }}><CopyPlus size={16} />Duplicate</Item>{!it.is_template && can('templates.manage') && <Item onClick={() => { close(); copy(true) }}><BookmarkPlus size={16} />Save as template</Item>}<Item onClick={() => { close(); del() }}><Trash2 size={16} className="text-chili" />Delete</Item></>}</Menu>}</div>
      </header>
      {checks.length > 0 && <div className="mx-4 md:mx-7 mb-3 bg-gold-t rounded-xl px-4 py-3 flex items-start gap-3"><TriangleAlert size={18} className="text-gold2 mt-0.5 shrink-0" /><div className="grow"><b className="font-medium">Check before you send</b><ul>{checks.map((x) => <li key={x}>{x}</li>)}</ul></div><Btn sm kind="g" onClick={() => { setChecks([]); nav(loc.pathname, { replace: true, state: null }) }}>Done</Btn></div>}
      {state === 'conflict' && <div className="mx-4 md:mx-7 mb-3 bg-gold-t rounded-xl p-3 flex flex-wrap items-center gap-3"><TriangleAlert size={18} className="text-gold2" /><span className="grow">Someone else saved this itinerary while you were editing. Load their version to continue. Your last change is not included.</span><Btn sm onClick={reload}>Load their version</Btn></div>}
      <div className="lg:hidden px-4 mb-3"><Seg full label="View" value={side} onChange={setSide} items={[['edit', 'Edit'], ['preview', 'PDF preview']]} /></div>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(380px,44%)] border-t border-line">
        <fieldset disabled={!editable} className={`min-w-0 px-4 md:px-7 py-5 ${side === 'preview' ? 'max-lg:hidden' : ''}`}>
          <div className="scroll-x mb-5 -mx-1 px-1"><Seg label="Section" value={tab} onChange={setTab} items={[['trip', 'Trip'], ...(doc.kind === 'package' || doc.days.length ? [['days', `Days (${doc.days.length})`] as [Tab, string]] : []), ...(doc.tour === 'group' ? [['group', 'Group dates'] as [Tab, string]] : []), ...(doc.kind === 'hotels' ? [] : [['what', doc.kind === 'package' ? 'Flights, cabs, visa' : KINDS[doc.kind].name] as [Tab, string]]), ['price', doc.kind === 'package' || doc.kind === 'hotels' ? 'Hotels and price' : 'Price'], ['details', 'Inclusions and terms'], ['files', doc.files.length ? `Files (${doc.files.length})` : 'Files and order'], ...(can('costing.view') ? [['cost', 'Costing'] as [Tab, string]] : [])]} /></div>
          {tab === 'trip' && <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
            <section className="card p-4 flex flex-wrap items-end gap-4"><Pick wrap="w-52" label="Quote for" value={doc.kind} onChange={(e) => set({ kind: e.target.value as typeof doc.kind })}>{KIND_KEYS.map((k) => <option key={k} value={k}>{KINDS[k].one}</option>)}</Pick>{(doc.kind === 'package' || doc.tour === 'group') && <div><span className="lab">Who travels</span><Seg label="Who travels" value={doc.tour} onChange={(tour) => set((d) => ({ tour, group: tour === 'group' ? d.group || newGroup(d) : d.group }))} items={TOUR_ITEMS} /></div>}{doc.tour === 'group' && <button type="button" className="link pb-2" onClick={() => setTab('group')}>Set dates and seats</button>}</section>
            <section className="card overflow-hidden"><div className="relative"><Cover k={doc.scene} media={coverRef(doc)} className="w-full h-44" /><Btn sm className="absolute right-3 bottom-3" icon={<ImagePlus size={15} />} onClick={() => setBox('cover')}>Change cover</Btn></div><div className="p-4 grid gap-3.5"><div className="grid sm:grid-cols-2 gap-3"><In label="Title" value={doc.title} onChange={(e) => set({ title: e.target.value })} /><In label="Tagline" value={doc.subtitle} onChange={(e) => set({ subtitle: e.target.value })} /></div><Area label="Opening note" value={doc.intro} onChange={(e) => set({ intro: e.target.value })} /></div></section>
            <section className="card p-4 grid grid-cols-2 sm:grid-cols-6 gap-3"><In wrap="col-span-2 sm:col-span-3" label="Guest name" value={doc.customer} onChange={(e) => set({ customer: e.target.value })} /><In wrap="col-span-2 sm:col-span-3" label="Destination" value={doc.destination} onChange={(e) => set({ destination: e.target.value })} /><In wrap="col-span-2" label="Start date" type="date" value={doc.start_date} onChange={(e) => set({ start_date: e.target.value })} hint={doc.start_date && span(doc).end ? `Ends ${span(doc).end.split('-').reverse().join('/')}` : 'Optional'} /><Num wrap="sm:col-span-2" label="Adults" min={1} value={doc.adults} max={500} onChange={(adults) => set({ adults })} /><Num wrap="sm:col-span-2" label="Children" value={doc.children} max={200} onChange={(children) => set({ children })} /><In wrap="col-span-2 sm:col-span-3" label="Price valid until" type="date" value={doc.valid_till} onChange={(e) => set({ valid_till: e.target.value })} /><Pick wrap="col-span-2 sm:col-span-3" label="Website" value={v.brand_id} onChange={(e) => { const n = brand(e.target.value)!; change({ brand_id: n.id, theme: n.theme, doc: { ...doc, payment_terms: doc.payment_terms === b.payment_terms ? n.payment_terms : doc.payment_terms, cancellation: doc.cancellation === b.cancellation ? n.cancellation : doc.cancellation } }) }}>{brands.filter((x) => x.active || x.id === v.brand_id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Pick></section>
            <section className="card p-4"><h3 className="mb-2">Highlights</h3><LineList items={doc.highlights} onChange={(highlights) => set({ highlights })} add="Add highlight" label="Highlight" /></section></div>}
          {tab === 'days' && <DayEditor doc={doc} set={set} />}
          {tab === 'group' && <GroupEditor doc={doc} set={set} />}
          {tab === 'what' && <div className="grid grid-cols-[minmax(0,1fr)] gap-5">{can('vendors.view') && <button type="button" className="link inline-flex items-center gap-1.5 w-fit" onClick={() => setBox('have')}><Handshake size={16} />Add from vendor rates</button>}{(doc.kind === 'package' || doc.kind === 'flights' || doc.flights.length > 0) && <FlightEditor doc={doc} set={set} />}{(doc.kind === 'package' || doc.kind === 'cabs' || doc.cabs.length > 0) && <CabEditor doc={doc} set={set} />}{(doc.kind === 'activities' || doc.sights.length > 0) && <SightEditor doc={doc} set={set} />}{(doc.kind === 'package' || doc.kind === 'visa' || doc.visas.length > 0) && <VisaEditor doc={doc} set={set} />}</div>}
          {tab === 'price' && <PriceEditor doc={doc} set={set} />}
          {tab === 'files' && <OrderEditor doc={doc} set={set} />}
          {tab === 'details' && <div className="grid gap-5"><div className="grid md:grid-cols-2 gap-5"><section className="card p-4"><h3 className="mb-2">Included</h3><LineList items={doc.inclusions} onChange={(inclusions) => set({ inclusions })} add="Add line" label="Included" /></section><section className="card p-4"><h3 className="mb-2">Not included</h3><LineList items={doc.exclusions} onChange={(exclusions) => set({ exclusions })} add="Add line" label="Not included" /></section></div>
            <section className="card p-4"><h3 className="mb-2">Good to know</h3><LineList items={doc.notes} onChange={(notes) => set({ notes })} add="Add note" label="Note" /></section>
            <section className="card p-4 grid md:grid-cols-2 gap-4"><Area label="Payment terms" rows={5} value={doc.payment_terms} onChange={(e) => set({ payment_terms: e.target.value })} /><Area label="Cancellation policy" rows={5} value={doc.cancellation} onChange={(e) => set({ cancellation: e.target.value })} /></section>
            <section className="card p-4"><h3 className="mb-1">What the guest sees</h3><div className="grid md:grid-cols-2 gap-x-8">{show('price', 'Price')}{show('breakup', 'Price break-up', 'Per person rates, GST and TCS lines')}{show('hotels', 'Hotels')}{show('flights', 'Flights')}{show('terms', 'Payment and cancellation terms')}{show('bank', 'Ways to pay', b.pay?.length ? b.pay.map(payName).join(', ') : 'Add bank accounts and UPI first in Admin, Payments')}<div className="py-1.5"><span className="lab">Pictures</span><Seg label="Pictures" value={!doc.show.dayArt ? 'none' : doc.pictures === 'art' ? 'art' : 'photo'} onChange={(p) => set({ pictures: p === 'art' ? 'art' : 'photo', show: { ...doc.show, dayArt: p !== 'none' } })} items={[['photo', 'Photographs'], ['art', 'Illustrations'], ['none', 'Cover only']]} /></div></div></section></div>}
          {tab === 'cost' && <CostEditor doc={doc} costing={v.costing || { items: [], markup_pct: 15 }} setCosting={(costing) => change({ costing })} set={set} />}
        </fieldset>
        <aside className={`bg-[#f4e9dc] border-l border-line px-4 md:px-6 py-5 min-w-0 lg:sticky lg:top-14 lg:h-[calc(100dvh-56px)] overflow-y-auto ${side === 'edit' ? 'max-lg:hidden' : ''}`}>
          <div className="grid grid-cols-5 gap-1 mb-4" role="group" aria-label="PDF design">{THEMES.map((t) => <ThemeChip key={t.key} t={t} on={v.theme === t.key} color={b.color} onClick={() => change({ theme: t.key })} />)}</div>
          <PdfView input={pdfIn} />
          <p className="text-[13.5px] text-ink3 flex items-center gap-2"><Tag sm b={b} full /> name, colours and logo are used.</p></aside>
      </div>
      {box === 'send' && <SendBox it={it} doc={doc} brand={b} theme={v.theme} lead={lead.data?.lead} phone={lead.data?.lead.phone || ''} onClose={() => setBox('')} onSent={() => setIt((x) => (x.status === 'draft' ? { ...x, status: 'sent' } : x))} onShare={(share_token) => setIt((x) => ({ ...x, share_token }))} />}
      {box === 'have' && <HaveBox want={{ kind: doc.kind, destination: doc.destination, nights: doc.nights || null, date: doc.start_date || null, pax: doc.adults + doc.children, not: id }} itinerary={{ id, brand_id: v.brand_id, before: save, version: () => version.current }} onClose={() => setBox('')} onAdded={reload} />}
      {box === 'book' && <BookForm it={{ ...it, ...v, costing: v.costing }} lead={lead.data?.lead} onClose={() => setBox('')} />}
      {box === 'cover' && <PicPicker title="Cover picture" scene={doc.scene} onClose={() => setBox('')} start={doc.destination} onPhoto={(p) => set((d) => ({ cover_media_id: p.ref, credits: p.credit ? { ...d.credits, [p.ref]: p.credit } : d.credits }))} onScene={(scene) => set({ scene, cover_media_id: 'art' })} />}
    </div>
  )
}
