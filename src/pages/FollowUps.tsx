import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Check, Clock, ListChecks, Send, MessageCircle, Phone, Trash2, Users, Mail, FileText } from 'lucide-react'
import type { Task } from '../../shared/types'
import { api } from '../lib/api'
import { ago, clock, oops, soon, toast, useApp } from '../lib/app'
import { MessageBox } from '../ui/Message'
import { Menu, Item } from '../Shell'
import { Btn, Empty, ErrorCard, Page, Pick, In, Seg, Skel, Tag } from '../ui/kit'

export const TASK_TYPES: Record<string, [string, typeof Phone]> = { call: ['Call', Phone], whatsapp: ['WhatsApp', MessageCircle], email: ['Email', Mail], meeting: ['Meeting', Users], document: ['Documents', FileText] }
/** Local date and time for a <input type="datetime-local">. */
export const localInput = (d: Date) => new Date(+d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16)
export function useTasks() {
  const qc = useQueryClient(), refresh = () => { for (const k of ['tasks', 'lead', 'leads', 'pulse']) qc.invalidateQueries({ queryKey: [k] }) }
  return {
    done: async (t: Task, v = true) => { try { await api.patch(`/tasks/${t.id}`, { done: v }); refresh(); if (v) toast('Marked as done', 'ok', { label: 'Undo', run: () => { api.patch(`/tasks/${t.id}`, { done: false }).then(refresh, oops) } }) } catch (e) { oops(e) } },
    move: async (t: Task, d: Date) => { try { await api.patch(`/tasks/${t.id}`, { due_at: d.toISOString() }); refresh(); toast(`Moved to ${clock(d.toISOString())}`) } catch (e) { oops(e) } },
    remove: async (t: Task) => { try { await api.del(`/tasks/${t.id}`); refresh() } catch (e) { oops(e) } }, refresh,
  }
}
export function TaskRow({ t, showLead = true }: { t: Task; showLead?: boolean }) {
  const { brand, userName, me } = useApp(), a = useTasks(), late = !t.done_at && new Date(t.due_at) < new Date(), [open, setOpen] = useState(false), [name, I] = TASK_TYPES[t.type] || TASK_TYPES.call
  return (
    <div className="flex items-center gap-2.5 py-2.5">
      <button type="button" aria-label={t.done_at ? `Reopen: ${t.title}` : `Mark as done: ${t.title}`} onClick={() => a.done(t, !t.done_at)} className={`w-6 h-6 rounded-full border-2 grid place-items-center shrink-0 transition-colors ${t.done_at ? 'bg-leaf border-leaf text-white' : 'border-line2 text-transparent hover:border-leaf hover:text-leaf'}`}><Check size={14} strokeWidth={3} /></button>
      <div className="min-w-0 grow leading-snug"><span className={`flex items-center gap-1.5 ${t.done_at ? 'line-through text-ink3' : 'font-medium'}`}><I size={15} className="text-ink3 shrink-0" aria-label={name} /><span className="sm:truncate">{t.title}</span></span><span className="text-[14px] text-ink3 flex items-center gap-1.5 min-w-0">{showLead && (t.lead_id || t.booking_id) && <><Tag sm b={brand(t.brand_id)} /><Link to={t.booking_id ? `/bookings/${t.booking_id}` : `/leads/${t.lead_id}`} className="hover:text-jamun truncate">{t.lead_name}</Link></>}{t.owner_id !== me.id && <span className="truncate">{userName(t.owner_id)}</span>}</span></div>
      <span className={`text-[14px] whitespace-nowrap ${late ? 'text-chili font-medium' : 'text-ink2'}`} title={clock(t.due_at)}>{ago(t.done_at || t.due_at)}</span>
      {!t.done_at && <div className="flex">
        {(t.lead_id || t.booking_id) && t.type !== 'meeting' && t.type !== 'document' && <button type="button" className="btn btn-s btn-sm btn-i" aria-label={`${t.type === 'call' ? 'Call' : 'Message'} ${t.lead_name || 'the guest'}`} title={t.type === 'call' ? 'Call' : 'Send'} onClick={() => setOpen(true)}>{t.type === 'call' ? <Phone size={16} /> : <Send size={16} />}</button>}
        <Menu right label="Reschedule or remove" w="w-48" button={() => <span className="btn btn-g btn-sm btn-i"><Clock size={16} /></span>}>{(close) => <>{([['In 2 hours', soon(2)], ['Tomorrow, 11 am', soon(11, 1)], ['In 3 days', soon(11, 3)], ['Next week', soon(11, 7)]] as [string, Date][]).map(([n, d]) => <Item key={n} onClick={() => { a.move(t, d); close() }}>{n}</Item>)}<Item onClick={() => { a.remove(t); close() }}><Trash2 size={15} className="text-chili" />Remove</Item></>}</Menu>
      </div>}
      {open && <MessageBox items={[{ task: t }]} onClose={() => setOpen(false)} />}
    </div>
  )
}
export function AddTask({ leadId, onDone }: { leadId: string | null; onDone?: () => void }) {
  const [f, set] = useState({ title: '', type: 'call', due: localInput(soon(11, 1)) }), [busy, setBusy] = useState(false), a = useTasks()
  const save = async () => { setBusy(true); try { await api.post('/tasks', { lead_id: leadId, title: f.title.trim() || TASK_TYPES[f.type][0], type: f.type, due_at: new Date(f.due).toISOString() }); set({ ...f, title: '' }); a.refresh(); toast('Follow-up added'); onDone?.() } catch (e) { oops(e) } finally { setBusy(false) } }
  return <form className="grid sm:grid-cols-[130px_1fr_210px_auto] gap-2 items-end" onSubmit={(e) => { e.preventDefault(); save() }}><Pick label="Type" value={f.type} onChange={(e) => set({ ...f, type: e.target.value })}>{Object.entries(TASK_TYPES).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</Pick><In label="What to do" placeholder="Call back about dates" value={f.title} onChange={(e) => set({ ...f, title: e.target.value })} /><In label="When" type="datetime-local" required value={f.due} onChange={(e) => set({ ...f, due: e.target.value })} /><Btn kind="p" type="submit" busy={busy}>Add</Btn></form>
}
export default function FollowUps() {
  const { can, brandId } = useApp(), [who, setWho] = useState<'mine' | 'all'>('mine'), [show, setShow] = useState<'open' | 'done'>('open'), [run, setRun] = useState<Task[] | null>(null), [more, setMore] = useState(false)
  const q = useQuery({ queryKey: ['tasks', who, show], queryFn: () => api.get<{ tasks: Task[] }>(`/tasks?owner=${who}${show === 'done' ? '&done=1' : ''}`) })
  const list = (q.data?.tasks || []).filter((t) => !brandId || t.brand_id === brandId || !t.brand_id), now = new Date(), eod = new Date(); eod.setHours(23, 59, 59); const wk = new Date(+eod + 6 * 864e5)
  const groups: [string, Task[]][] = show === 'done' ? [['Done in the last 14 days', list]] : [['Overdue', list.filter((t) => new Date(t.due_at) < now)], ['Today', list.filter((t) => new Date(t.due_at) >= now && new Date(t.due_at) <= eod)], ['Next 7 days', list.filter((t) => new Date(t.due_at) > eod && new Date(t.due_at) <= wk)], ['Later', list.filter((t) => new Date(t.due_at) > wk)]]
  const due = show === 'open' ? list.filter((t) => new Date(t.due_at) <= eod && (t.lead_id || t.booking_id) && t.type !== 'meeting' && t.type !== 'document') : []
  return (
    <Page title="Follow-ups" sub="Calls and messages due, with the words ready." actions={<>{can('leads.edit') && due.length > 1 && <Btn kind="p" icon={<ListChecks size={17} />} onClick={() => setRun(due)}>Go through {due.length} due</Btn>}{can('leads.view_all') && <Seg label="Whose follow-ups" value={who} onChange={setWho} items={[['mine', 'Mine'], ['all', 'Everyone']]} />}<Seg label="Status" value={show} onChange={setShow} items={[['open', 'To do'], ['done', 'Done']]} /></>}>
      {run && <MessageBox items={run.map((task) => ({ task }))} onClose={() => setRun(null)} />}
      {can('leads.edit') && <div className="card p-4 mb-5 max-md:hidden"><AddTask leadId={null} /></div>}
      {q.isError ? <ErrorCard e={q.error} retry={() => q.refetch()} /> : q.isPending ? <Skel /> : !list.length ? <Empty art="beach" title={show === 'done' ? 'Nothing finished yet' : 'You are all caught up'} text="Follow-ups are added when an enquiry comes in, a quote is sent or a trip is booked. You can also add one from any lead." />
        : <div className="grid grid-cols-[minmax(0,1fr)] gap-5">{groups.filter(([, l]) => l.length).map(([n, l]) => <section key={n} className="card px-5 py-3"><h2 className={`text-[17px] pt-1 ${n === 'Overdue' ? 'text-chili' : ''}`}>{n} <span className="text-ink3 font-normal">{l.length}</span></h2><div className="divide-y divide-line">{(n === 'Later' && !more ? l.slice(0, 6) : l).map((t) => <TaskRow key={t.id} t={t} />)}</div>{n === 'Later' && l.length > 6 && !more && <button type="button" className="link py-2" onClick={() => setMore(true)}>Show {l.length - 6} more</button>}</section>)}</div>}
    </Page>
  )
}
