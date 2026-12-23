import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ClipboardCopy, ExternalLink, Mail, Paperclip, Send } from 'lucide-react'
import type { Booking, Brand, Itinerary, Lead, Payment } from '../../shared/types'
import { emailHtml, emailIn, emailsOf, emailText, fillEmail, type EmailFacts, type EmailParts, type EmailTemplate } from '../../shared/email'
import { formsOf, type Feedback } from '../../shared/feedback'
import { fmtDate, money, pax, phoneDigits, plural } from '../../shared/format'
import { KIND_NAME, type Invoice } from '../../shared/invoice'
import { coverRef } from '../../shared/photos'
import { quoteTotal } from '../../shared/pricing'
import { nextDue, type WaLang } from '../../shared/whatsapp'
import { api, copyText, download, fileSafe, mediaUrl } from '../lib/api'
import { makeInvoice, makeReceipt, makeTripPdf } from '../lib/pdf'
import { oops, toast, useApp } from '../lib/app'
import { lengthText, span } from '../../shared/kinds'
import { Area, Btn, In, Modal, Pick, Seg } from './kit'
import { siteUrl } from '../lib/site'

export interface EmailAbout { brand: Brand; lead?: Lead; booking?: Booking; it?: Itinerary; itId?: string | null; invoice?: Invoice; payment?: Payment; start: string }
const b64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('A PDF could not be read.')); r.readAsDataURL(b) })
export const Preview = ({ html, className = '' }: { html: string; className?: string }) => <iframe title="Email preview" sandbox="" srcDoc={html} className={`w-full rounded-xl border border-line bg-white ${className}`} />

function factsOf(a: EmailAbout, it: Itinerary | undefined, me: { name: string; phone: string }): EmailFacts {
  const { booking: b, lead: l, invoice: i, brand } = a, doc = it?.doc, sp = doc && span(doc), from = b?.start_date || sp?.start || l?.travel_date || '', to = b?.end_date || sp?.end || '', due = b && nextDue(b), n = l?.nights, price = doc ? quoteTotal(doc) : 0, cur = i?.doc.currency || b?.currency || 'INR', m = (n: number) => money(n, cur)
  return {
    guest: (b?.customer || l?.name || doc?.customer || i?.doc.buyer.name || '').trim().split(/\s+/)[0], destination: b?.destination || doc?.destination || l?.destination || '', trip_title: doc?.title || '', dates: from ? [fmtDate(from), to && to !== from && fmtDate(to)].filter(Boolean).join(' to ') : '', start_date: fmtDate(from),
    duration: doc ? lengthText(doc) : n ? `${plural(n, 'night')}, ${plural(n + 1, 'day')}` : '', travellers: doc ? pax(doc.adults, doc.children) : l ? pax(l.adults, l.children) : '', price: price ? money(price, doc!.currency) : '',
    total: i ? m(i.total) : b ? m(b.total) : '', paid: i ? m(i.doc.received) : b ? m(b.paid) : '', balance: i ? m(Math.max(0, i.total - i.doc.received)) : b ? m(Math.max(0, b.total - b.paid)) : '', due_amount: due ? m(due.amount) : '', due_date: due ? fmtDate(due.due) : '',
    booking_no: b ? `${brand.quote_prefix}-${b.ref}` : '', invoice_no: i?.number || '', website: brand.name, agent: me.name, agent_phone: me.phone || brand.phone,
  }
}
export function EmailBox({ onClose, onSent, ...a }: EmailAbout & { onClose: () => void; onSent?: () => void }) {
  const { me, settings, mail } = useApp(), qc = useQueryClient(), { brand, lead, booking, invoice, payment } = a, from = mail[brand.id]
  const all = useMemo(() => emailsOf(settings.emails).filter((t) => t.on || t.id === a.start), [settings.emails, a.start])
  // Only offer emails that make sense here: no invoice email without an invoice, for example.
  const list = all.filter((t) => t.id === a.start || ((t.link !== 'invoice' || invoice) && (t.link !== 'trip' || a.it || a.itId) && (t.id !== 'receipt' || payment) && (t.use === 'lead' ? !!lead && !booking : t.use === 'quote' ? !booking : t.use === 'booking' ? !!booking : t.use === 'invoice' ? !!(booking || invoice) : true)))
  const [id, setId] = useState(a.start), t = list.find((x) => x.id === id) || list[0]
  const [lang, setLang] = useState<WaLang>(() => (localStorage.getItem('crm.lang') as WaLang) || 'en'), [to, setTo] = useState(booking?.email || lead?.email || invoice?.doc.buyer.email || ''), [own, setOwn] = useState<{ subject: string; body: string } | null>(null), [busy, setBusy] = useState(''), [link, setLink] = useState(''), [files, setFiles] = useState<string[]>([])
  const itq = useQuery({ queryKey: ['itinerary-mail', a.itId], enabled: !a.it && !!a.itId, queryFn: () => api.get<Itinerary>(`/itineraries/${a.itId}`), retry: false }), it = a.it || itq.data
  const kinds = [it && ['trip', 'Itinerary PDF'], invoice && ['invoice', `${KIND_NAME[invoice.kind]} ${invoice.number}`], payment && ['receipt', 'Payment receipt']].filter(Boolean) as [string, string][]
  useEffect(() => { setOwn(null); setFiles(t?.id === 'quote' ? ['trip'] : t?.link === 'invoice' ? ['invoice'] : t?.id === 'receipt' ? ['receipt'] : []) }, [t?.id, t?.link])
  useEffect(() => {
    let on = true; setLink('')
    const make = async () => {
      if (!t) return ''
      if (t.link === 'trip' && it) { const tok = it.share_token || (await api.post<{ share_token: string }>(`/itineraries/${it.id}/share`, { on: true })).share_token; if (!it.share_token) { it.share_token = tok; qc.invalidateQueries({ queryKey: ['itinerary'] }) } return `${siteUrl()}/t/${tok}` }
      if (t.link === 'invoice' && invoice) return `${siteUrl()}/i/${invoice.token}`
      if (t.link === 'feedback' && (booking || lead)) { const f = await api.post<Feedback>('/feedback/link', { booking_id: booking?.id || null, lead_id: booking ? null : lead?.id || null, form_id: formsOf(settings.forms)[0].id }); qc.invalidateQueries({ queryKey: ['feedback'] }); return `${siteUrl()}/f/${f.token}` }
      if (t.link === 'website') return brand.domain.includes('.') ? `https://${brand.domain}` : ''
      if (t.link === 'whatsapp') { const n = phoneDigits(brand.whatsapp || me.phone || brand.phone); return n ? `https://wa.me/${n}` : '' }
      return ''
    }
    make().then((u) => on && setLink(u), (e) => on && oops(e)); return () => { on = false }
  }, [t, it, invoice, booking, lead, brand, me.phone, settings.forms, qc])
  if (!t) return null
  const words = emailIn(t, lang), facts = factsOf(a, it, me), cover = it && coverRef(it.doc), subject = own?.subject ?? fillEmail(words.subject, facts, true), text = own?.body ?? fillEmail(words.body, facts)
  const parts: EmailParts = { brand, origin: siteUrl(), facts, href: link || undefined, button: words.button, photo: t.photo && cover ? siteUrl() + mediaUrl(cover) : undefined }, html = emailHtml(subject, text, parts), plain = emailText(text, parts)
  const addrs = to.split(/[\s,;]+/).filter(Boolean), good = addrs.length > 0 && addrs.length < 6 && addrs.every((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)), leadId = lead?.id || booking?.lead_id || it?.lead_id
  const done = () => { for (const k of ['lead', 'leads', 'tasks', 'feedback', 'itinerary', 'itineraries']) qc.invalidateQueries({ queryKey: [k] }) }
  const draw = (k: string) => k === 'trip' ? makeTripPdf({ doc: it!.doc, brand, theme: it!.theme, ref: it!.ref, agent: { name: me.name, phone: me.phone } }) : k === 'invoice' ? makeInvoice({ inv: invoice!, brand }) : makeReceipt({ booking: booking!, payment: payment!, brand })
  const nameOf = (k: string) => `${k === 'trip' ? fileSafe(it!.doc.title || it!.doc.destination) : k === 'invoice' ? fileSafe(invoice!.number) : `Receipt-${brand.quote_prefix}-${booking!.ref}`}.pdf`
  const picked = files.filter((k) => kinds.some((x) => x[0] === k)), quoted = it && t.use === 'quote'
  /** Sent from the person's own mailbox, so all we can do is note it. */
  const note = async (how: string) => { try { if (quoted) { await api.post(`/itineraries/${it.id}/sent`, { channel: 'email' }); onSent?.() } else if (leadId) await api.post(`/leads/${leadId}/activities`, { type: 'email', body: `${subject}\n${how}` }); done() } catch (e) { oops(e) } }
  const send = async () => {
    setBusy('send')
    try {
      const out = await Promise.all(picked.map(async (k) => ({ name: nameOf(k), data: await b64(await draw(k)) })))
      if (out.reduce((n, f) => n + f.data.length, 0) > 5.4e6) throw new Error('The PDFs are too large for one email. Untick one, the button in the email still opens it.')
      await api.post('/mail/send', { brand_id: brand.id, lead_id: lead?.id || null, booking_id: booking?.id || null, itinerary_id: it?.id || null, to: addrs, subject, html, text: plain, label: t.name, files: out })
      if (quoted) { if (it.status === 'draft') await api.post(`/itineraries/${it.id}/sent`, { channel: 'email' }); onSent?.() }
      done(); toast(`Sent to ${addrs.join(', ')}`); onClose()
    } catch (e) { oops(e) } finally { setBusy('') }
  }
  const save = async () => { for (const k of picked) download(await draw(k), nameOf(k)) }
  const gmail = async () => { window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(addrs.join(','))}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(plain)}`, '_blank', 'noreferrer'); try { await save() } catch (e) { oops(e) } note('Written in Gmail') }
  const copy = async () => {
    setBusy('copy')
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]) } catch { await copyText(plain) }
    try { await save() } catch (e) { oops(e) }
    setBusy(''); toast('Design copied. Paste it into a new email.', 'ok', leadId ? { label: 'Mark as sent', run: () => note('Pasted into an email') } : undefined)
  }
  return (
    <Modal open size="xl" title="Write email" onClose={onClose} foot={<>{from ? <><Btn busy={busy === 'copy'} icon={<ClipboardCopy size={16} />} onClick={copy}>Copy design</Btn><Btn kind="p" busy={busy === 'send'} disabled={!good || !subject.trim() || !text.trim()} icon={<Send size={16} />} onClick={send}>Send email</Btn></> : <><a className="btn btn-s" href={`mailto:${addrs.map(encodeURIComponent).join(',')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(plain)}`} onClick={() => { save().catch(oops); note('Written in the email app') }}><Mail size={16} />Email app</a><Btn icon={<ExternalLink size={16} />} onClick={gmail}>Open in Gmail</Btn><Btn kind="p" busy={busy === 'copy'} icon={<ClipboardCopy size={16} />} onClick={copy}>Copy design</Btn></>}</>}>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] gap-6">
        <div className="grid gap-3.5 content-start">
          <div className="flex flex-wrap items-end gap-3"><Pick wrap="grow min-w-48" label="Template" value={t.id} onChange={(e) => setId(e.target.value)}>{list.map((x: EmailTemplate) => <option key={x.id} value={x.id}>{x.name}</option>)}</Pick><Seg label="Language" value={lang} onChange={(l) => { setLang(l); setOwn(null) }} items={[['en', 'English'], ['hinglish', 'Hinglish']]} /></div>
          <In label="To" type="text" inputMode="email" autoComplete="off" placeholder="guest@example.com" value={to} onChange={(e) => setTo(e.target.value)} hint={to && !good ? 'Check this address.' : from ? `Goes out from ${from}. Replies come to ${brand.email || me.email}.` : undefined} />
          <In label="Subject" value={subject} onChange={(e) => setOwn({ subject: e.target.value, body: text })} />
          <Area label="Message" rows={14} value={text} onChange={(e) => setOwn({ subject, body: e.target.value })} hint="Put **stars** around words to make them bold. Start a line with a dash for a list." />
          {own && <button type="button" className="link text-[14px] w-fit" onClick={() => setOwn(null)}>Undo my edits</button>}
          {t.link === 'trip' && !it && !itq.isFetching && <p className="text-[14px] text-ink2">No itinerary is linked, so the email goes without its button.</p>}
          {kinds.length > 0 && <fieldset><legend className="lab">Attach</legend>{kinds.map(([k, n]) => <label key={k} className="flex items-center gap-2.5 py-1"><input type="checkbox" className="accent-[#8a1f55] w-4 h-4" checked={files.includes(k)} onChange={(e) => setFiles(e.target.checked ? [...files, k] : files.filter((x) => x !== k))} /><Paperclip size={15} className="text-ink3" />{n}</label>)}</fieldset>}
          {!from && <p className="bg-gold-t rounded-xl p-3 text-[14.5px]">Copy design keeps the layout when you paste it into Gmail or Outlook. Open in Gmail fills in plain text. {picked.length > 0 && 'The PDF you ticked is saved for you to attach. '}An admin can switch on sending from here in Admin, Emails.</p>}
        </div>
        <Preview html={html} className="h-[62vh] min-h-96" />
      </div>
    </Modal>
  )
}
