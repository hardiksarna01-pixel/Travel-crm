import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Copy, ExternalLink, FileDown, Link2, Mail, MessageCircle, Share2 } from 'lucide-react'
import type { Brand, Itinerary, ItineraryDoc, Lead, ThemeKey } from '../../shared/types'
import { phoneDigits } from '../../shared/format'
import { waFormats, waItinerary, type WaFormat, type WaLang } from '../../shared/whatsapp'
import { api, copyText, download, fileSafe } from '../lib/api'
import { oops, toast, useApp } from '../lib/app'
import { makeTripPdf } from '../lib/pdf'
import { EmailBox } from './EmailBox'
import { Btn, In, Modal, Seg, Switch } from './kit'
import { siteUrl } from '../lib/site'

/** WhatsApp's own markup, shown the way the guest will see it. */
function Bubble({ text }: { text: string }) {
  const parts = text.split(/(\*[^*\n]+\*|_[^_\n]+_|https?:\/\/\S+)/g)
  return <div className="bg-[#e9f6dd] rounded-xl rounded-tr-sm p-3 text-[14.5px] leading-snug whitespace-pre-wrap break-words shadow-soft max-w-[340px] ml-auto">{parts.map((p, i) => /^\*.+\*$/.test(p) ? <b key={i} className="font-semibold">{p.slice(1, -1)}</b> : /^_.+_$/.test(p) ? <i key={i}>{p.slice(1, -1)}</i> : /^https?:/.test(p) ? <span key={i} className="text-[#1768a6] underline">{p}</span> : p)}</div>
}
export function SendBox({ it, doc, brand, theme, phone: phone0, lead, onClose, onSent, onShare }: { lead?: Lead; it: Itinerary; doc: ItineraryDoc; brand: Brand; theme: ThemeKey; phone: string; onClose: () => void; onSent: () => void; onShare: (t: string | null) => void }) {
  const { me } = useApp(), qc = useQueryClient(), [fmt, setFmt] = useState<WaFormat>('teaser'), [lang, setLang] = useState<WaLang>(() => (localStorage.getItem('crm.lang') as WaLang) || 'en'), [emoji, setEmoji] = useState(() => localStorage.getItem('crm.emoji') !== '0'), [link, setLink] = useState(!!it.share_token), [phone, setPhone] = useState(phone0), [edited, setEdited] = useState<string | null>(null), [busy, setBusy] = useState(''), [mail, setMail] = useState<Itinerary | null>(null)
  const url = it.share_token ? `${siteUrl()}/t/${it.share_token}` : ''
  const auto = useMemo(() => waItinerary(doc, brand, fmt, { lang, emoji, link: link ? url : undefined, agent: me.name }), [doc, brand, fmt, lang, emoji, link, url, me.name]), text = edited ?? auto
  useEffect(() => { setEdited(null) }, [fmt, lang, emoji, link])
  const sent = async (channel: string) => { try { await api.post(`/itineraries/${it.id}/sent`, { channel }); for (const k of ['lead', 'leads', 'tasks']) qc.invalidateQueries({ queryKey: [k] }); onSent() } catch (e) { oops(e) } }
  const share = async (on: boolean) => { try { const r = await api.post<{ share_token: string | null }>(`/itineraries/${it.id}/share`, { on }); onShare(r.share_token); setLink(on) } catch (e) { oops(e) } }
  const makePdf = () => makeTripPdf({ doc, brand, theme, ref: it.ref, agent: { name: me.name, phone: me.phone } })
  const name = `${fileSafe([doc.title || doc.destination, doc.customer].filter(Boolean).join(' '))}.pdf`
  const sharePdf = async () => { setBusy('pdf'); try { const b = await makePdf(), f = new File([b], name, { type: 'application/pdf' }); if (navigator.canShare?.({ files: [f] })) { await copyText(text); await navigator.share({ files: [f], title: doc.title }); sent('PDF') } else { download(b, name); toast('PDF saved. Attach it in the chat.', 'info'); sent('PDF') } } catch (e) { if ((e as Error).name !== 'AbortError') oops(e) } finally { setBusy('') } }
  const wa = phoneDigits(phone)
  if (mail) return <EmailBox brand={brand} lead={lead} it={mail} start="quote" onClose={() => { if (mail.share_token && !it.share_token) onShare(mail.share_token); if (it.status === 'draft') qc.invalidateQueries({ queryKey: ['itineraries'] }); setMail(null) }} onSent={onSent} />
  return (
    <Modal open size="xl" title="Send to guest" onClose={onClose}>
      <div className="grid lg:grid-cols-[270px_minmax(0,1fr)_360px] gap-6">
        <div className="grid gap-4 content-start">
          <div role="radiogroup" aria-label="Message" className="grid gap-1.5">{waFormats(it.doc).map((f) => <button key={f.key} type="button" role="radio" aria-checked={fmt === f.key} onClick={() => setFmt(f.key)} className={`text-left rounded-xl border px-3 py-2 transition-colors ${fmt === f.key ? 'border-jamun bg-jamun-t' : 'border-line hover:border-line2'}`}><b className="font-head font-[650] block">{f.name}</b><span className="text-[13.5px] text-ink2">{f.blurb}</span></button>)}</div>
          <Seg full label="Language" value={lang} onChange={(v) => { setLang(v); localStorage.setItem('crm.lang', v) }} items={[['en', 'English'], ['hinglish', 'Hinglish']]} />
          <Switch label="Use emoji" on={emoji} onChange={(v) => { setEmoji(v); localStorage.setItem('crm.emoji', v ? '1' : '0') }} />
          <Switch label="Add guest link" sub="Opens the itinerary as a web page. You see when it is opened, and the guest can accept or ask for changes." on={link} onChange={(v) => (v && !it.share_token ? share(true) : setLink(v))} />
        </div>
        <div><label className="lab" htmlFor="wa-text">Message, edit as you like</label><textarea id="wa-text" className="field !text-[14.5px]" rows={17} value={text} onChange={(e) => setEdited(e.target.value)} /><div className="flex justify-between text-[13.5px] text-ink3 mt-1"><span>{text.length} characters</span>{edited !== null && <button type="button" className="link" onClick={() => setEdited(null)}>Undo my edits</button>}</div></div>
        <div className="grid gap-4 content-start"><div className="rounded-xl bg-[#f3ead9] p-4 max-h-80 overflow-y-auto max-lg:hidden"><Bubble text={text} /></div>
          <In label="Guest’s WhatsApp number" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} hint={phone && wa.length < 11 ? 'Check this number. It looks short.' : undefined} />
          <a className={`btn btn-w ${wa ? '' : 'opacity-50 pointer-events-none'}`} aria-disabled={!wa} href={`https://wa.me/${wa}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" onClick={() => sent('WhatsApp')}><MessageCircle size={18} />Open in WhatsApp</a>
          <div className="grid grid-cols-2 gap-2"><Btn icon={<Copy size={16} />} onClick={async () => { await copyText(text); toast('Message copied', 'ok', it.status === 'draft' ? { label: 'Mark as sent', run: () => sent('WhatsApp') } : undefined) }}>Copy text</Btn><Btn busy={busy === 'pdf'} icon={'share' in navigator ? <Share2 size={16} /> : <FileDown size={16} />} onClick={sharePdf}>{'share' in navigator ? 'Share PDF' : 'Save PDF'}</Btn><Btn className="col-span-2" icon={<Mail size={16} />} onClick={() => setMail({ ...it, doc, theme })}>Write email</Btn></div>
          {it.share_token && <div className="border-t border-line pt-3"><div className="flex items-center gap-2"><Link2 size={16} className="text-ink3 shrink-0" /><span className="truncate text-[14px] text-ink2">{url}</span></div><div className="flex gap-3 mt-1.5 text-[14px]"><button type="button" className="link" onClick={async () => { await copyText(url); toast('Link copied') }}>Copy link</button><a className="link inline-flex items-center gap-1" href={`/t/${it.share_token}`} target="_blank" rel="noreferrer">Open<ExternalLink size={13} /></a><button type="button" className="text-chili font-medium" onClick={() => share(false)}>Turn off</button></div></div>}
        </div>
      </div>
    </Modal>
  )
}
