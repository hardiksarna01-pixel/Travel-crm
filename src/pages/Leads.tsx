import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { CalendarDays, Columns3, Download, FileUp, List, Map, MessageCircle, Phone, Search, Trash2, X } from 'lucide-react'
import { LOST_REASONS, SOURCES, LEAD_STATES, STAGE_LABEL, STAGES, type Lead, type Stage, type StateSum } from '../../shared/types'
import { fmtDate, moneyShort, num, pax, phoneDigits } from '../../shared/format'
import { KIND_KEYS, KINDS } from '../../shared/kinds'
import { api, qs } from '../lib/api'
import { ago, oops, toast, useApp, useDebounced, useUnassigned } from '../lib/app'
import { Avatar, Btn, confirmBox, Empty, ErrorCard, StateChip, Modal, Page, Seg, Skel, STAGE_DOT, Tag } from '../ui/kit'
import { MessageBox } from '../ui/Message'
import { ExportLeads } from '../ui/ExportLeads'

type Board = { counts: Partial<Record<Stage, { n: number; value: number }>>; leads: Lead[] }

export function LostBox({ n, onPick, onClose }: { n: number; onPick: (r: string) => void; onClose: () => void }) {
  return <Modal open size="sm" title={n > 1 ? `Why were these ${n} leads lost?` : 'Why was this lead lost?'} onClose={onClose}><div className="grid gap-2">{LOST_REASONS.map((r) => <Btn key={r} className="!justify-start" onClick={() => onPick(r)}>{r}</Btn>)}</div></Modal>
}
function Card({ l, drag }: { l: Lead; drag?: boolean }) {
  const { brand, userName, settings } = useApp(), late = l.next_task_at && new Date(l.next_task_at) < new Date(), slow = l.status === 'new' && Date.now() - +new Date(l.created_at) > settings.first_response_mins * 6e4
  return (
    <div className={`card p-3 grid gap-1.5 ${drag ? 'shadow-pop rotate-1' : 'hover:border-line2'}`}>
      <div className="flex items-center gap-2"><Tag sm b={brand(l.brand_id)} /><span className="font-medium truncate grow">{l.name}</span>{l.state && !(l.state === l.status) && <StateChip s={l.state} />}</div>
      <div className="text-[14px] text-ink2 leading-snug"><span className="text-ink">{l.destination || 'No destination yet'}</span>{l.travel_date && <>, {fmtDate(l.travel_date, { year: false })}</>}<br />{pax(l.adults, l.children)}</div>
      <div className="flex items-center gap-2 text-[13.5px] text-ink3 pt-0.5">{l.value ? <span className="num font-semibold text-ink">{moneyShort(l.value)}</span> : null}{!!l.itinerary_count && <Map size={14} aria-label="Has an itinerary" />}<span className={`truncate ${late || slow ? 'text-chili font-medium' : ''}`}>{l.next_task_at ? `${late ? 'Overdue' : 'Next'} ${ago(l.next_task_at)}` : ago(l.last_activity_at)}</span><span className="ml-auto" title={userName(l.owner_id)}><Avatar name={userName(l.owner_id)} size={24} /></span></div>
    </div>
  )
}
function Draggable({ l }: { l: Lead }) {
  const { can } = useApp(), d = useDraggable({ id: l.id, disabled: !can('leads.edit') }), nav = useNavigate()
  return <div ref={d.setNodeRef} {...d.attributes} {...d.listeners} role="link" tabIndex={0} aria-label={`${l.name}, ${l.destination}. Enter to open, space to move.`} onClick={() => nav(`/leads/${l.id}`)} onKeyDown={(e) => { if (e.key === 'Enter' && !d.isDragging) nav(`/leads/${l.id}`); else d.listeners?.onKeyDown?.(e) }} className={`cursor-pointer touch-manipulation ${d.isDragging ? 'opacity-35' : ''}`}><Card l={l} /></div>
}
function Column({ s, c, leads, state }: { state: string; s: Stage; c?: { n: number; value: number }; leads: Lead[] }) {
  const d = useDroppable({ id: s })
  return (
    <section ref={d.setNodeRef} aria-label={STAGE_LABEL[s]} className={`w-[272px] shrink-0 snap-start rounded-2xl flex flex-col max-h-[calc(100dvh-230px)] min-h-72 border transition-colors ${d.isOver ? 'bg-gold-t border-gold' : 'bg-[#f7ece0] border-transparent'}`}>
      <header className="flex items-center gap-2 px-3 pt-3 pb-2"><span className="w-2.5 h-2.5 rounded-full" style={{ background: STAGE_DOT[s] }} /><h3>{STAGE_LABEL[s]}</h3><span className="num text-ink3">{c?.n || 0}</span>{!!c?.value && <span className="ml-auto num text-[14px] text-ink2">{moneyShort(c.value)}</span>}</header>
      <div className="px-2 pb-2 grid gap-2 overflow-y-auto content-start grow">{leads.map((l) => <Draggable key={l.id} l={l} />)}{!leads.length && <p className="text-[14px] text-ink3 text-center py-8">No leads here</p>}{(c?.n || 0) > leads.length && <Link to={`/leads?view=table&status=${s}${state ? `&state=${state}` : ''}`} className="link text-center text-[14px] py-1.5">See all {c!.n}</Link>}</div>
    </section>
  )
}

export default function Leads() {
  const { can, brandId, brand, users, me, userName } = useApp(), [sp, setSp] = useSearchParams(), qc = useQueryClient(), nav = useNavigate()
  const status = sp.get('status') || '', view = (sp.get('view') || (status || sp.get('state') ? 'table' : localStorage.getItem('crm.leads') || (window.innerWidth < 760 ? 'table' : 'board'))) as 'board' | 'table'
  const [text, setText] = useState(sp.get('q') || ''), q = useDebounced(text.trim()), page = +(sp.get('page') || 1)
  const put = (p: Record<string, string>) => setSp((o) => { const n = new URLSearchParams(o); if (!('page' in p)) n.delete('page'); for (const [k, v] of Object.entries(p)) if (v) n.set(k, v); else n.delete(k); return n }, { replace: true })
  const f = { brand: brandId, owner: sp.get('owner') || '', source: sp.get('source') || '', service: sp.get('service') || '', state: sp.get('state') || '', q, from: sp.get('from') || '', to: sp.get('to') || '' }
  const board = useQuery({ queryKey: ['leads', 'board', f], enabled: view === 'board', queryFn: () => api.get<Board>(`/leads${qs({ ...f, view: 'board' })}`), placeholderData: (p) => p })
  const tf = { ...f, status, sort: sp.get('sort') || 'created', page }, table = useQuery({ queryKey: ['leads', 'table', tf], enabled: view === 'table', queryFn: () => api.get<{ total: number; size: number; leads: Lead[] }>(`/leads${qs(tf)}`), placeholderData: (p) => p })
  const counts = useQuery({ queryKey: ['leads', 'states', { ...f, state: '' }], queryFn: () => api.get<{ states: StateSum[] }>(`/leads/states${qs({ ...f, state: '' })}`), placeholderData: (p) => p }).data?.states
  const [sel, setSel] = useState<Set<string>>(new Set()), [drag, setDrag] = useState<Lead | null>(null), [write, setWrite] = useState<string[] | null>(null), [lost, setLost] = useState<string[] | null>(null), [out, setOut] = useState<'list' | 'picked' | null>(null)
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }), useSensor(KeyboardSensor, { keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space'] } }))
  const byStage = useMemo(() => { const m: Record<string, Lead[]> = {}; for (const l of board.data?.leads || []) (m[l.status] ||= []).push(l); return m }, [board.data])
  const bulk = async (ids: string[], body: object, msg: string) => { try { await api.post('/leads/bulk', { ids, ...body }); toast(msg); setSel(new Set()) } catch (e) { oops(e) } finally { for (const k of ['leads', 'dashboard', 'pulse']) qc.invalidateQueries({ queryKey: [k] }) } }
  const move = (ids: string[], s: Stage, lost_reason = '') => {
    if (s === 'lost' && !lost_reason) return setLost(ids)
    if (view === 'board') qc.setQueryData<Board>(['leads', 'board', f], (o) => { if (!o) return o; const l = o.leads.find((x) => x.id === ids[0]); if (!l) return o; const c = { ...o.counts }, sh = (k: Stage, n: number) => { const x = c[k] || { n: 0, value: 0 }; c[k] = { n: x.n + n, value: x.value + n * l.value } }; sh(l.status, -1); sh(s, 1); return { counts: c, leads: [{ ...l, status: s }, ...o.leads.filter((x) => x.id !== l.id)] } })
    bulk(ids, { patch: { status: s, ...(lost_reason ? { lost_reason } : {}) } }, ids.length > 1 ? `${ids.length} leads moved to ${STAGE_LABEL[s]}` : `Moved to ${STAGE_LABEL[s]}`)
  }
  const end = (e: DragEndEvent) => { setDrag(null); const l = board.data?.leads.find((x) => x.id === e.active.id); if (l && e.over && e.over.id !== l.status) move([l.id], e.over.id as Stage) }
  // The menu keeps this fresh. Only people who may see everyone's leads get a count.
  const free = useUnassigned(), OPEN = 'new,contacted,quoted,negotiation'
  const rows = table.data?.leads || [], filtered = f.owner || f.source || f.service || f.state || f.from || f.to || status || q, team = users.filter((u) => u.active)
  const sel1 = 'field field-sm !w-auto'
  const empty = <Empty art="taj" title={filtered ? 'No leads match these filters' : 'No leads yet'} text={filtered ? 'Try removing a filter or searching for something else.' : 'Add a lead by hand, import a file, or connect your website forms from Admin, Websites.'} action={filtered ? <Btn onClick={() => { setText(''); setSp({}) }}>Clear filters</Btn> : undefined} />
  return (
    <Page title="Leads" actions={<>
      {can('leads.import') && <Btn icon={<FileUp size={17} />} onClick={() => nav('/leads/import')}>Import</Btn>}{can('leads.export') && <Btn icon={<Download size={17} />} onClick={() => setOut('list')}>Export</Btn>}
      <Seg label="View" value={view} onChange={(v) => { localStorage.setItem('crm.leads', v); put({ view: v, status: '' }) }} items={[['board', <><Columns3 size={16} />Board</>], ['table', <><List size={16} />Table</>]]} /></>}>
      <div role="group" aria-label="Lead status" className="flex gap-1.5 scroll-x pb-1 mb-3 -mx-4 px-4 md:mx-0 md:px-0">{([['', 'All', 'Every lead'], ...LEAD_STATES] as const).map(([k, name, hint]) => { const on = k ? f.state.split(',').includes(k) : !f.state, n = k ? counts?.find((x) => x.k === k)?.n || 0 : counts?.reduce((s, x) => s + x.n, 0); return <button key={k} type="button" title={hint} aria-pressed={on} onClick={() => { setSel(new Set()); put({ state: k, view }) }} className={`h-9 px-3.5 rounded-full border text-[14.5px] font-medium whitespace-nowrap inline-flex items-center gap-2 shrink-0 ${on ? 'bg-jamun border-jamun text-white' : 'bg-card border-line2 text-ink2 hover:border-jamun'}`}>{name}<span className={`num font-normal ${on ? '' : 'text-ink3'}`}>{n ?? ''}</span></button> })}</div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative w-full sm:w-64"><Search size={16} className="absolute left-2.5 top-2 text-ink3" /><input aria-label="Search leads" className="field field-sm pl-8" placeholder="Name, phone or destination" value={text} onChange={(e) => setText(e.target.value)} /></div>
        {view === 'table' && <select aria-label="Stage" className={sel1} value={status} onChange={(e) => put({ status: e.target.value, view: 'table' })}><option value="">Any stage</option><option value={OPEN}>All open stages</option>{STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</select>}
        {can('leads.view_all') && <select aria-label="Owner" className={sel1} value={f.owner} onChange={(e) => put({ owner: e.target.value })}><option value="">Anyone</option><option value="me">My leads</option><option value="none">Unassigned</option>{team.filter((u) => u.id !== me.id).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>}
        <select aria-label="Needs" className={sel1} value={f.service} onChange={(e) => put({ service: e.target.value })}><option value="">Any need</option>{KIND_KEYS.map((k) => <option key={k} value={k}>{KINDS[k].one}</option>)}</select>
        <select aria-label="Source" className={sel1} value={f.source} onChange={(e) => put({ source: e.target.value })}><option value="">Any source</option>{SOURCES.map((s) => <option key={s}>{s}</option>)}</select>
        <span className="flex items-center gap-1.5"><input type="date" aria-label="From date" className={sel1} value={f.from} onChange={(e) => put({ from: e.target.value })} /><span className="text-ink3">to</span><input type="date" aria-label="To date" className={sel1} value={f.to} onChange={(e) => put({ to: e.target.value })} /></span>
        {filtered && <Btn kind="g" sm icon={<X size={15} />} onClick={() => { setText(''); setSp({ view }) }}>Clear</Btn>}
      </div>
      {free > 0 && f.owner !== 'none' && <div role="status" className="flex flex-wrap items-center justify-between gap-3 bg-gold-t rounded-xl px-4 py-3 mb-4"><p className="text-ink2"><b className="font-medium text-ink">{free === 1 ? '1 open lead has nobody working on it.' : `${num(free)} open leads have nobody working on them.`}</b> {can('leads.assign') ? 'Give each one an owner so follow-ups can start.' : 'Ask a manager to give each one an owner.'}</p><Btn sm onClick={() => { setText(''); setSp({ view: 'table', owner: 'none', status: OPEN }) }}>Show unassigned</Btn></div>}
      {view === 'board' ? (board.isError ? <ErrorCard e={board.error} retry={() => board.refetch()} /> : !board.data ? <Skel n={3} h={150} /> : !board.data.leads.length ? empty :
        <DndContext sensors={sensors} onDragStart={(e) => setDrag(board.data!.leads.find((l) => l.id === e.active.id) || null)} onDragEnd={end} onDragCancel={() => setDrag(null)}>
          <div className="flex gap-3 scroll-x pb-3 -mx-4 px-4 md:-mx-7 md:px-7 snap-x md:snap-none scroll-px-4">{STAGES.map((s) => <Column key={s} state={f.state} s={s} c={board.data!.counts[s]} leads={byStage[s] || []} />)}</div>
          <DragOverlay dropAnimation={null}>{drag && <Card l={drag} drag />}</DragOverlay>
        </DndContext>)
      : table.isError ? <ErrorCard e={table.error} retry={() => table.refetch()} /> : !table.data ? <Skel n={6} h={52} /> : !rows.length ? empty : <>
        {sel.size > 0 && <div className="sticky top-16 z-20 card shadow-pop flex flex-wrap items-center gap-2 px-3 py-2 mb-3"><b className="font-medium mr-1">{sel.size} selected</b>
          <select aria-label="Move to stage" className={sel1} value="" onChange={(e) => move([...sel], e.target.value as Stage)}><option value="" disabled>Move to stage</option>{STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</select>
          <select aria-label="Mark as" className={sel1} value="" onChange={(e) => bulk([...sel], { patch: { priority: e.target.value } }, `Marked ${e.target.value}`)}><option value="" disabled>Mark as</option><option value="hot">Hot</option><option value="warm">Warm</option><option value="cold">Cold</option></select>
          {can('leads.assign') && <select aria-label="Assign to" className={sel1} value="" onChange={(e) => bulk([...sel], { patch: { owner_id: e.target.value === '-' ? null : e.target.value } }, 'Leads reassigned')}><option value="" disabled>Assign to</option><option value="-">Unassigned</option>{team.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>}
          <Btn sm icon={<MessageCircle size={15} />} onClick={() => setWrite([...sel])}>Message one by one</Btn>
          {can('leads.export') && <Btn sm icon={<Download size={15} />} onClick={() => setOut('picked')}>Export</Btn>}
          {can('leads.delete') && <Btn sm icon={<Trash2 size={15} />} onClick={async () => { if (await confirmBox(`Delete ${sel.size} leads?`, 'Their notes and follow-ups are deleted too. Itineraries and bookings are kept. This cannot be undone.')) bulk([...sel], { remove: true }, 'Leads deleted') }}>Delete</Btn>}<Btn sm kind="g" onClick={() => setSel(new Set())}>Cancel</Btn></div>}
        <div className="card overflow-hidden hidden md:block"><div className="scroll-x"><table className="w-full"><thead className="bg-sand border-b border-line"><tr>
          {can('leads.edit') && <th className="pl-4 w-8"><input type="checkbox" aria-label="Select all on this page" className="accent-jamun w-4 h-4 align-middle" checked={sel.size > 0 && rows.every((l) => sel.has(l.id))} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((l) => l.id)) : new Set())} /></th>}
          {([['Guest', 'name'], ['Trip', ''], ['Travel date', 'travel'], ['Status', ''], ['Value', 'value'], ['Source', ''], ['Next step', 'activity'], ['Owner', ''], ['Added', 'created']] as const).map(([h, s]) => <th key={h} className="th" aria-sort={s && tf.sort === s ? 'descending' : undefined}>{s ? <button type="button" className={tf.sort === s ? 'text-jamun' : 'hover:text-ink'} onClick={() => put({ sort: s })}>{h}{tf.sort === s && ' ↓'}</button> : h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{rows.map((l) => { const late = l.next_task_at && new Date(l.next_task_at) < new Date(); return <tr key={l.id} className={`cursor-pointer ${sel.has(l.id) ? 'bg-jamun-t' : 'hover:bg-sand'}`} onClick={(e) => { if (!(e.target as HTMLElement).closest('input,a,button')) nav(`/leads/${l.id}`) }}>
            {can('leads.edit') && <td className="pl-4"><input type="checkbox" aria-label={`Select ${l.name}`} className="accent-jamun w-4 h-4 align-middle" checked={sel.has(l.id)} onChange={() => setSel((o) => { const n = new Set(o); if (!n.delete(l.id)) n.add(l.id); return n })} /></td>}
            <td className="td"><span className="flex items-center gap-2.5"><Tag b={brand(l.brand_id)} /><span className="leading-snug"><Link to={`/leads/${l.id}`} className="font-medium hover:text-jamun whitespace-nowrap">{l.name}</Link><span className="block text-[14px] text-ink3 num whitespace-nowrap">{l.phone || l.email}</span></span></span></td>
            <td className="td leading-snug"><span className="whitespace-nowrap">{l.destination || '–'}</span><span className="block text-[14px] text-ink3 whitespace-nowrap">{l.service !== 'package' && `${KINDS[l.service].one}, `}{pax(l.adults, l.children)}</span></td><td className="td whitespace-nowrap">{fmtDate(l.travel_date) || '–'}</td><td className="td"><StateChip s={l.state} /><span className="block text-[13.5px] text-ink3 mt-0.5 whitespace-nowrap">{(l.state === 'part' || l.state === 'about') && l.due ? `${moneyShort(l.due)} due` : l.state !== l.status ? STAGE_LABEL[l.status] : ''}</span></td><td className="td num whitespace-nowrap">{l.value ? moneyShort(l.value) : '–'}</td><td className="td whitespace-nowrap text-ink2">{l.source}</td>
            <td className={`td whitespace-nowrap text-[14px] ${late ? 'text-chili font-medium' : 'text-ink2'}`}>{l.next_task_at ? ago(l.next_task_at) : '–'}</td><td className="td"><span className="flex items-center gap-2 whitespace-nowrap"><Avatar name={userName(l.owner_id)} size={24} />{userName(l.owner_id).split(' ')[0]}</span></td><td className="td whitespace-nowrap text-[14px] text-ink2">{ago(l.created_at)}</td></tr> })}</tbody></table></div></div>
        <div className="md:hidden grid gap-2.5">{rows.map((l) => <article key={l.id} className="card p-3.5"><Link to={`/leads/${l.id}`} className="block"><div className="flex items-center gap-2"><Tag b={brand(l.brand_id)} /><b className="font-medium grow truncate">{l.name}</b><StateChip s={l.state} /></div><p className="text-ink2 mt-1">{l.destination || 'No destination yet'}, {pax(l.adults, l.children)}</p></Link><div className="flex items-center gap-2 mt-2 text-[14px] text-ink3"><span>{(l.state === 'part' || l.state === 'about') && l.due ? `${moneyShort(l.due)} due` : STAGE_LABEL[l.status]}</span>{l.travel_date && <span className="inline-flex items-center gap-1"><CalendarDays size={14} />{fmtDate(l.travel_date, { year: false })}</span>}<span className="ml-auto flex">{l.phone && <><a aria-label={`Call ${l.name}`} className="btn btn-g btn-i" href={`tel:+${phoneDigits(l.phone)}`}><Phone size={18} /></a><a aria-label={`WhatsApp ${l.name}`} className="btn btn-g btn-i !text-[#157347]" href={`https://wa.me/${phoneDigits(l.phone)}`} target="_blank" rel="noreferrer"><MessageCircle size={18} /></a></>}</span></div></article>)}</div>
        <div className="flex items-center justify-between mt-4 text-ink2"><span>{num((page - 1) * table.data.size + 1)} to {num(Math.min(table.data.total, page * table.data.size))} of {num(table.data.total)}</span><span className="flex gap-2"><Btn sm disabled={page < 2} onClick={() => put({ page: String(page - 1) })}>Previous</Btn><Btn sm disabled={page * table.data.size >= table.data.total} onClick={() => put({ page: String(page + 1) })}>Next</Btn></span></div>
      </>}
      {write && <MessageBox items={write.map((lead) => ({ lead }))} onClose={() => { setWrite(null); setSel(new Set()) }} />}
      {lost && <LostBox n={lost.length} onClose={() => setLost(null)} onPick={(r) => { const ids = lost; setLost(null); move(ids, 'lost', r) }} />}{out && <ExportLeads filters={{ ...f, status }} ids={out === 'picked' ? [...sel] : undefined} onClose={() => setOut(null)} />}
    </Page>
  )
}
