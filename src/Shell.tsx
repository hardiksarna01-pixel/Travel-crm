import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { NavLink, useLocation, useNavigate } from 'react-router'
import { Bell, CalendarCheck, Check, ChevronDown, LayoutDashboard, LogOut, Map, Megaphone, Plus, Search, Settings, TicketCheck, UserRound, Users, ReceiptIndianRupee, Star, Handshake } from 'lucide-react'
import type { Itinerary, Lead } from '../shared/types'
import { STAGE_LABEL } from '../shared/types'
import { api, qs } from './lib/api'
import { ago, EVENT, oops, toast, useApp, useDebounced, usePulse, useUnassigned, type Pulse } from './lib/app'
import { Avatar, Btn, In, Modal, StageChip, Tag } from './ui/kit'
import { LeadForm } from './ui/LeadForm'

export function Menu({ button, children, right, label, w = 'w-64' }: { button: (open: boolean) => ReactNode; children: (close: () => void) => ReactNode; right?: boolean; label: string; w?: string }) {
  const [open, set] = useState(false), ref = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!open) return; const f = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) set(false) }; document.addEventListener('mousedown', f); document.addEventListener('keydown', f); return () => { document.removeEventListener('mousedown', f); document.removeEventListener('keydown', f) } }, [open])
  return <div ref={ref} className="relative"><button type="button" aria-label={label} aria-expanded={open} onClick={() => set(!open)} className="block">{button(open)}</button>{open && <div className={`absolute z-40 mt-2 ${right ? 'right-0' : 'left-0'} ${w} max-w-[92vw] card shadow-pop p-1.5 max-h-[70vh] overflow-y-auto`}>{children(() => set(false))}</div>}</div>
}
export const Item = ({ children, on, ...p }: { children: ReactNode; on?: boolean; onClick?: () => void; disabled?: boolean }) => <button type="button" {...p} className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left hover:bg-sand disabled:opacity-45"><span className="flex items-center gap-2.5 min-w-0 grow">{children}</span>{on && <Check size={16} className="text-jamun shrink-0" />}</button>

function Palette({ onClose }: { onClose: () => void }) {
  const [q, set] = useState(''), d = useDebounced(q.trim(), 180), nav = useNavigate(), { brand } = useApp()
  const r = useQuery({ queryKey: ['find', d], enabled: d.length > 1, queryFn: async () => { const [l, i] = await Promise.all([api.get<{ leads: Lead[] }>(`/leads${qs({ q: d })}`), api.get<{ itineraries: Itinerary[] }>(`/itineraries${qs({ q: d })}`)]); return { leads: l.leads.slice(0, 6), its: i.itineraries.slice(0, 5) } } })
  const go = (p: string) => { nav(p); onClose() }
  return (
    <Modal open onClose={onClose} title="Find anything">
      <input autoFocus aria-label="Search" className="field" placeholder="Guest name, phone number, destination or lead number" value={q} onChange={(e) => set(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { const x = r.data?.leads[0], y = r.data?.its[0]; if (x) go(`/leads/${x.id}`); else if (y) go(`/itineraries/${y.id}`) } }} />
      <div className="mt-3 min-h-40">
        {r.data?.leads.map((l) => <Item key={l.id} onClick={() => go(`/leads/${l.id}`)}><Tag b={brand(l.brand_id)} /><span className="min-w-0 grow truncate"><b className="font-medium">{l.name}</b> <span className="text-ink3">{l.phone}</span></span><StageChip s={l.status} label={STAGE_LABEL[l.status]} /></Item>)}
        {!!r.data?.its.length && <p className="text-[13px] text-ink3 px-2.5 pt-3 pb-1">Itineraries</p>}
        {r.data?.its.map((i) => <Item key={i.id} onClick={() => go(`/itineraries/${i.id}`)}><Tag b={brand(i.brand_id)} /><span className="truncate">{i.title || 'Untitled'}{i.lead_name && <span className="text-ink3">, for {i.lead_name}</span>}</span></Item>)}
        {r.data && !r.data.leads.length && !r.data.its.length && <p className="text-ink2 p-4 text-center">Nothing matches “{d}”.</p>}
        {!r.data && <p className="text-ink3 p-4 text-center">Start typing. Press Enter to open the first result.</p>}
      </div>
    </Modal>
  )
}
function Profile({ onClose }: { onClose: () => void }) {
  const { me, reload } = useApp(), [f, set] = useState({ name: me.name, phone: me.phone }), [p, setP] = useState({ current: '', next: '' }), [busy, setBusy] = useState(false)
  const save = async () => { setBusy(true); try { await api.patch('/profile', f); if (p.next) await api.post('/password', p); await reload(); toast('Profile saved'); onClose() } catch (e) { oops(e) } finally { setBusy(false) } }
  return <Modal open size="sm" onClose={onClose} title="My profile" foot={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="p" busy={busy} onClick={save}>Save</Btn></>}><div className="grid gap-3"><In label="Name" value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} /><In label="Phone" hint="Shown to guests on their trip page." value={f.phone} onChange={(e) => set({ ...f, phone: e.target.value })} /><h3 className="mt-2">Change password</h3><In label="Current password" type="password" autoComplete="current-password" value={p.current} onChange={(e) => setP({ ...p, current: e.target.value })} /><In label="New password" hint="At least 8 characters. Leave empty to keep the current one." type="password" autoComplete="new-password" value={p.next} onChange={(e) => setP({ ...p, next: e.target.value })} /></div></Modal>
}
function Alerts({ pulse }: { pulse?: Pulse }) {
  const nav = useNavigate(), { brand } = useApp(), [read, setRead] = useState(() => localStorage.getItem('crm.read') || ''), ev = pulse?.events || [], unread = ev.filter((e) => e.created_at > read).length
  return (
    <Menu right label={unread ? `Notifications, ${unread} new` : 'Notifications'} w="w-88" button={() => <span className="relative grid place-items-center w-10 h-10 rounded-[10px] text-ink2 hover:bg-jamun-t hover:text-jamun" onClick={() => { const n = new Date().toISOString(); localStorage.setItem('crm.read', n); setTimeout(() => setRead(n), 2500) }}><Bell size={20} />{unread > 0 && <span className="absolute top-1 right-1 min-w-[17px] h-[17px] px-1 grid place-items-center rounded-full bg-jamun text-white text-[11px] font-head font-bold">{unread}</span>}</span>}>
      {(close) => <><p className="head px-2.5 pt-1.5 pb-1">From your guests</p>{ev.length ? ev.map((e) => <Item key={e.id} onClick={() => { nav(`/leads/${e.lead_id}`); close() }}><Tag b={brand(e.brand_id)} /><span className="min-w-0"><span className="block leading-snug"><b className="font-medium">{e.name}</b> {EVENT[e.type]}{e.type === 'created' && e.destination ? ` for ${e.destination}` : ''}</span><span className="text-[13px] text-ink3">{ago(e.created_at)}</span></span>{e.created_at > read && <span className="w-2 h-2 rounded-full bg-jamun shrink-0 ml-auto" />}</Item>) : <p className="px-2.5 pb-3 text-ink2">Nothing in the last two days. New enquiries and opened itineraries will show here.</p>}</>}
    </Menu>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  const { me, can, brands, brandId, setBrandId, brand, settings, roles } = useApp(), pulse = usePulse(), qc = useQueryClient(), nav = useNavigate(), loc = useLocation()
  const [find, setFind] = useState(false), [add, setAdd] = useState(false), [prof, setProf] = useState(false), [bq, setBq] = useState('')
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFind(true) } }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [])
  const adm = (['admin.users', 'admin.brands', 'admin.settings', 'admin.audit'] as const).some(can), editing = /^\/itineraries\/[^/]+/.test(loc.pathname)
  const links = [['/', 'Today', LayoutDashboard], ['/leads', 'Leads', Users], ['/followups', 'Follow-ups', CalendarCheck], ['/itineraries', 'Itineraries', Map], ['/bookings', 'Bookings', TicketCheck], ...(can('vendors.view') ? [['/vendors', 'Vendors', Handshake]] : []), ['/invoices', 'Invoices', ReceiptIndianRupee], ['/feedback', 'Feedback', Star], ...(can('reports.view') ? [['/campaigns', 'Campaigns', Megaphone]] : []), ...(adm ? [['/admin', 'Admin', Settings]] : [])] as [string, string, typeof Map][]
  const out = async () => { try { await api.post('/logout') } finally { qc.clear(); location.href = '/' } }
  const cur = brand(brandId), active = brands.filter((b) => b.active)
  const free = useUnassigned()
  const badge = (to: string) => to === '/leads' && free ? <span className="ml-auto min-w-5 h-5 px-1.5 grid place-items-center rounded-full bg-gold-t text-gold2 text-[12px] font-head font-bold" title="Unassigned leads">{free}</span> : to === '/followups' && pulse?.overdue ? <span className="ml-auto min-w-5 h-5 px-1.5 grid place-items-center rounded-full bg-chili text-white text-[12px] font-head font-bold" title="Overdue">{pulse.overdue}</span> : null
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[216px_minmax(0,1fr)]">
      <aside className="hidden md:flex flex-col sticky top-0 h-dvh bg-sand border-r border-line px-3 py-4">
        <NavLink to="/" className="flex items-center gap-2.5 px-2 mb-6"><img src="/icon.svg" alt="" className="w-9 h-9" /><span className="leading-tight min-w-0"><span className="head text-[18px] block truncate">{settings.company_name}</span><span className="text-[13px] text-ink3">Travel CRM</span></span></NavLink>
        <nav className="grid gap-0.5" aria-label="Main">
          {links.map(([to, t, I]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex items-center gap-3 h-10 px-3 rounded-[10px] font-head font-[600] text-[15.5px] ${isActive ? 'bg-jamun text-white' : 'text-ink2 hover:bg-[#fbecd7] hover:text-ink'}`}><I size={19} strokeWidth={2.1} />{t}{badge(to)}</NavLink>)}
        </nav>
        <div className="mt-auto flex items-center gap-1">
          <button type="button" onClick={() => setProf(true)} className="flex items-center gap-2.5 p-1.5 rounded-[10px] hover:bg-[#fbecd7] text-left min-w-0 grow"><Avatar name={me.name} size={34} /><span className="min-w-0 leading-tight"><span className="block truncate font-medium">{me.name}</span><span className="block text-[13px] text-ink3 truncate">{roles.find((r) => r.key === me.role)?.name || me.role}</span></span></button>
          <Btn kind="g" sm aria-label="Sign out" title="Sign out" icon={<LogOut size={17} />} onClick={out} />
        </div>
      </aside>
      <div className="min-w-0 pb-20 md:pb-0">
        <div className={`sticky top-0 z-30 bg-page/95 backdrop-blur-sm border-b border-line px-3 md:px-6 h-15 flex items-center gap-1.5 md:gap-2 ${editing ? 'max-md:hidden' : ''}`}>
          <Menu label="Choose a website" w="w-72" button={() => <span className="flex items-center gap-2 h-10 pl-2.5 pr-2 rounded-[10px] border border-line2 bg-card hover:bg-sand font-medium max-w-[46vw]">{cur ? <Tag b={cur} full /> : <span className="truncate">All websites</span>}<ChevronDown size={16} className="text-ink3 shrink-0" /></span>}>
            {(close) => <>{active.length > 8 && <input autoFocus aria-label="Filter websites" className="field field-sm mb-1" placeholder="Filter websites" value={bq} onChange={(e) => setBq(e.target.value)} />}<Item on={!brandId} onClick={() => { setBrandId(''); close() }}>All websites</Item>{active.filter((b) => `${b.name} ${b.domain}`.toLowerCase().includes(bq.toLowerCase())).map((b) => <Item key={b.id} on={b.id === brandId} onClick={() => { setBrandId(b.id); close() }}><Tag b={b} /><span className="min-w-0"><span className="block truncate leading-snug">{b.name}</span><span className="block truncate text-[13px] text-ink3">{b.domain}</span></span></Item>)}</>}
          </Menu>
          <button type="button" onClick={() => setFind(true)} aria-label="Search" className="flex items-center gap-2 h-10 rounded-[10px] text-ink3 hover:bg-sand md:border md:border-line2 md:bg-card px-2.5 md:w-72 max-md:ml-auto"><Search size={18} /><span className="hidden md:inline">Search guests or trips</span><kbd className="hidden md:inline ml-auto text-[12px] font-sans border border-line rounded px-1.5">Ctrl K</kbd></button>
          <div className="md:ml-auto flex items-center gap-1.5">
            <Alerts pulse={pulse} />
            {can('leads.edit') && <Btn kind="p" icon={<Plus size={18} />} onClick={() => setAdd(true)} aria-label="Add lead" className="max-md:w-10 max-md:px-0"><span className="max-md:hidden">Add lead</span></Btn>}
            <div className="md:hidden"><Menu right label="My account" button={() => <Avatar name={me.name} size={36} />}>{(close) => <>{links.slice(4).map(([to, t, I]) => <Item key={to} onClick={() => { nav(to); close() }}><I size={18} />{t}</Item>)}<Item onClick={() => { setProf(true); close() }}><UserRound size={18} />My profile</Item><Item onClick={out}><LogOut size={18} />Sign out</Item></>}</Menu></div>
          </div>
        </div>
        <main>{children}</main>
      </div>
      <nav aria-label="Main" className={`md:hidden fixed bottom-0 inset-x-0 z-30 bg-card border-t border-line grid grid-cols-5 pb-[env(safe-area-inset-bottom)] ${editing ? 'hidden' : ''}`}>
        {links.slice(0, 5).map(([to, t, I]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `relative flex flex-col items-center gap-0.5 py-2 text-[12px] font-head font-[600] ${isActive ? 'text-jamun' : 'text-ink3'}`}><I size={21} />{t}{to === '/followups' && !!pulse?.overdue && <span className="absolute top-1 left-1/2 ml-2 min-w-4 h-4 px-1 grid place-items-center rounded-full bg-chili text-white text-[10.5px]">{pulse.overdue}</span>}</NavLink>)}
      </nav>
      {find && <Palette onClose={() => setFind(false)} />}{add && <LeadForm onClose={() => setAdd(false)} />}{prof && <Profile onClose={() => setProf(false)} />}
    </div>
  )
}
