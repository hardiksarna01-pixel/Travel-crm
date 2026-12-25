import { useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, Ban, CalendarPlus, CircleCheckBig, Eye, FileText, Inbox, Mail, MapPlus, MessageCircle, MoreHorizontal, NotebookPen, Pencil, Phone, PhoneMissed, ReceiptIndianRupee, Send, Shuffle, Star, ThumbsUp, Trash2, UserRound, Users, Wallet } from 'lucide-react'
import { STAGE_LABEL, STAGES, type Activity, type Itinerary, type Lead, type Stage, type Task } from '../../shared/types'
import { rateFor, rupees } from '../../shared/currency'
import { fmtDate, money, pax, phoneDigits, plural } from '../../shared/format'
import { KINDS } from '../../shared/kinds'
import { api } from '../lib/api'
import { ago, clock, oops, toast, useApp } from '../lib/app'
import { Item, Menu } from '../Shell'
import { Avatar, Btn, confirmBox, ErrorCard, StateChip, Seg, Skel, StageChip, Tag } from '../ui/kit'
import { EmailBox } from '../ui/EmailBox'
import { MessageBox } from '../ui/Message'
import { LeadForm } from '../ui/LeadForm'
import { HaveCard } from '../ui/WhatWeHave'
import { NewItinerary } from '../ui/NewItinerary'
import { BookForm } from '../ui/BookForm'
import { ItStatus, themeName, type ItinRow } from '../ui/Ticket'
import { LostBox } from './Leads'
import { AddTask, TaskRow } from './FollowUps'

interface Full { lead: Lead; activities: Activity[]; tasks: Task[]; itineraries: ItinRow[]; bookings: { id: string; ref: number; total: number; currency: string; status: string }[]; others: Lead[]; consent?: { given: boolean; text: string; at: string } | null }
const ACT: Record<string, [string, typeof Phone, string]> = {
  created: ['New enquiry', Inbox, 'bg-gold-t text-gold2'], reenquiry: ['Enquired again', Inbox, 'bg-gold-t text-gold2'], note: ['Note', NotebookPen, 'bg-sand text-ink2'], call: ['Call', Phone, 'bg-teal-t text-teal'], no_answer: ['No answer', PhoneMissed, 'bg-chili-t text-chili'],
  whatsapp: ['WhatsApp', MessageCircle, 'bg-leaf-t text-leaf'], email: ['Email', Mail, 'bg-sand text-ink2'], meeting: ['Meeting', Users, 'bg-teal-t text-teal'], stage: ['Stage changed', Shuffle, 'bg-sand text-ink2'], assigned: ['Assigned', UserRound, 'bg-sand text-ink2'], itinerary: ['Itinerary', FileText, 'bg-jamun-t text-jamun'], sent: ['Quote sent', Send, 'bg-jamun-t text-jamun'],
  viewed: ['Guest opened the quote', Eye, 'bg-teal-t text-teal'], accepted: ['Quote accepted', ThumbsUp, 'bg-leaf-t text-leaf'], change_request: ['Changes requested', Pencil, 'bg-gold-t text-gold2'], task_done: ['Follow-up done', CircleCheckBig, 'bg-leaf-t text-leaf'], booked: ['Booked', CircleCheckBig, 'bg-leaf-t text-leaf'], payment: ['Payment', Wallet, 'bg-leaf-t text-leaf'], invoice: ['Invoice', ReceiptIndianRupee, 'bg-jamun-t text-jamun'], feedback: ['Guest gave feedback', Star, 'bg-gold-t text-gold2'],
}
const LOG = [['note', 'Note'], ['call', 'Call'], ['no_answer', 'No answer'], ['whatsapp', 'WhatsApp'], ['email', 'Email'], ['meeting', 'Meeting']] as const
const Fact = ({ l, children }: { l: string; children: ReactNode }) => <div className="flex justify-between gap-4 py-1.5"><dt className="text-ink3 shrink-0">{l}</dt><dd className="text-right min-w-0 break-words">{children || <span className="text-ink3">Not given</span>}</dd></div>

export default function LeadPage() {
  const { id = '' } = useParams(), { can, brand, users, userName, settings } = useApp(), nav = useNavigate(), qc = useQueryClient()
  const q = useQuery({ queryKey: ['lead', id], queryFn: () => api.get<Full>(`/leads/${id}`) })
  const [edit, setEdit] = useState(false), [mk, setMk] = useState(false), [lost, setLost] = useState(false), [book, setBook] = useState<{ it?: Itinerary } | null>(null), [type, setType] = useState<(typeof LOG)[number][0]>('note'), [text, setText] = useState(''), [busy, setBusy] = useState(false), [adding, setAdding] = useState(false), [mail, setMail] = useState(false), [msg, setMsg] = useState(false)
  if (q.isError) return <ErrorCard e={q.error} retry={() => q.refetch()} />
  if (!q.data) return <div className="p-6"><Skel /></div>
  const { lead: l, activities, tasks, itineraries, bookings, others, consent } = q.data, b = brand(l.brand_id), ph = phoneDigits(l.phone), ed = can('leads.edit'), openTasks = tasks.filter((t) => !t.done_at)
  const refresh = () => { for (const k of ['lead', 'leads', 'dashboard', 'tasks', 'pulse']) qc.invalidateQueries({ queryKey: [k] }) }
  const patch = async (p: Partial<Lead>, msg: string) => { try { await api.patch(`/leads/${id}`, p); refresh(); toast(msg) } catch (e) { oops(e) } }
  const startBooking = async () => { const best = itineraries.find((i) => i.status === 'accepted') || itineraries.find((i) => i.total > 0); try { setBook({ it: best ? await api.get<Itinerary>(`/itineraries/${best.id}`) : undefined }) } catch (e) { oops(e) } }
  const stage = (s: Stage) => { if (s === l.status) return; if (s === 'lost') return setLost(true); if (s === 'won' && can('bookings.manage') && !bookings.length) return void startBooking(); patch({ status: s }, `Moved to ${STAGE_LABEL[s]}`) }
  const log = async (t: string = type, bodyText = text) => { setBusy(true); try { await api.post(`/leads/${id}/activities`, { type: t, body: bodyText }); setText(''); refresh(); toast(`${ACT[t][0]} logged`); if (t === 'call' || t === 'meeting') setAdding(true) } catch (e) { oops(e) } finally { setBusy(false) } }
  const cur = STAGES.indexOf(l.status)
  return (
    <div className="px-4 md:px-7 py-5 max-w-[1500px] mx-auto">
      <Link to="/leads" className="link text-[14px] inline-flex items-center gap-1 mb-3"><ArrowLeft size={15} />Leads</Link>
      <header className="flex flex-wrap items-start justify-between gap-4 mb-4">
        <div className="min-w-0"><div className="flex items-center gap-2.5 flex-wrap"><h1>{l.name}</h1><StateChip s={l.state} />{(l.state === 'about' || l.state === 'part') && !!l.due && <span className="num text-ink2">{money(l.due)} {l.state === 'part' ? 'balance due' : 'to pay'}</span>}</div><p className="text-ink2 mt-1 flex items-center gap-2 flex-wrap"><Tag b={b} full /><span className="text-ink3">Lead {l.ref}, added {ago(l.created_at)}</span></p></div>
        <div className="flex flex-wrap gap-2">
          {ph && <a className="btn btn-s" href={`tel:+${ph}`} onClick={() => setType('call')}><Phone size={17} />Call</a>}{ph && <button type="button" className="btn btn-w" onClick={() => setMsg(true)}><MessageCircle size={17} />WhatsApp</button>}
          {b && <Btn icon={<Mail size={17} />} onClick={() => setMail(true)}>Email</Btn>}{can('itineraries.create') && <Btn kind="p" icon={<MapPlus size={17} />} onClick={() => setMk(true)}>Create itinerary</Btn>}
          <Menu right label="More actions" w="w-56" button={() => <span className="btn btn-s btn-i"><MoreHorizontal size={18} /></span>}>{(close) => <>{ed && <Item onClick={() => { setEdit(true); close() }}><Pencil size={16} />Edit details</Item>}{can('bookings.manage') && <Item onClick={() => { startBooking(); close() }}><CircleCheckBig size={16} />Confirm booking</Item>}{ed && l.status !== 'lost' && <Item onClick={() => { setLost(true); close() }}><Ban size={16} />Mark as lost</Item>}{can('leads.delete') && <Item onClick={async () => { close(); if (await confirmBox(`Delete ${l.name}?`, 'Notes and follow-ups are deleted too. Itineraries and bookings are kept. This cannot be undone.')) try { await api.del(`/leads/${id}`); refresh(); nav('/leads') } catch (e) { oops(e) } }}><Trash2 size={16} className="text-chili" />Delete lead</Item>}</>}</Menu>
        </div>
      </header>
      <div className="scroll-x mb-5 -mx-4 px-4 md:mx-0 md:px-0"><ol className="flex min-w-max md:min-w-0 gap-0.5" aria-label="Stage">{STAGES.filter((s) => s !== 'lost' || l.status === 'lost').map((s, i) => { const on = s === l.status, past = l.status !== 'lost' && i < cur; return <li key={s} className="flex-1"><button type="button" disabled={!ed} aria-current={on ? 'step' : undefined} onClick={() => stage(s)} className={`w-full h-10 pl-6 pr-4 font-head font-[600] text-[14.5px] whitespace-nowrap transition-colors ${on ? (s === 'lost' ? 'bg-ink2 text-white' : s === 'won' ? 'bg-leaf text-white' : 'bg-jamun text-white') : past ? 'bg-jamun-t text-jamun hover:bg-[#f3d6e3]' : 'bg-[#f4e8dc] text-ink2 hover:text-ink'}`} style={{ clipPath: i === 0 ? 'polygon(0 0,calc(100% - 12px) 0,100% 50%,calc(100% - 12px) 100%,0 100%)' : 'polygon(0 0,calc(100% - 12px) 0,100% 50%,calc(100% - 12px) 100%,0 100%,12px 50%)' }}>{STAGE_LABEL[s]}</button></li> })}</ol></div>
      {l.status === 'lost' && l.lost_reason && <p className="mb-4 text-ink2">Lost because: <b className="font-medium text-ink">{l.lost_reason}</b></p>}
      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 min-w-0">
          <section className="card p-5"><div className="flex items-center justify-between mb-1"><h2 className="text-[17px]">Itineraries</h2>{can('itineraries.create') && itineraries.length > 0 && <span className="flex gap-4">{itineraries.length > 1 && <Link className="link text-[14px]" to={`/itineraries/combine?lead=${l.id}`}>Combine into one</Link>}<button type="button" className="link text-[14px]" onClick={() => setMk(true)}>Create another</button></span>}</div>
            {itineraries.length ? <ul className="divide-y divide-line">{itineraries.map((i) => <li key={i.id}><Link to={`/itineraries/${i.id}`} className="flex items-center gap-3 py-3 group"><span className="min-w-0 grow leading-snug"><b className="font-medium group-hover:text-jamun block truncate">{i.title || 'Untitled'}</b><span className="text-[14px] text-ink3">{i.tour === 'group' ? 'Group tour' : KINDS[i.kind || 'package'].one}, {themeName(i.theme)} design, edited {ago(i.updated_at)}{i.view_count > 0 && `, opened ${plural(i.view_count, 'time')}`}</span></span><ItStatus s={i.status} /><span className="num font-semibold whitespace-nowrap">{i.total ? money(i.total, i.currency) : ''}</span></Link></li>)}</ul>
              : <div className="flex flex-wrap items-center justify-between gap-3 bg-sand rounded-xl p-4 mt-2"><p className="text-ink2 text-pretty max-w-md">No itinerary yet. {l.service === 'package' ? `Start from a ready ${l.destination || 'destination'} plan and change what you need.` : `This guest asked for ${KINDS[l.service].name.toLowerCase()} only.`}</p>{can('itineraries.create') && <Btn kind="p" icon={<MapPlus size={17} />} onClick={() => setMk(true)}>Create itinerary</Btn>}</div>}
            {bookings.map((x) => <Link key={x.id} to={`/bookings/${x.id}`} className="mt-3 flex items-center gap-3 bg-leaf-t text-leaf rounded-xl px-4 py-3 font-medium"><CircleCheckBig size={18} />Booking {x.ref}, {x.status}<span className="ml-auto num">{money(x.total, x.currency)}</span></Link>)}
          </section>
          {can('itineraries.create') && l.destination && !bookings.length && l.status !== 'lost' && <HaveCard want={{ kind: l.service, destination: l.destination, nights: l.nights, date: l.travel_date, pax: l.adults + l.children, budget: l.budget ? rupees(l.budget, rateFor(l.currency, settings)) || null : null }} brandId={l.brand_id} leadId={l.id} />}
          <section className="card p-5"><h2 className="text-[17px] mb-3">Activity</h2>
            {ed && <form className="mb-5" onSubmit={(e) => { e.preventDefault(); log() }}><div className="scroll-x mb-2"><Seg label="What happened" value={type} onChange={setType} items={LOG.map(([k, n]) => [k, n])} /></div><textarea aria-label="Details" className="field" rows={2} placeholder={type === 'no_answer' ? 'Optional note, for example: try after 6 pm' : 'What did they say?'} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) log() }} /><div className="flex justify-end mt-2"><Btn sm kind="p" type="submit" busy={busy} disabled={type === 'note' && !text.trim()}>Save</Btn></div></form>}
            <ol className="relative">{activities.map((a, i) => { const [n, I, c] = ACT[a.type] || ACT.note; return <li key={a.id} className="flex gap-3 pb-4 relative">{i < activities.length - 1 && <span className="absolute left-[15px] top-8 bottom-0 w-px bg-line2" />}<span className={`w-8 h-8 rounded-full grid place-items-center shrink-0 ${c}`}><I size={15} /></span><div className="min-w-0 pt-1 leading-snug"><p className="text-[14px]"><b className="font-medium text-[15px]">{n}</b> <span className="text-ink3">{a.user_id ? `${userName(a.user_id)}, ` : ''}<time title={clock(a.created_at)}>{ago(a.created_at)}</time></span></p>{a.body && <p className="whitespace-pre-line text-ink2 break-words">{a.body}</p>}</div></li> })}</ol>
          </section>
        </div>
        <aside className="grid grid-cols-[minmax(0,1fr)] gap-5 min-w-0 max-lg:order-first">
          <section className="card p-5"><div className="flex justify-between items-center mb-1"><h2 className="text-[17px]">Next steps</h2>{ed && <Btn sm kind="g" icon={<CalendarPlus size={16} />} onClick={() => setAdding(!adding)}>Add</Btn>}</div>
            {adding && <div className="bg-sand rounded-xl p-3 mb-2 [&_form]:!grid-cols-1"><AddTask leadId={id} onDone={() => setAdding(false)} /></div>}
            {openTasks.length ? <div className="divide-y divide-line">{openTasks.map((t) => <TaskRow key={t.id} t={t} showLead={false} />)}</div> : !adding && <p className="text-ink3 text-[14.5px]">No follow-up planned. Add one so this guest is not forgotten.</p>}</section>
          <section className="card p-5"><div className="flex justify-between items-center mb-1"><h2 className="text-[17px]">Trip</h2>{ed && <Btn sm kind="g" aria-label="Edit details" icon={<Pencil size={15} />} onClick={() => setEdit(true)}>Edit</Btn>}</div>
            <dl className="divide-y divide-line text-[15px]"><Fact l="Needs">{KINDS[l.service]?.one}</Fact><Fact l="Destination">{l.destination}</Fact><Fact l="Travel date">{fmtDate(l.travel_date, { weekday: true })}</Fact><Fact l="Nights">{l.nights ? String(l.nights) : ''}</Fact><Fact l="Guests">{pax(l.adults, l.children)}</Fact><Fact l="Budget">{l.budget ? <span className="num">{money(l.budget, l.currency)}</span> : ''}</Fact><Fact l="Quoted">{l.value ? <span className="num font-semibold">{money(l.value)}</span> : 'Not yet'}</Fact></dl>
            {l.message && <blockquote className="mt-3 bg-sand rounded-xl p-3 text-ink2 whitespace-pre-line break-words text-[14.5px]">{l.message}</blockquote>}</section>
          <section className="card p-5"><h2 className="text-[17px] mb-1">Contact and source</h2>
            <dl className="divide-y divide-line text-[15px]"><Fact l="Phone">{l.phone && <a className="link num" href={`tel:+${ph}`}>{l.phone}</a>}</Fact><Fact l="Email">{l.email && <a className="link" href={`mailto:${l.email}`}>{l.email}</a>}</Fact><Fact l="City">{l.city}</Fact><Fact l="Source">{l.source}</Fact><Fact l="Contact consent">{consent ? <span title={consent.text || undefined}>{consent.given ? 'Given' : 'Declined'}, {fmtDate(consent.at)}</span> : <span className="text-ink3">Not recorded</span>}</Fact>{l.utm_campaign && <Fact l="Campaign">{l.utm_campaign}</Fact>}{l.page_url && <Fact l="Page">{/^https?:\/\//.test(l.page_url) ? <a className="link" href={l.page_url} target="_blank" rel="noreferrer">{l.page_url.replace(/^https?:\/\/(www\.)?/, '').split('?')[0].slice(0, 40)}</a> : l.page_url.slice(0, 40)}</Fact>}</dl>
            <div className="mt-3 pt-3 border-t border-line">{can('leads.assign') ? <label className="flex items-center gap-2"><Avatar name={userName(l.owner_id)} /><span className="sr-only">Assigned to</span><select className="field field-sm" value={l.owner_id || ''} onChange={(e) => patch({ owner_id: e.target.value || null }, e.target.value ? `Assigned to ${userName(e.target.value)}` : 'Unassigned')}><option value="">Unassigned</option>{users.filter((u) => u.active && (u.all_brands || u.brand_ids.includes(l.brand_id))).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label> : <span className="flex items-center gap-2"><Avatar name={userName(l.owner_id)} />{userName(l.owner_id)}</span>}</div></section>
          {others.length > 0 && <section className="card p-5"><h2 className="text-[17px] mb-1">Same phone number</h2><ul className="divide-y divide-line">{others.map((o) => <li key={o.id}><Link to={`/leads/${o.id}`} className="flex items-center gap-2 py-2.5 hover:text-jamun"><Tag sm b={brand(o.brand_id)} /><span className="grow truncate">{o.destination || o.name}<span className="text-ink3 text-[14px]">, {ago(o.created_at)}</span></span><StageChip s={o.status} label={STAGE_LABEL[o.status]} /></Link></li>)}</ul></section>}
        </aside>
      </div>
      {msg && <MessageBox items={[{ lead: id }]} onClose={() => setMsg(false)} />}{mail && <EmailBox brand={b!} lead={l} itId={itineraries.find((i) => i.total > 0)?.id || itineraries[0]?.id} start={itineraries.some((i) => i.status !== 'draft') ? 'follow' : itineraries.length ? 'quote' : 'welcome'} onClose={() => setMail(false)} />}{edit && <LeadForm lead={l} onClose={() => setEdit(false)} />}{mk && <NewItinerary lead={l} onClose={() => setMk(false)} />}{book && <BookForm lead={l} it={book.it} onClose={() => setBook(null)} />}
      {lost && <LostBox n={1} onClose={() => setLost(false)} onPick={(r) => { setLost(false); patch({ status: 'lost', lost_reason: r }, 'Marked as lost') }} />}
    </div>
  )
}
