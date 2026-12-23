import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { CircleCheckBig, ExternalLink, Star } from 'lucide-react'
import type { Brand } from '../../shared/types'
import type { FeedbackForm, Question } from '../../shared/feedback'
import { deep, mix } from '../../shared/color'
import { api, mediaUrl } from '../lib/api'
import { Art, Btn, ErrorCard, Skel } from '../ui/kit'

type Val = string | number | undefined
const WORDS = ['', 'Poor', 'Not great', 'Okay', 'Good', 'Excellent']
function Pill({ on, c, children, onClick }: { on: boolean; c: string; children: React.ReactNode; onClick: () => void }) { return <button type="button" role="radio" aria-checked={on} onClick={onClick} className="min-h-11 px-4 rounded-xl border font-medium transition-colors" style={on ? { background: c, borderColor: c, color: '#fff' } : { borderColor: mix(c, '#ffffff', 0.72), background: '#fff' }}>{children}</button> }
/** One question. Also used for the preview in the form editor. */
export function Ask({ q, v, set, c, bad }: { q: Question; v: Val; set: (v: Val) => void; c: string; bad?: boolean }) {
  const id = `q-${q.id}`, head = <span className="block font-medium text-[17px] leading-snug">{q.label}{q.required && <span className="text-ink3 font-normal text-[15px]"> (needed)</span>}</span>
  return <div className={bad ? 'bg-chili-t -mx-3 px-3 py-2 rounded-xl' : ''}>{q.kind === 'text' ? <label htmlFor={id}>{head}<textarea id={id} rows={3} maxLength={2000} className="field mt-2" value={v || ''} onChange={(e) => set(e.target.value)} /></label>
    : <div role="radiogroup" aria-labelledby={id}><span id={id}>{head}</span><div className="mt-2">
      {q.kind === 'stars' && <div className="flex items-center gap-1 flex-wrap">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={v === n} aria-label={`${n} of 5, ${WORDS[n]}`} onClick={() => set(n)} className="p-1.5 transition-transform hover:scale-110"><Star size={34} strokeWidth={1.6} style={n <= +(v || 0) ? { color: '#E39A12', fill: '#F2A21B' } : { color: '#cbb6a6', fill: 'transparent' }} /></button>)}<span className="text-ink2 ml-2">{WORDS[+(v || 0)]}</span></div>}
      {q.kind === 'scale' && <><div className="grid grid-cols-11 gap-1 sm:gap-1.5">{Array.from({ length: 11 }, (_, n) => <button key={n} type="button" role="radio" aria-checked={v === n} aria-label={`${n} of 10`} onClick={() => set(n)} className="h-11 rounded-lg border num font-[600]" style={v === n ? { background: c, borderColor: c, color: '#fff' } : { borderColor: mix(c, '#ffffff', 0.72), background: '#fff' }}>{n}</button>)}</div><div className="flex justify-between text-[14px] text-ink3 mt-1"><span>Not likely</span><span>Very likely</span></div></>}
      {q.kind === 'yesno' && <div className="flex gap-2">{['Yes', 'No'].map((x) => <Pill key={x} c={c} on={v === x} onClick={() => set(x)}>{x}</Pill>)}</div>}
      {q.kind === 'choice' && <div className="flex flex-wrap gap-2">{q.options.map((x) => <Pill key={x} c={c} on={v === x} onClick={() => set(x)}>{x}</Pill>)}</div>}</div></div>}</div>
}
type Data = { form: FeedbackForm; brand: Brand; name: string; open: boolean; done: boolean }
export default function FeedbackPage() {
  const { token } = useParams(), q = useQuery({ queryKey: ['public-feedback', token], queryFn: () => api.get<Data>(`/public/feedback/${token}`), refetchOnWindowFocus: false, staleTime: Infinity })
  const [a, setA] = useState<Record<string, Val>>({}), [who, setWho] = useState({ name: '', phone: '', website_url: '' }), [pub, setPub] = useState(false), [err, setErr] = useState(''), [bad, setBad] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(false)
  useEffect(() => { if (q.data) document.title = `${q.data.form.title} ${q.data.brand.name}` }, [q.data])
  if (q.isError) return <div className="px-4 py-16"><ErrorCard e={q.error} retry={() => q.refetch()} /></div>
  if (!q.data) return <div className="max-w-xl mx-auto p-6"><Skel n={3} h={140} /></div>
  const { form: f, brand: b, name, open } = q.data, c = deep(b.color), fin = done || q.data.done
  const send = async () => {
    const miss = f.questions.find((x) => x.required && (a[x.id] === undefined || a[x.id] === '')); setBad(miss?.id || ''); if (miss) { setErr(`Please answer “${miss.label}”.`); document.getElementById(`q-${miss.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return }
    if (open && !who.name.trim()) return setErr('Please add your name.')
    setErr(''); setBusy(true); try { await api.post(`/public/feedback/${token}`, { answers: a, publish: pub, ...who }); setDone(true); window.scrollTo(0, 0) } catch (e) { setErr(e instanceof Error ? e.message : 'Please try again.') } finally { setBusy(false) }
  }
  return (
    <div className="min-h-dvh text-[16px]" style={{ background: mix(b.color, '#fffaf4', 0.94) }}>
      <Art k={b.scene} className="w-full h-44 sm:h-56" />
      <main className="relative z-10 max-w-xl mx-auto px-4 -mt-16 pb-14"><div className="bg-white rounded-2xl shadow-pop p-5 sm:p-8">
        {b.logo_id ? <img src={mediaUrl(b.logo_id)} alt={b.name} className="h-10 max-w-52 object-contain mb-4" /> : <b className="head block text-[19px] mb-4" style={{ color: c }}>{b.name}</b>}
        {fin ? <div role="status"><CircleCheckBig size={38} style={{ color: c }} /><h1 className="mt-3 !text-[28px]">{f.thanks || 'Thank you.'}</h1>
          {f.review && b.review_url && <div className="mt-6 border-t border-line pt-5"><p className="mb-3">Would you share it on Google too? It helps other families choose.</p><a className="btn text-white" style={{ background: c }} href={b.review_url} target="_blank" rel="noreferrer">Write a Google review<ExternalLink size={16} /></a></div>}</div>
          : <form onSubmit={(e) => { e.preventDefault(); send() }} noValidate><h1 className="!text-[30px]">{f.title}</h1><p className="text-ink2 mt-1.5 text-[17px]">{name && `Hi ${name}. `}{f.intro}</p>
            <div className="grid gap-7 mt-7">{f.questions.map((x) => <Ask key={x.id} q={x} v={a[x.id]} c={c} bad={bad === x.id} set={(v) => { setA((o) => ({ ...o, [x.id]: v })); if (bad === x.id) setBad('') }} />)}
              {open && <div className="grid sm:grid-cols-2 gap-3"><label className="font-medium">Your name<input className="field mt-1.5" autoComplete="name" value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} /></label><label className="font-medium">Phone<input className="field mt-1.5" type="tel" autoComplete="tel" value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} /></label><input tabIndex={-1} aria-hidden autoComplete="off" name="website_url" className="hidden" value={who.website_url} onChange={(e) => setWho({ ...who, website_url: e.target.value })} /></div>}
              {f.consent && <label className="flex gap-3"><input type="checkbox" className="w-5 h-5 mt-0.5 shrink-0" style={{ accentColor: c }} checked={pub} onChange={(e) => setPub(e.target.checked)} /><span>{b.name} may show my words and first name on its website and social media.</span></label>}</div>
            {err && <p role="alert" className="text-chili mt-5">{err}</p>}<Btn type="submit" busy={busy} className="mt-6 w-full !h-12 !text-[17px] !text-white !border-0" style={{ background: c }}>Send feedback</Btn></form>}
      </div><p className="text-center text-ink2 text-[14px] mt-5">{[b.name, b.phone, b.domain].filter(Boolean).join(', ')}</p></main>
    </div>
  )
}
