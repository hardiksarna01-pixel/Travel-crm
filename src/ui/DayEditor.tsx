import { useState } from 'react'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { coverRef, dayPics, pickFor } from '../../shared/photos'
import { ChevronDown, Copy, GripVertical, ImagePlus, Images, Plus, Trash2 } from 'lucide-react'
import type { Day, ItineraryDoc } from '../../shared/types'
import { DESTINATIONS, newDay } from '../../shared/destinations'
import { addDays, fmtDate, uid } from '../../shared/format'
import { daySceneFor } from '../art/match'
import { Area, Btn, Cover, In, LineList } from './kit'
import { api, mediaUrl, qs } from '../lib/api'
import { oops, toast } from '../lib/app'
import { PicPicker, type PickedPhoto } from './Photos'
import { Item, Menu } from '../Shell'

function DayCard({ d, i, doc, open, onOpen, set, credit, onCopy, onDel }: { credit: (p: PickedPhoto) => void; d: Day; i: number; doc: ItineraryDoc; open: boolean; onOpen: () => void; set: (p: Partial<Day>) => void; onCopy: () => void; onDel: () => void }) {
  const s = useSortable({ id: d.id }), [pic, setPic] = useState<string | null>(null), main = dayPics(doc)[i]?.main || null, meals = [d.meals.b && 'Breakfast', d.meals.l && 'Lunch', d.meals.d && 'Dinner'].filter(Boolean).join(', ')
  return (
    <li ref={s.setNodeRef} style={{ transform: CSS.Translate.toString(s.transform), transition: s.transition }} className={`card overflow-hidden ${s.isDragging ? 'relative z-10 shadow-pop' : ''}`}>
      <div className="flex items-center gap-1 pr-2"><button type="button" className="p-2.5 text-ink3 cursor-grab touch-none" aria-label={`Move day ${i + 1}`} {...s.attributes} {...s.listeners}><GripVertical size={17} /></button>
        <button type="button" aria-expanded={open} onClick={onOpen} className="flex items-center gap-3 grow min-w-0 text-left py-2.5"><span className="leading-tight w-14 shrink-0"><b className="font-head font-[700] text-jamun">Day {i + 1}</b>{doc.start_date && <span className="block text-[12.5px] text-ink3 whitespace-nowrap">{fmtDate(addDays(doc.start_date, i), { year: false })}</span>}</span><span className="min-w-0 grow"><span className="font-medium block truncate">{d.title || <span className="text-ink3">Untitled day</span>}</span><span className="text-[13.5px] text-ink3 block truncate">{[d.city, meals].filter(Boolean).join(', ')}</span></span><ChevronDown size={18} className={`text-ink3 transition-transform shrink-0 ${open ? 'rotate-180' : ''}`} /></button></div>
      {open && <div className="border-t border-line p-4 grid gap-3.5">
        <div className="grid sm:grid-cols-[1fr_170px] gap-3"><In label="Title" value={d.title} onChange={(e) => set({ title: e.target.value })} /><In label="City" value={d.city} onChange={(e) => set({ city: e.target.value, ...(d.stay === d.city ? { stay: e.target.value } : {}) })} /></div>
        <Area label="What happens" rows={3} value={d.text} onChange={(e) => set({ text: e.target.value })} />
        <div className="grid sm:grid-cols-[1fr_190px] gap-4"><div><span className="lab">Activities</span><LineList items={d.activities} onChange={(activities) => set({ activities })} add="Add activity" label="Activity" /></div>
          <div><span className="lab">Picture</span><button type="button" onClick={() => setPic('')} className="block w-full rounded-xl overflow-hidden border border-line relative group"><Cover k={daySceneFor(d, doc.scene)} media={main} className="w-full h-28 block" /><span className="absolute inset-x-0 bottom-0 bg-white/90 text-[13px] py-1 inline-flex items-center justify-center gap-1.5 font-medium"><ImagePlus size={14} />Change picture</span></button>{d.media_id && <button type="button" className="link text-[13px] mt-1" onClick={() => set({ media_id: null })}>Choose for me</button>}</div></div>
        {d.activities.some((a) => a.trim()) && <div><span className="lab">Pictures for each activity</span><ul className="flex gap-2.5 scroll-x pb-1">{[...new Set(d.activities.filter((a) => a.trim()))].map((a) => { const p = pickFor(d, a, doc).ref; return <li key={a} className="shrink-0 w-32"><button type="button" aria-label={`Change the picture for ${a}`} onClick={() => setPic(a)} className="block w-full text-left"><span className="block h-20 rounded-lg overflow-hidden border border-line bg-sand">{p ? <img src={mediaUrl(p, true)} alt="" loading="lazy" className="w-full h-full object-cover hover:opacity-85" /> : <span className="grid place-items-center h-full text-ink3"><ImagePlus size={20} /></span>}</span><span className="block text-[13px] leading-tight mt-1 line-clamp-2">{a}</span></button></li> })}</ul></div>}
        <div className="flex flex-wrap items-end gap-x-5 gap-y-3"><fieldset><legend className="lab">Meals</legend><div className="flex gap-1.5">{([['b', 'Breakfast'], ['l', 'Lunch'], ['d', 'Dinner']] as const).map(([k, n]) => <button key={k} type="button" aria-pressed={d.meals[k]} onClick={() => set({ meals: { ...d.meals, [k]: !d.meals[k] } })} className={`h-8 px-3 rounded-lg border text-[14px] font-medium ${d.meals[k] ? 'bg-jamun-t border-jamun text-jamun' : 'border-line2 text-ink2'}`}>{n}</button>)}</div></fieldset><In wrap="w-44" label="Overnight in" value={d.stay} onChange={(e) => set({ stay: e.target.value })} /><In wrap="grow min-w-44" label="Transfer" placeholder="Private car, 5 hours" value={d.transfer} onChange={(e) => set({ transfer: e.target.value })} /></div>
        <div className="flex gap-1 -mb-1"><Btn kind="g" sm icon={<Copy size={15} />} onClick={onCopy}>Duplicate</Btn><Btn kind="g" sm icon={<Trash2 size={15} />} onClick={onDel}>Remove day</Btn></div></div>}
      {pic !== null && <PicPicker title={pic || `Main picture for day ${i + 1}`} start={`${pic || d.title} ${pic.includes(d.city) ? '' : d.city}`.trim()} onClose={() => setPic(null)} onPhoto={(p) => { credit(p); set(pic ? { pics: { ...d.pics, [pic]: p.ref } } : { media_id: p.ref }) }} onNone={pic ? () => set({ pics: { ...d.pics, [pic]: '' } }) : undefined} />}
    </li>
  )
}
/** Looks up a photo for every activity that has none, for places outside the built-in library. */
function FillPhotos({ doc, set }: { doc: ItineraryDoc; set: (p: Partial<ItineraryDoc> | ((d: ItineraryDoc) => Partial<ItineraryDoc>)) => void }) {
  const [at, setAt] = useState(''), gaps = doc.pictures === 'art' ? [] : doc.days.flatMap((d) => d.activities.filter((a) => a.trim() && !pickFor(d, a, doc).ref && d.pics?.[a] === undefined && !/check.?(in|out)|transfer|pick.?up|leisure|free time|rest\b/i.test(a)).map((a) => ({ day: d.id, a, q: [a, a.includes(d.city) ? '' : d.city].filter(Boolean).join(' ') }))), cover = coverRef(doc)
  if (!gaps.length) return null
  const run = async () => {
    let n = 0
    try { for (const g of gaps) { setAt(g.a); const f = (await api.get<{ photos: { title: string }[] }>(`/library/find${qs({ q: g.q })}`)).photos[0]; if (!f) continue; const m = await api.post<{ id: string; credit: string }>('/library/import', { title: f.title }); n++; set((d) => ({ days: d.days.map((x) => (x.id === g.day ? { ...x, pics: { ...x.pics, [g.a]: m.id } } : x)), credits: { ...d.credits, [m.id]: m.credit }, ...(cover || d.cover_media_id || n > 1 ? {} : { cover_media_id: m.id }) })) } toast(n ? `${n} of ${gaps.length} photos added. Please check that each one is right.` : 'No photos found. Upload your own or change the activity name.', n ? 'ok' : 'info') } catch (e) { oops(e) } finally { setAt('') }
  }
  return <div className="bg-gold-t rounded-xl px-4 py-3 mb-3 flex flex-wrap items-center gap-3"><Images size={19} className="text-gold2" /><span className="grow">{at ? `Looking for ${at}` : `${gaps.length === 1 ? 'One activity has' : `${gaps.length} activities have`} no photo yet.`}</span><Btn sm busy={!!at} onClick={run}>Find photos</Btn></div>
}
export function DayEditor({ doc, set }: { doc: ItineraryDoc; set: (p: Partial<ItineraryDoc> | ((d: ItineraryDoc) => Partial<ItineraryDoc>)) => void }) {
  const [open, setOpen] = useState(doc.days[0]?.id || ''), sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  const put = (days: Day[]) => set({ days, nights: Math.max(0, days.length - 1) }), end = (e: DragEndEvent) => { if (e.over && e.active.id !== e.over.id) put(arrayMove(doc.days, doc.days.findIndex((d) => d.id === e.active.id), doc.days.findIndex((d) => d.id === e.over!.id))) }
  const insert = (d: Day) => { put([...doc.days.slice(0, -1), d, ...doc.days.slice(-1)]); setOpen(d.id) }, dest = DESTINATIONS.find((x) => x.name === doc.destination) || DESTINATIONS.find((x) => doc.destination && doc.destination.toLowerCase().includes(x.name.toLowerCase()))
  return (
    <div><FillPhotos doc={doc} set={set} /><DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end}><SortableContext items={doc.days.map((d) => d.id)} strategy={verticalListSortingStrategy}><ul className="grid gap-2.5">{doc.days.map((d, i) => <DayCard key={d.id} d={d} i={i} doc={doc} open={open === d.id} credit={(p) => { if (p.credit) set((v) => ({ credits: { ...v.credits, [p.ref]: p.credit! } })) }} onOpen={() => setOpen(open === d.id ? '' : d.id)} set={(p) => set((v) => ({ days: v.days.map((x) => (x.id === d.id ? { ...x, ...p } : x)) }))} onCopy={() => { const n = { ...structuredClone(d), id: uid() }; put([...doc.days.slice(0, i + 1), n, ...doc.days.slice(i + 1)]); setOpen(n.id) }} onDel={() => put(doc.days.filter((x) => x.id !== d.id))} />)}</ul></SortableContext></DndContext>
      <div className="flex flex-wrap gap-2 mt-3"><Btn icon={<Plus size={17} />} onClick={() => insert(newDay({ city: doc.days.at(-2)?.city || '', stay: doc.days.at(-2)?.stay || '', meals: { b: true, l: false, d: false } }))}>Add a day</Btn>
        {dest && <Menu label={`Add a ready ${dest.name} day`} w="w-80" button={() => <span className="btn btn-s">Add a ready day<ChevronDown size={16} /></span>}>{(close) => <>{dest.days.map(([title, city, text, activities, m = ''], i) => <Item key={i} onClick={() => { insert(newDay({ title, city, stay: city, text, activities: [...activities], meals: { b: m.includes('b'), l: m.includes('l'), d: m.includes('d') } })); close() }}><span className="leading-snug"><span className="block">{title}</span><span className="text-[13px] text-ink3">{city}</span></span></Item>)}</>}</Menu>}</div></div>
  )
}
