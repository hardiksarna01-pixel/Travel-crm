import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ArrowDownRight, ArrowUpRight, ArrowRight } from 'lucide-react'
import { LEAD_STATES, STAGE_LABEL, STAGES, type Lead, type StateSum, type Task } from '../../shared/types'
import { addDays, fmtDate, money, moneyShort, num, plural, todayIST } from '../../shared/format'
import { api, qs } from '../lib/api'
import { ago, useApp } from '../lib/app'
import { Art, Avatar, Btn, ErrorCard, Page, Seg, Skel, STAGE_DOT, StateChip, Tag } from '../ui/kit'
import { Bars, Trend } from '../ui/charts'
import { TaskRow } from './FollowUps'

interface Agg { k: string; leads: number; won: number; value: number; response?: number | null }
interface Dash { from: string; to: string; wide: boolean; cur: { leads: number; won: number; quoted: number }; prev: { leads: number; won: number }; booked: { n: number; value: number; margin?: number }; booked_prev: { n: number; value: number }; open: { n: number; value: number; fresh: number; unassigned: number }; trend: { d: string; n: number }[]; won_trend: { d: string; n: number }[]; brands: Agg[]; sources: Agg[]; destinations: Agg[]; agents: Agg[]; stages: { k: string; n: number; value: number }[]; lost: { k: string; leads: number }[]; due: { value: number; n: number }; departures: { id: string; customer: string; destination: string; start_date: string; brand_id: string }[]; response: number | null; month_booked: number }

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–')
export const mins = (m?: number | null) => (m == null ? '–' : m < 60 ? `${Math.round(m)} min` : m < 1440 ? `${(m / 60).toFixed(1).replace('.0', '')} hr` : `${Math.round(m / 1440)} d`)
function Delta({ now, was }: { now: number; was: number }) {
  if (!was) return null
  const d = Math.round(((now - was) / was) * 100), up = d >= 0, I = up ? ArrowUpRight : ArrowDownRight
  return <span className={`inline-flex items-center text-[14px] font-medium ${d === 0 ? 'text-ink3' : up ? 'text-leaf' : 'text-chili'}`}>{d !== 0 && <I size={15} />}{Math.abs(d)}%<span className="sr-only">{up ? ' up' : ' down'} on the period before</span></span>
}
const Stat = ({ label, v, sub, d }: { label: string; v: string; sub?: ReactNode; d?: ReactNode }) => <div className="px-5 py-4"><p className="text-ink2 text-[14px]">{label}</p><p className="flex items-baseline gap-2"><span className="fig text-[27px]">{v}</span>{d}</p><p className="text-[13.5px] text-ink3">{sub}</p></div>
const Box = ({ title, children, className = '', link }: { title: string; children: ReactNode; className?: string; link?: ReactNode }) => <section className={`card p-5 min-w-0 ${className}`}><div className="flex justify-between items-baseline mb-3"><h2 className="text-[17px]">{title}</h2>{link}</div>{children}</section>

export default function Home() {
  const { me, can, brandId, brand, userName, settings, setBrandId } = useApp(), today = todayIST(), [r, setR] = useState<'7' | '30' | '90' | 'fy'>('30')
  const fy = `${+today.slice(5, 7) >= 4 ? today.slice(0, 4) : +today.slice(0, 4) - 1}-04-01`, from = r === 'fy' ? fy : addDays(today, 1 - +r)
  const q = useQuery({ queryKey: ['dashboard', from, brandId], queryFn: () => api.get<Dash>(`/dashboard${qs({ from, to: today, brand: brandId })}`), placeholderData: (p) => p })
  const tasks = useQuery({ queryKey: ['tasks', 'mine'], queryFn: () => api.get<{ tasks: Task[] }>('/tasks') })
  const fresh = useQuery({ queryKey: ['leads', 'fresh', brandId], queryFn: () => api.get<{ total: number; leads: Lead[] }>(`/leads${qs({ status: 'new', brand: brandId, sort: 'created' })}`) })
  const states = useQuery({ queryKey: ['leads', 'states', 'home', brandId], queryFn: () => api.get<{ states: StateSum[] }>(`/leads/states${qs({ brand: brandId })}`) }), paying = useQuery({ queryKey: ['leads', 'paying', brandId], queryFn: () => api.get<{ total: number; leads: Lead[] }>(`/leads${qs({ state: 'about,part', brand: brandId, sort: 'due' })}`) })
  const hr = +new Date().toLocaleString('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }), hello = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening'
  const end = new Date(); end.setHours(23, 59, 59); const due = (tasks.data?.tasks || []).filter((t) => new Date(t.due_at) <= end)
  const d = q.data, b = brand(brandId), n = fresh.data?.total || 0
  const line = [n && `${plural(n, 'enquiry', 'enquiries')} waiting for a first call`, due.length && `${plural(due.length, 'follow-up')} due`].filter(Boolean).join(' and ')
  return (
    <div>
      <div className="relative overflow-hidden border-b border-line bg-[#ffe9cb] h-44 md:h-52">
        <Art k={b?.scene || 'voyage'} pos="xMidYMid" className="absolute inset-y-0 right-0 h-full w-full md:w-[62%]" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#ffe9cb] from-25% md:from-38% via-[#ffe9cbcc] via-55% to-transparent" />
        <div className="relative h-full max-w-[1500px] mx-auto px-4 md:px-7 flex flex-col justify-center"><h1 className="text-[28px] md:text-[34px] max-w-[13ch] md:max-w-none">{hello}, {me.name.split(' ')[0]}</h1><p className="text-[#573c33] text-[16px] mt-1 max-w-[30ch] md:max-w-[44ch] text-pretty">{line ? `You have ${line}.` : 'All caught up. New enquiries will show here as they arrive.'}</p></div>
      </div>
      <Page title={<span className="sr-only">Today</span>}>
        <section aria-label="Leads by status" className="-mt-4 mb-5"><ul className="card grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 overflow-hidden">{LEAD_STATES.map(([k, name, hint]) => { const x = states.data?.states.find((y) => y.k === k); return <li key={k} className="shadow-[1px_1px_0_var(--color-line)]"><Link to={`/leads?view=table&state=${k}`} title={hint} className="block px-4 py-3.5 h-full hover:bg-sand"><StateChip s={k} /><span className="fig text-[26px] block mt-1.5 leading-none">{x?.n ?? (states.data ? 0 : '–')}</span><span className="text-[13.5px] text-ink3 block mt-1 num">{x?.amount && k !== 'lost' ? `${moneyShort(x.amount)}${k === 'part' ? ' left to pay' : k === 'paid' ? ' received' : ''}` : '\u00a0'}</span></Link></li> })}</ul></section>
        <div className="grid lg:grid-cols-2 xl:grid-cols-3 gap-5 mb-7">
          <Box title="Follow-ups due" link={<Link to="/followups" className="link text-[14px]">See all</Link>}>
            {tasks.isPending ? <Skel n={3} h={52} /> : due.length ? <div className="divide-y divide-line -my-1">{due.slice(0, 5).map((t) => <TaskRow key={t.id} t={t} />)}</div> : <p className="text-ink2 py-5">Nothing due today. Good time to call yesterday’s quotes.</p>}
          </Box>
          <Box title="Call these first" link={<Link to="/leads?status=new" className="link text-[14px]">See all{n > 5 ? ` ${n}` : ''}</Link>}>
            {fresh.isPending ? <Skel n={3} h={52} /> : n ? <ul className="divide-y divide-line -my-1">{fresh.data!.leads.slice(0, 5).map((l) => { const late = Date.now() - +new Date(l.created_at) > settings.first_response_mins * 6e4; return <li key={l.id}><Link to={`/leads/${l.id}`} className="flex items-center gap-3 py-2.5 group"><Tag b={brand(l.brand_id)} /><span className="min-w-0 grow leading-snug"><span className="font-medium group-hover:text-jamun block truncate">{l.name}</span><span className="text-[14px] text-ink3 block truncate">{[l.destination || 'No destination yet', l.source].join(', ')}</span></span><span className={`text-[14px] whitespace-nowrap ${late ? 'text-chili font-medium' : 'text-ink2'}`}>{ago(l.created_at)}</span></Link></li> })}</ul> : <p className="text-ink2 py-5">Every enquiry has had a first call.</p>}
          </Box>
          <Box title="Money to collect" link={<Link to="/leads?view=table&state=about,part" className="link text-[14px]">See all{(paying.data?.total || 0) > 5 ? ` ${paying.data!.total}` : ''}</Link>}>
            {paying.isPending ? <Skel n={3} h={52} /> : paying.data?.leads.length ? <ul className="divide-y divide-line -my-1">{paying.data.leads.slice(0, 5).map((l) => <li key={l.id}><Link to={`/leads/${l.id}`} className="flex items-center gap-3 py-2.5 group"><Tag b={brand(l.brand_id)} /><span className="min-w-0 grow leading-snug"><span className="font-medium group-hover:text-jamun block truncate">{l.name}</span><span className="text-[14px] text-ink3 block truncate">{[l.destination, l.travel_date && fmtDate(l.travel_date, { year: false })].filter(Boolean).join(', ')}</span></span><span className="text-right leading-snug"><span className="num font-semibold block">{l.due ? moneyShort(l.due) : ''}</span><StateChip s={l.state} /></span></Link></li>)}</ul> : <p className="text-ink2 py-5">Nobody owes a payment right now.</p>}
          </Box>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3"><h2 className="text-[21px]">{d?.wide === false ? 'My numbers' : b ? `${b.name} performance` : 'Business performance'}</h2><Seg label="Date range" value={r} onChange={setR} items={[['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['fy', 'This FY']]} /></div>
        {q.isError ? <ErrorCard e={q.error} retry={() => q.refetch()} /> : !d ? <Skel n={2} h={160} /> : <>
          <div className="card grid sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 lg:divide-x divide-line mb-5">
            <Stat label="Enquiries" v={num(d.cur.leads)} d={<Delta now={d.cur.leads} was={d.prev.leads} />} sub={d.wide && can('leads.view_all') ? `${num(d.open.unassigned)} unassigned now` : undefined} />
            <Stat label="Booked value" v={moneyShort(d.booked.value)} d={<Delta now={d.booked.value} was={d.booked_prev.value} />} sub={d.booked.margin ? `${moneyShort(d.booked.margin)} margin` : plural(d.booked.n, 'booking')} />
            <Stat label="Conversion" v={pct(d.cur.won, d.cur.leads)} sub={`${d.cur.won} of ${d.cur.leads} enquiries booked`} />
            <Stat label="Open pipeline" v={moneyShort(d.open.value)} sub={plural(d.open.n, 'open lead')} />
            <Stat label="To collect" v={moneyShort(d.due.value)} sub={`from ${plural(d.due.n, 'booking')}`} />
          </div>
          {!!me.monthly_target && <div className="card p-5 mb-5"><div className="flex justify-between mb-2"><span>Your target this month</span><span className="num"><b>{money(d.month_booked)}</b> of {money(me.monthly_target)}</span></div><div className="h-3 rounded-full bg-jamun-t overflow-hidden" role="progressbar" aria-label="Monthly target" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round((d.month_booked / me.monthly_target) * 100))}><div className="h-full rounded-full bg-jamun" style={{ width: `${Math.min(100, (d.month_booked / me.monthly_target) * 100)}%` }} /></div></div>}
          <div className="grid lg:grid-cols-3 gap-5">
            <Box title="Enquiries and bookings" className="lg:col-span-2"><Trend from={d.from} to={d.to} leads={d.trend} won={d.won_trend} /></Box>
            <Box title="Where these leads are now"><ul className="grid gap-2.5">{STAGES.map((s) => { const x = d.stages.find((y) => y.k === s), m = Math.max(1, ...d.stages.map((y) => y.n)); return <li key={s}><Link to={`/leads?status=${s}`} className="block group"><span className="flex justify-between text-[14.5px]"><span className="inline-flex items-center gap-2 group-hover:text-jamun"><span className="w-2 h-2 rounded-full" style={{ background: STAGE_DOT[s] }} />{STAGE_LABEL[s]}</span><span className="num">{x?.n || 0}</span></span><span className="block h-2 rounded-r bg-sand mt-0.5"><span className="block h-full rounded-r bg-jamun" style={{ width: `${((x?.n || 0) / m) * 100}%` }} /></span></Link></li> })}</ul></Box>
            {(!brandId && d.brands.length > 1) && <Box title="Websites" className="lg:col-span-2"><Bars head={['Website', 'Enquiries', 'Booked', 'Rate', 'Value']} rows={d.brands.slice(0, 24).map((x) => ({ key: x.k, n: x.leads, label: <button type="button" className="hover:text-jamun max-w-full" onClick={() => setBrandId(x.k)}><Tag b={brand(x.k)} full /></button>, cells: [x.won, pct(x.won, x.leads), moneyShort(x.value)] }))} /></Box>}
            <Box title="Sources" className={!brandId && d.brands.length > 1 ? '' : 'lg:col-span-2'}><Bars head={['Source', 'Enquiries', 'Booked']} rows={d.sources.map((x) => ({ key: x.k, label: x.k, n: x.leads, cells: [pct(x.won, x.leads)] }))} /></Box>
            {d.wide && !!d.agents.length && <Box title="Team" className="lg:col-span-2"><div className="scroll-x"><table className="w-full"><thead><tr>{['Name', 'Leads', 'Booked', 'Rate', 'First reply', 'Value'].map((h, i) => <th key={h} className={`th !px-2 !pt-0 ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead><tbody className="divide-y divide-line">{d.agents.map((a) => <tr key={a.k}><td className="py-2 px-2"><span className="flex items-center gap-2"><Avatar name={userName(a.k)} />{userName(a.k)}</span></td>{[a.leads, a.won, pct(a.won, a.leads)].map((v, i) => <td key={i} className="py-2 px-2 text-right num">{v}</td>)}<td className={`py-2 px-2 text-right num whitespace-nowrap ${a.response && a.response > settings.first_response_mins ? 'text-chili' : ''}`}>{mins(a.response)}</td><td className="py-2 px-2 text-right num font-semibold">{moneyShort(a.value)}</td></tr>)}</tbody></table></div><p className="text-[13.5px] text-ink3 mt-2">First reply is the middle value for each person. The goal is {settings.first_response_mins} min.</p></Box>}
            <Box title="Popular destinations"><Bars head={['Destination', 'Enquiries', 'Booked']} rows={d.destinations.map((x) => ({ key: x.k, label: x.k, n: x.leads, cells: [x.won] }))} /></Box>
            <Box title="Why leads were lost"><Bars head={['Reason', 'Leads']} rows={d.lost.map((x) => ({ key: x.k, label: x.k, n: x.leads }))} /></Box>
            <Box title="Next departures" className="lg:col-span-2" link={<Link to="/bookings" className="link text-[14px]">All bookings</Link>}>{d.departures.length ? <ul className="divide-y divide-line -my-1">{d.departures.map((t) => <li key={t.id}><Link to={`/bookings/${t.id}`} className="flex items-center gap-3 py-2.5 hover:text-jamun"><Tag b={brand(t.brand_id)} /><span className="grow truncate"><b className="font-medium">{t.customer}</b> to {t.destination}</span><span className="text-ink2 whitespace-nowrap">{fmtDate(t.start_date, { weekday: true, year: false })}</span></Link></li>)}</ul> : <p className="text-ink2">No confirmed departures ahead.</p>}</Box>
          </div>
          {can('admin.settings') && d.cur.leads === 0 && !brandId && <div className="card p-6 mt-5 flex flex-wrap items-center justify-between gap-3"><div><h3>New here?</h3><p className="text-ink2">Connect your website forms, or load sample data to see how everything looks.</p></div><div className="flex gap-2"><Link to="/admin/settings"><Btn>Load sample data</Btn></Link><Link to="/admin/websites"><Btn kind="p" icon={<ArrowRight size={16} />}>Connect a website</Btn></Link></div></div>}
        </>}
      </Page>
    </div>
  )
}
