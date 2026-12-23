import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router'
import { closestCenter, DndContext, DragOverlay, pointerWithin, useDraggable, useDroppable, type CollisionDetection, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { Check, FileUp, GripVertical, Plus, Search, TriangleAlert, X } from 'lucide-react'
import { THEMES, type DocFile, type Itinerary, type Kind, type Lead, type ThemeKey } from '../../shared/types'
import { inCurrency } from '../../shared/currency'
import { combine } from '../../shared/combine'
import { emptyDoc } from '../../shared/destinations'
import { money, pax } from '../../shared/format'
import { KIND_KEYS, KINDS, lengthText, spanText } from '../../shared/kinds'
import { priceOption, quoteTotal } from '../../shared/pricing'
import { api, qs } from '../lib/api'
import { oops, useApp, useDebounced } from '../lib/app'
import { Btn, Cover, In, Modal, Page, Pick, Seg, Skel, Tag } from '../ui/kit'
import { FILE_TYPES, FileRow, useDocUpload } from '../ui/Files'
import { KIND_ICON, KindTag } from '../ui/kinds'
import { SortRow, useDragSensors } from '../ui/Sort'
import { rowCover, type ItinRow } from '../ui/Ticket'

const facts = (i: ItinRow) => [i.customer || i.lead_name, i.destination, i.total ? money(i.total, i.currency) : 'No price yet'].filter(Boolean).join(', ')
function Card({ i, on, add, ghost }: { i: ItinRow; on?: boolean; add?: () => void; ghost?: boolean }) {
  const { brand } = useApp(), d = useDraggable({ id: `shelf:${i.id}`, disabled: on || ghost, data: { row: i } })
  return (
    <li ref={d.setNodeRef} className={`card flex items-center gap-3 p-2 pr-3 list-none ${ghost ? 'shadow-pop cursor-grabbing rotate-1' : ''} ${d.isDragging ? 'opacity-35' : ''} ${on ? 'opacity-60' : ''}`}>
      <div {...(on || ghost ? {} : { ...d.listeners, ...d.attributes })} aria-label={`Drag ${i.title}`} className={`flex items-center gap-3 grow min-w-0 rounded-lg ${on ? '' : 'cursor-grab touch-manipulation'}`}><GripVertical size={16} className={`text-ink3 shrink-0 ${on ? 'invisible' : ''}`} /><Cover k={i.scene || 'voyage'} media={rowCover(i)} className="w-16 h-14 rounded-lg shrink-0 -ml-1.5" />
        <div className="min-w-0 leading-snug"><b className="font-medium block truncate">{i.title || 'Untitled'}</b><span className="text-[13.5px] text-ink3 block truncate">{facts(i)}</span><span className="text-[13px] text-ink2 flex items-center gap-2.5 mt-0.5"><KindTag k={i.kind} group={i.tour === 'group'} />{i.is_template ? <span>Template</span> : <Tag sm b={brand(i.brand_id)} />}</span></div></div>
      {add && (on ? <span className="text-leaf inline-flex items-center gap-1 text-[14px] font-medium"><Check size={16} />Added</span> : <Btn sm icon={<Plus size={15} />} aria-label={`Add ${i.title}`} onClick={add}>Add</Btn>)}
    </li>
  )
}
/** Takes quotes dragged from the list and files dragged from the computer. */
function Tray({ held, onFiles, children }: { held: boolean; onFiles: (f: FileList) => void; children: ReactNode }) {
  const d = useDroppable({ id: 'tray' }), [over, setOver] = useState(false)
  return <div ref={d.setNodeRef} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={() => setOver(false)} onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setOver(false); onFiles(e.dataTransfer.files) }} className={`rounded-2xl border-2 border-dashed p-3 transition-colors ${over || (held && d.isOver) ? 'border-jamun bg-jamun-t' : held ? 'border-jamun/50 bg-card' : 'border-line2 bg-card'}`}>{children}</div>
}
/** Prefer whatever is under the pointer, and fall back to the nearest row when sorting from the keyboard. */
const hit: CollisionDetection = (a) => { const p = pointerWithin(a); const rows = p.filter((x) => x.id !== 'tray'); return rows.length ? rows : p.length ? p : a.pointerCoordinates ? [] : closestCenter(a) }

export default function Combine() {
  const [sp] = useSearchParams(), nav = useNavigate(), qc = useQueryClient(), { brands, brand, brandId, settings } = useApp(), leadId = sp.get('lead') || ''
  const [ids, setIds] = useState<string[]>(() => (sp.get('ids') || '').split(',').filter(Boolean).slice(0, 12)), [files, setFiles] = useState<DocFile[]>([]), [text, setText] = useState(''), q = useDebounced(text.trim()), [kind, setKind] = useState<Kind | ''>(''), [from, setFrom] = useState<'lead' | 'quotes' | 'templates'>(leadId ? 'lead' : 'quotes')
  const [held, setHeld] = useState<ItinRow | null>(null), [busy, setBusy] = useState(false), [title, setTitle] = useState<string | null>(null), [bid, setBid] = useState(''), [theme, setTheme] = useState<ThemeKey | ''>(''), [checks, setChecks] = useState<{ id: string; list: string[] } | null>(null)
  const lead = useQuery({ queryKey: ['lead', leadId], enabled: !!leadId, queryFn: () => api.get<{ lead: Lead }>(`/leads/${leadId}`) }).data?.lead
  const shelf = useQuery({ queryKey: ['itineraries', 'shelf', from, brandId, kind, q, leadId], queryFn: () => api.get<{ itineraries: ItinRow[] }>(`/itineraries${qs({ templates: from === 'templates' && 1, lead: from === 'lead' && leadId, brand: from === 'lead' ? '' : brandId, kind, q })}`), placeholderData: (p) => p })
  const full = useQueries({ queries: ids.map((id) => ({ queryKey: ['itinerary-piece', id], queryFn: () => api.get<Itinerary>(`/itineraries/${id}`), staleTime: 0, retry: false })) }), loaded = full.map((x) => x.data).filter((x): x is Itinerary => !!x), stamp = loaded.map((x) => `${x.id}.${x.version}`).join()
  const b = brand(bid || lead?.brand_id || loaded[0]?.brand_id || brandId) || brands[0], input = useRef<HTMLInputElement>(null), up = useDocUpload((f) => setFiles((x) => [...x, ...f].slice(0, 20)))
  const made = useMemo(() => {
    if (!loaded.length || !b) return null
    const base = inCurrency(emptyDoc(b, settings), lead?.currency, settings); if (lead) Object.assign(base, { customer: lead.name, adults: lead.adults, children: lead.children, start_date: lead.travel_date || '', destination: lead.destination })
    return combine(loaded.map((x) => ({ doc: x.doc })), base, files)
  }, [stamp, b?.id, lead?.id, files]) // eslint-disable-line react-hooks/exhaustive-deps
  const rows = shelf.data?.itineraries || [], main = loaded.find((x) => x.doc.kind === 'package') || loaded[0], look = (theme || main?.theme || b?.theme || 'essential') as ThemeKey, sensors = useDragSensors()
  useEffect(() => { const bad = full.findIndex((x) => x.isError); if (bad >= 0) { oops(full[bad].error); setIds((l) => l.filter((_, i) => i !== bad)) } }, [full.map((x) => x.status).join()]) // eslint-disable-line react-hooks/exhaustive-deps
  // A complete package goes to the top, since it leads the itinerary.
  const add = (id: string, at = rows.find((r) => r.id === id)?.kind === 'package' ? 0 : ids.length) => setIds((l) => (l.includes(id) || l.length >= 12 ? l : [...l.slice(0, at), id, ...l.slice(at)]))
  const end = (e: DragEndEvent) => {
    setHeld(null); if (!e.over) return; const a = String(e.active.id), o = String(e.over.id)
    if (a.startsWith('shelf:')) { const at = ids.indexOf(o); return add(a.slice(6), at < 0 ? undefined : at) }
    if (a !== o && ids.includes(o)) setIds((l) => arrayMove(l, l.indexOf(a), l.indexOf(o)))
  }
  const create = async () => {
    setBusy(true)
    try {
      const r = await api.post<{ id: string; checks: string[] }>('/itineraries/combine', { ids, files, brand_id: b.id, lead_id: leadId || (new Set(loaded.map((x) => x.lead_id)).size === 1 ? loaded[0].lead_id : null), theme: look, title: title ?? '' })
      qc.invalidateQueries({ queryKey: ['itineraries'] }); qc.invalidateQueries({ queryKey: ['lead'] }); if (r.checks.length) setChecks({ id: r.id, list: r.checks }); else nav(`/itineraries/${r.id}`)
    } catch (e) { oops(e) } finally { setBusy(false) }
  }
  const doc = made?.doc, sum = doc ? quoteTotal(doc) : 0, first = doc?.options.find((o) => priceOption(doc, o).total === sum) || doc?.options[0]
  return (
    <Page title="Combine into one itinerary" back={leadId ? [`/leads/${leadId}`, lead?.name || 'Lead'] : ['/itineraries', 'Itineraries']} sub="Drag quotes to the right. Drop tickets and PDFs from your computer there too.">
      <DndContext sensors={sensors} collisionDetection={hit} onDragStart={(e) => setHeld((e.active.data.current?.row as ItinRow) || null)} onDragCancel={() => setHeld(null)} onDragEnd={end}>
        <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-6 items-start">
          <section aria-label="Saved quotes"><div className="flex flex-wrap gap-2 mb-3"><Seg label="Show" value={from} onChange={setFrom} items={[...(leadId ? [['lead', 'This lead'] as ['lead', string]] : []), ['quotes', 'All quotes'], ['templates', 'Templates']]} /><div className="relative grow min-w-44"><Search size={16} className="absolute left-2.5 top-2 text-ink3" /><input aria-label="Search quotes" className="field field-sm pl-8" placeholder="Guest, title or destination" value={text} onChange={(e) => setText(e.target.value)} /></div></div>
            <div className="scroll-x flex gap-1.5 mb-3 pb-1" role="group" aria-label="Type">{(['', ...KIND_KEYS] as const).map((k) => { const I = k ? KIND_ICON[k] : null; return <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`h-8 px-3 rounded-full border text-[14px] font-medium whitespace-nowrap inline-flex items-center gap-1.5 ${kind === k ? 'bg-jamun-t border-jamun text-jamun' : 'bg-card border-line2 text-ink2'}`}>{I && <I size={14} />}{k ? KINDS[k].name : 'All types'}</button> })}</div>
            {shelf.isPending ? <Skel n={4} h={76} /> : rows.length ? <ul className="grid gap-2 lg:max-h-[calc(100dvh-290px)] overflow-y-auto pr-1 -mr-1 pb-2">{rows.map((i) => <Card key={i.id} i={i} on={ids.includes(i.id)} add={() => add(i.id)} />)}</ul> : <p className="text-ink2 py-8 text-center">{q || kind ? 'Nothing matches.' : from === 'lead' ? 'This lead has no quotes yet.' : 'Nothing saved here yet.'}</p>}</section>
          <section aria-label="Final itinerary" className="lg:sticky lg:top-20 grid gap-4">
            <Tray held={!!held} onFiles={up.add}>
              {ids.length > 0 && <SortableContext items={ids} strategy={verticalListSortingStrategy}><ul className="grid gap-2">{ids.map((id, n) => { const x = full[n]?.data; return <SortRow key={id} id={id} label={x?.title || `quote ${n + 1}`} className="bg-sand rounded-xl pr-1.5 min-h-14">{x ? <><div className="grow min-w-0 leading-snug py-2"><b className="font-medium block truncate">{x.title || 'Untitled'}</b><span className="text-[13.5px] text-ink2 flex flex-wrap gap-x-3"><KindTag k={x.doc.kind} group={x.doc.tour === 'group'} /><span>{[spanText(x.doc), pax(x.doc.adults, x.doc.children)].filter(Boolean).join(', ')}</span></span></div><span className="num font-semibold whitespace-nowrap">{quoteTotal(x.doc) ? money(quoteTotal(x.doc), x.doc.currency) : ''}</span></> : <div className="skel grow h-9" />}<Btn kind="g" sm aria-label={`Take out ${x?.title || 'quote'}`} icon={<X size={16} />} onClick={() => setIds((l) => l.filter((i) => i !== id))} /></SortRow> })}</ul></SortableContext>}
              {files.length > 0 && <ul className={`grid gap-2 ${ids.length ? 'mt-2' : ''}`}>{files.map((f) => <li key={f.id} className="bg-sand rounded-xl pl-3 pr-1.5 min-h-11 flex items-center gap-2"><FileRow f={f} onRemove={() => setFiles((l) => l.filter((x) => x.id !== f.id))} /></li>)}</ul>}
              <div className={`text-center px-4 ${ids.length || files.length ? 'pt-4 pb-2' : 'py-14'}`}>{!ids.length && !files.length && <><FileUp size={26} className="mx-auto text-jamun mb-2" /><b className="font-head font-[650] text-[18px] block">Drop the first quote here</b><p className="text-ink2 max-w-xs mx-auto mt-1 mb-3">Put the main package first. Flights, hotels, cabs and visa can follow in any order.</p></>}<Btn sm busy={!!up.busy} icon={<FileUp size={15} />} onClick={() => input.current?.click()}>{up.busy ? `Adding ${up.busy}` : 'Add a PDF or picture'}</Btn><input ref={input} type="file" hidden multiple accept={FILE_TYPES} onChange={(e) => { up.add(e.target.files); e.target.value = '' }} /></div>
            </Tray>
            {doc && first && <div className="card p-4 grid gap-4">
              <div className="grid sm:grid-cols-3 gap-3"><In wrap="sm:col-span-3" label="Title" value={title ?? doc.title} onChange={(e) => setTitle(e.target.value)} /><Pick wrap="sm:col-span-2" label="Website" value={b.id} onChange={(e) => setBid(e.target.value)}>{brands.filter((x) => x.active || x.id === b.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Pick><Pick label="PDF design" value={look} onChange={(e) => setTheme(e.target.value as ThemeKey)}>{THEMES.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}</Pick></div>
              <p className="text-ink2">{[doc.customer, spanText(doc) || 'No dates yet', lengthText(doc), pax(doc.adults, doc.children)].filter(Boolean).join(', ')}</p>
              <dl className="grid gap-1.5">{(first.lines || []).map((l) => <div key={l.id} className="flex justify-between gap-4"><dt className="text-ink2 truncate">{l.label}</dt><dd className="num">{money(l.amount, doc.currency)}</dd></div>)}{(() => { const p = priceOption(doc, first); return <>{p.discount > 0 && <div className="flex justify-between"><dt className="text-ink2">Discount</dt><dd className="num">− {money(p.discount, doc.currency)}</dd></div>}{p.gst > 0 && <div className="flex justify-between"><dt className="text-ink2">GST {doc.gst_pct}%</dt><dd className="num">{money(p.gst, doc.currency)}</dd></div>}{p.tcs > 0 && <div className="flex justify-between"><dt className="text-ink2">TCS {doc.tcs_pct}%</dt><dd className="num">{money(p.tcs, doc.currency)}</dd></div>}</> })()}<div className="flex justify-between items-baseline border-t border-line pt-2 mt-1"><dt className="font-medium">{doc.options.length > 1 ? `Total, ${first.name}` : 'Total'}</dt><dd className="fig text-[24px] text-jamun">{sum ? money(sum, doc.currency) : 'No price yet'}</dd></div></dl>
              {made.checks.length > 0 && <ul className="bg-gold-t rounded-xl px-3.5 py-3 grid gap-1.5 text-[14.5px]">{made.checks.map((c) => <li key={c} className="flex gap-2"><TriangleAlert size={16} className="text-gold2 shrink-0 mt-0.5" />{c}</li>)}</ul>}
              <Btn kind="p" busy={busy} disabled={loaded.length < ids.length || !!up.busy || (ids.length < 2 && !files.length)} onClick={create}>Create itinerary</Btn>
              <p className="text-[14px] text-ink3 -mt-1">{ids.length < 2 && !files.length ? 'Add another quote or a file to combine.' : 'The original quotes stay as they are.'}</p></div>}
          </section>
        </div>
        <DragOverlay>{held && <Card i={held} ghost />}</DragOverlay>
      </DndContext>
      {checks && <Modal open size="sm" onClose={() => nav(`/itineraries/${checks.id}`)} title="Itinerary created" foot={<Btn kind="p" onClick={() => nav(`/itineraries/${checks.id}`)}>Open itinerary</Btn>}><p className="mb-2">Check these before you send it:</p><ul className="list-disc pl-5 grid gap-1.5">{checks.list.map((c) => <li key={c}>{c}</li>)}</ul></Modal>}
    </Page>
  )
}
