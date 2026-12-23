import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Check, Copy, MessageCircle, MessageSquareText, Phone, PhoneMissed, SkipForward } from 'lucide-react'
import type { Task } from '../../shared/types'
import { fieldsIn, fillText, missingIn, suggestText, TEXT_FIELDS, TEXT_USES, textsOf, type Facts } from '../../shared/followup'
import { formsOf, type Feedback } from '../../shared/feedback'
import { fmtDate, money, phoneDigits } from '../../shared/format'
import { payIn, payText } from '../../shared/pay'
import { nextDue, type WaLang } from '../../shared/whatsapp'
import { api, copyText, qs } from '../lib/api'
import { ago, oops, soon, toast, useApp } from '../lib/app'
import { Area, Btn, ErrorCard, Modal, Pick, Rupee, Seg, Skel, Tag } from './kit'
import { siteUrl } from '../lib/site'

export interface Send { task?: Task; lead?: string | null; booking?: string | null }
const NEXT: [string, string, () => Date][] = [['1', 'Tomorrow, 11 am', () => soon(11, 1)], ['3', 'In 3 days', () => soon(11, 3)], ['7', 'In a week', () => soon(11, 7)], ['30', 'In a month', () => soon(11, 30)]]

/** Writes a message for one guest, or goes through a list of guests one by one. */
export function MessageBox({ items, onClose }: { items: Send[]; onClose: () => void }) {
  const { brand, me, settings, can } = useApp(), qc = useQueryClient(), [n, setN] = useState(0), [sent, setSent] = useState(0), [keep, setKeep] = useState(''), x = items[n], many = items.length > 1
  const [lang, setLang] = useState<WaLang>(() => (localStorage.getItem('crm.lang') as WaLang) || 'en'), hi = lang === 'hinglish'
  const [id, setId] = useState(''), [own, setOwn] = useState<string | null>(null), [ask, setAsk] = useState(0), [next, setNext] = useState(''), [opened, setOpened] = useState<'' | 'whatsapp' | 'sms'>(''), [busy, setBusy] = useState('')
  const lead = x.task?.lead_id || x.lead || '', bid = x.task?.booking_id || x.booking || ''
  const q = useQuery({ queryKey: ['facts', lead, bid], retry: false, queryFn: () => api.get<Facts>(`/follow/facts${qs(bid ? { booking: bid } : { lead })}`) }), f = q.data
  const all = useMemo(() => textsOf(settings.texts), [settings.texts])
  const cur = id || (f ? (!x.task && keep) || suggestText(f, x.task?.msg) : ''), t = all.find((y) => y.id === cur) || all[0], raw = (hi && t.hi) || t.en, uses = fieldsIn(raw)
  const br = brand(f?.booking?.brand_id || f?.lead?.brand_id), due = f?.booking ? nextDue(f.booking) : null, inCur = f?.booking?.currency || f?.it?.currency || 'INR'
  // Links are made only when the chosen message uses one.
  const links = useQuery({ queryKey: ['msg-links', lead, bid, f?.it?.id, uses.includes('itinerary_link'), uses.includes('feedback_link')], enabled: !!f && (uses.includes('itinerary_link') || uses.includes('feedback_link')), retry: false, staleTime: Infinity, queryFn: async () => ({
    itinerary_link: uses.includes('itinerary_link') && f!.it ? `${siteUrl()}/t/${f!.it.share_token || (await api.post<{ share_token: string }>(`/itineraries/${f!.it.id}/share`, { on: true })).share_token}` : '',
    feedback_link: uses.includes('feedback_link') ? `${siteUrl()}/f/${(await api.post<Feedback>('/feedback/link', { booking_id: f!.booking?.id || null, lead_id: f!.booking ? null : f!.lead?.id || null, form_id: formsOf(settings.forms)[0].id })).token}` : '',
  }) })
  const reset = () => { setId(''); setOwn(null); setAsk(0); setNext(''); setOpened('') }
  useEffect(() => { reset() }, [n])
  const refresh = () => { for (const k of ['tasks', 'lead', 'leads', 'pulse', 'facts', 'dashboard', 'feedback', 'itinerary']) qc.invalidateQueries({ queryKey: [k] }) }
  const finish = () => { refresh(); onClose() }, move = () => (n + 1 < items.length ? setN(n + 1) : finish())

  const name = f?.booking?.customer || f?.lead?.name || x.task?.lead_name || '', first = /^(name not given|website visitor)$/i.test(name.trim()) ? '' : name.trim().split(/\s+/)[0], phone = f?.booking?.phone || f?.lead?.phone || '', wa = phoneDigits(phone)
  const facts: Record<string, string> = {
    guest: first, destination: f?.booking?.destination || f?.it?.destination || f?.lead?.destination || '', agent: me.name.split(' ')[0], agent_phone: me.phone || br?.phone || '', website: br?.name || '', price: f?.it?.total ? money(f.it.total, f.it.currency) : '', valid_till: fmtDate(f?.it?.valid_till), start_date: fmtDate(f?.booking?.start_date || f?.it?.start_date || f?.lead?.travel_date),
    due_amount: due ? money(due.amount, inCur) : ask ? money(ask, inCur) : '', due_date: due?.due ? fmtDate(due.due) : '', booking_no: f?.booking && br ? `${br.quote_prefix}-${f.booking.ref}` : '', ways_to_pay: payIn(br?.pay, inCur).filter((m, i, l) => m.kind !== 'other' && l.findIndex((y) => y.kind === m.kind) === i).map((m) => payText(m, (s) => `*${s}*`).join('\n')).join('\n\n'), ...links.data,
  }
  const gaps = missingIn(raw, facts), wait = links.isFetching, needsAmount = uses.includes('due_amount') && !due, text = own ?? fillText(raw, facts, hi), sms = text.replace(/\*([^*\n]+)\*/g, '$1'), ready = !!text.trim() && !wait && (own !== null || !gaps.length)
  const record = async (channel: 'whatsapp' | 'sms' | 'call' | 'no_answer') => {
    setBusy(channel)
    try {
      const r = can('leads.edit') ? await api.post<{ next: boolean }>('/follow/sent', { task_id: x.task?.id, lead_id: lead || null, channel, text: channel === 'whatsapp' ? text : channel === 'sms' ? sms : '', next_at: next ? NEXT.find(([k]) => k === next)![2]().toISOString() : null }) : { next: false }
      if (!x.task && id) setKeep(id)
      setSent(sent + 1); refresh(); if (!many) toast(channel === 'no_answer' ? 'No answer logged' : channel === 'call' ? 'Call logged' : r.next ? 'Saved. The next follow-up is planned' : 'Saved in the activity'); move()
    } catch (e) { oops(e) } finally { setBusy('') }
  }
  const call = x.task?.type === 'call', choose = (v: string) => { setId(v); setOwn(null) }
  const title = many ? `${n + 1} of ${items.length}` : x.task?.title || 'Send a message'
  return <Modal open size="lg" onClose={many || sent ? finish : onClose} title={title} foot={opened
    ? <><span className="mr-auto text-ink2 self-center">Did the message go?</span><Btn onClick={() => setOpened('')}>Not sent</Btn><Btn kind="p" busy={!!busy} icon={<Check size={17} />} onClick={() => record(opened)}>{many && n + 1 < items.length ? 'Sent, next guest' : 'Sent'}</Btn></>
    : <>{many && <Btn kind="g" className="mr-auto" icon={<SkipForward size={16} />} onClick={move}>Skip</Btn>}<Btn icon={<Copy size={16} />} disabled={!ready} onClick={async () => { await copyText(text); toast('Message copied') }}>Copy</Btn>
      <a className={`btn btn-s ${wa && ready ? '' : 'opacity-50 pointer-events-none'}`} href={`sms:+${wa}?body=${encodeURIComponent(sms)}`} onClick={() => setOpened('sms')}><MessageSquareText size={17} />SMS</a><a className={`btn btn-w ${wa && ready ? '' : 'opacity-50 pointer-events-none'}`} target="_blank" rel="noreferrer" href={`https://wa.me/${wa}?text=${encodeURIComponent(text)}`} onClick={() => setOpened('whatsapp')}><MessageCircle size={18} />WhatsApp</a></>}>
    {many && <div className="h-1.5 rounded-full bg-sand overflow-hidden mb-4" role="progressbar" aria-label="Guests done" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={n}><div className="h-full bg-jamun transition-[width]" style={{ width: `${(n / items.length) * 100}%` }} /></div>}
    {q.isError ? <ErrorCard e={q.error} retry={() => q.refetch()} /> : !f ? <Skel n={3} h={60} /> : <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><Link to={bid ? `/bookings/${bid}` : `/leads/${lead}`} className="font-head font-[650] text-[18px] hover:text-jamun" onClick={onClose}>{name || 'Name not given'}</Link><Tag b={br} />{many && x.task && <span className="text-ink2">{x.task.title}</span>}
        <span className="basis-full text-[14.5px] text-ink2">{[facts.destination, facts.start_date && `travels ${facts.start_date}`, f.booking ? (f.booking.total > f.booking.paid ? `${money(f.booking.total - f.booking.paid, inCur)} balance` : 'fully paid') : facts.price && `quoted ${facts.price}`, !f.booking && f.it && f.it.status !== 'draft' && (f.it.view_count ? `opened the quote ${f.it.view_count === 1 ? 'once' : `${f.it.view_count} times`}` : 'has not opened the quote'), x.task && `due ${ago(x.task.due_at)}`].filter(Boolean).join(', ')}</span></div>
      {call && <div className="flex flex-wrap items-center gap-2 bg-sand rounded-xl p-3"><a className={`btn btn-p ${wa ? '' : 'opacity-50 pointer-events-none'}`} href={`tel:+${wa}`}><Phone size={17} />Call {phone}</a><Btn busy={busy === 'call'} icon={<Check size={16} />} onClick={() => record('call')}>We spoke</Btn><Btn busy={busy === 'no_answer'} icon={<PhoneMissed size={16} />} onClick={() => record('no_answer')}>No answer</Btn><span className="text-[14px] text-ink2">Or send the message below.</span></div>}
      <div className="flex flex-wrap items-end gap-3"><Pick wrap="grow min-w-52" label="Message" value={t.id} onChange={(e) => choose(e.target.value)}>{TEXT_USES.map(([u, l]) => <optgroup key={u} label={l}>{all.filter((y) => y.use === u && (y.on || y.id === t.id)).map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</optgroup>)}</Pick><Seg label="Language" value={lang} onChange={(l) => { setLang(l); localStorage.setItem('crm.lang', l); setOwn(null) }} items={[['en', 'English'], ['hinglish', 'Hinglish']]} /></div>
      {needsAmount && <Rupee cur={inCur} wrap="max-w-60" label="Amount to ask for" value={ask} onChange={(v) => { setAsk(v); setOwn(null) }} />}
      {own === null && gaps.filter((g) => !(g === 'due_amount' && needsAmount)).length > 0 && !wait && <p className="bg-gold-t text-[#8a5a00] rounded-xl px-3 py-2">{links.isError ? 'The link could not be made. Choose another message, or try again.' : `This message needs ${gaps.filter((g) => !(g === 'due_amount' && needsAmount)).map((g) => (TEXT_FIELDS.find(([k]) => k === g)?.[1] || g).toLowerCase()).join(' and ')}, which ${gaps.length > 1 ? 'are' : 'is'} not filled in for this guest. Choose another message or write it below.`}</p>}
      <Area label="Text" rows={Math.min(14, Math.max(7, text.split('\n').length + 2))} value={wait ? 'Making the link' : text} disabled={wait} onChange={(e) => setOwn(e.target.value)} />
      {!wa && <p className="text-chili">No phone number saved. Add one to send this, or copy the text.</p>}
      {can('leads.edit') && <Pick wrap="max-w-72" label="Next follow-up" value={next} onChange={(e) => setNext(e.target.value)}><option value="">{x.task?.plan === 'lead' || x.task?.plan === 'quote' ? (call ? 'As in the plan, none if you spoke' : 'As in the plan') : 'None'}</option>{NEXT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Pick>}
    </div>}
  </Modal>
}
