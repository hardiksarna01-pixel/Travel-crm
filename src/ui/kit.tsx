import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { createRoot } from 'react-dom/client'
import { Link } from 'react-router'
import { curDigits, curSign } from '../../shared/currency'
import { ArrowLeft, X, Loader2, Plus, Star } from 'lucide-react'
import { LEAD_STATES, STATE_LABEL, type Brand, type LeadState, type SceneKey } from '../../shared/types'
import { scene } from '../art/scenes'
import { focus } from '../../shared/photos'
import { mediaUrl } from '../lib/api'

type Kind = 'p' | 's' | 'g' | 'w' | 'd'
export function Btn({ kind = 's', sm, icon, busy, className = '', children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: Kind; sm?: boolean; icon?: ReactNode; busy?: boolean }) {
  return <button type="button" {...p} disabled={p.disabled || busy} className={`btn btn-${kind} ${sm ? 'btn-sm' : ''} ${children ? '' : 'btn-i'} ${className}`}>{busy ? <Loader2 size={17} className="animate-spin" /> : icon}{children}</button>
}
export function Field({ label, hint, children, className = '' }: { label: string; hint?: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId()
  return <div className={className}><label htmlFor={id} className="lab">{label}</label>{children(id)}{hint && <p className="text-[13px] text-ink3 mt-1">{hint}</p>}</div>
}
export function In({ label, hint, wrap, className = '', ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; wrap?: string }) { return <Field label={label} hint={hint} className={wrap}>{(id) => <input id={id} {...p} className={`field ${className}`} />}</Field> }
export function Area({ label, hint, wrap, className = '', ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string; wrap?: string }) { return <Field label={label} hint={hint} className={wrap}>{(id) => <textarea id={id} rows={3} {...p} className={`field ${className}`} />}</Field> }
export function Pick({ label, hint, wrap, children, className = '', ...p }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: string; wrap?: string }) { return <Field label={label} hint={hint} className={wrap}>{(id) => <select id={id} {...p} className={`field ${className}`}>{children}</select>}</Field> }
/** Box for an amount. Rupees are whole and grouped the Indian way; other currencies take small change too. */
export function Rupee({ label, value, onChange, wrap, hint, cur = 'INR', ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { label: string; value: number | null; onChange: (n: number) => void; wrap?: string; hint?: string; cur?: string }) {
  const dp = curDigits(cur), sign = curSign(cur).trim(), [typed, setTyped] = useState(''), num = (s: string) => +s || 0
  // Keeps "12." and "12.50" as typed until the box loses focus.
  const shown = typed && num(typed) === (value || 0) ? typed : value ? value.toLocaleString(cur === 'INR' ? 'en-IN' : 'en-US', { maximumFractionDigits: dp }) : ''
  const read = (s: string) => { if (!dp) return onChange(+s.replace(/\D/g, '').slice(0, 10) || 0); const t = (s.replace(/[^\d.]/g, '').match(new RegExp(`^\\d{0,10}(\\.\\d{0,${dp}})?`)) || [''])[0]; setTyped(t); onChange(num(t)) }
  return <Field label={label} className={wrap} hint={hint}>{(id) => <div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink3">{sign}</span><input id={id} inputMode={dp ? 'decimal' : 'numeric'} placeholder="0" {...p} className="field num" style={{ paddingLeft: 18 + sign.length * 9.5 }} value={shown} onBlur={() => setTyped('')} onChange={(e) => read(e.target.value)} /></div>}</Field>
}
export function Num({ value, onChange, min = 0, max = 999, label, wrap }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string; wrap?: string }) {
  const set = (n: number) => onChange(Math.min(max, Math.max(min, n)))
  return <Field label={label} className={wrap}>{(id) => (
    <div className="flex h-10 border border-line2 rounded-[10px] bg-card overflow-hidden focus-within:border-teal">
      <button type="button" aria-label={`Fewer: ${label}`} className="w-9 shrink-0 text-ink2 text-lg hover:bg-sand disabled:opacity-35" disabled={value <= min} onClick={() => set(value - 1)}>−</button>
      <input id={id} inputMode="numeric" className="num w-full min-w-0 text-center bg-transparent outline-none" value={value} onChange={(e) => set(+e.target.value.replace(/\D/g, '') || 0)} />
      <button type="button" aria-label={`More: ${label}`} className="w-9 shrink-0 text-ink2 text-lg hover:bg-sand disabled:opacity-35" disabled={value >= max} onClick={() => set(value + 1)}>+</button>
    </div>)}</Field>
}
export function Switch({ on, onChange, label, sub, disabled }: { on: boolean; onChange: (v: boolean) => void; label: ReactNode; sub?: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="w-full flex items-center justify-between gap-4 text-left py-1.5 disabled:opacity-60">
      <span><span className="block">{label}</span>{sub && <span className="block text-[13px] text-ink3 leading-snug">{sub}</span>}</span>
      <span className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 ${on ? 'bg-jamun' : 'bg-line2'}`}><span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : ''}`} /></span>
    </button>
  )
}
export function Seg<T extends string>({ value, onChange, items, label, full }: { value: T; onChange: (v: T) => void; items: [T, ReactNode][]; label: string; full?: boolean }) {
  return (
    <div role="group" aria-label={label} className={`inline-flex bg-[#f4e8dc] rounded-[11px] p-1 gap-0.5 ${full ? 'w-full' : ''}`}>
      {items.map(([k, t]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={`h-8 px-3 rounded-lg font-head font-[600] text-[14px] whitespace-nowrap inline-flex items-center justify-center gap-1.5 transition-colors ${full ? 'flex-1' : ''} ${value === k ? 'bg-card text-jamun shadow-soft' : 'text-ink2 hover:text-ink'}`}>{t}</button>)}
    </div>
  )
}

export function Modal({ open, onClose, title, children, foot, size = 'md', drawer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; foot?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl'; drawer?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(), close = useRef(onClose); close.current = onClose
  useEffect(() => { const d = ref.current; if (!d || !open) return; if (!d.open) d.showModal(); document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = ''; d.close() } }, [open])
  if (!open) return null
  const w = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-6xl' }[size]
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); close.current() }} onMouseDown={(e) => { if (e.target === ref.current) close.current() }}
      className={`p-0 bg-transparent w-full ${drawer ? 'drawer ml-auto mr-0 my-0 h-dvh max-h-dvh' : 'm-auto max-h-[94dvh] px-3'} ${w}`}>
      <div className={`bg-card shadow-pop flex flex-col ${drawer ? 'h-full sm:rounded-l-2xl' : 'rounded-2xl max-h-[94dvh]'}`}>
        <header className="flex items-center justify-between gap-3 pl-5 pr-3 py-3 border-b border-line"><h2 id={id}>{title}</h2><Btn kind="g" sm aria-label="Close" icon={<X size={19} />} onClick={onClose} /></header>
        <div className="p-5 overflow-y-auto grow">{children}</div>
        {foot && <footer className="px-5 py-3 border-t border-line flex flex-wrap justify-end gap-2 bg-sand rounded-b-2xl">{foot}</footer>}
      </div>
    </dialog>
  )
}
/** Promise-based confirm for actions that cannot be undone. */
export function confirmBox(title: string, text: string, yes = 'Delete', kind: Kind = 'd') {
  return new Promise<boolean>((ok) => {
    const el = document.createElement('div'); document.body.append(el); const root = createRoot(el), done = (v: boolean) => { root.unmount(); el.remove(); ok(v) }
    root.render(<Modal open size="sm" title={title} onClose={() => done(false)} foot={<><Btn onClick={() => done(false)}>Cancel</Btn><Btn kind={kind} onClick={() => done(true)}>{yes}</Btn></>}><p className="text-ink2">{text}</p></Modal>)
  })
}

let gid = 0
export function Art({ k, className = '', pos = 'xMidYMid' }: { k: SceneKey; className?: string; pos?: string }) {
  const [id] = useState(() => `g${++gid}`), s = scene(k)
  return (
    <svg viewBox="0 0 1200 800" preserveAspectRatio={`${pos} slice`} className={`block ${className}`} aria-hidden="true">
      <defs>{s.grads.map((g) => <linearGradient key={g.id} id={id + g.id} x1="0" y1="0" x2="0" y2="1">{g.stops.map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}</linearGradient>)}</defs>
      {s.nodes.map((n, i) => n.t === 'c' ? <circle key={i} cx={n.x} cy={n.y} r={n.r} fill={n.f} opacity={n.o} /> : <path key={i} d={n.d} fill={n.f ? n.f.replace('url(#', `url(#${id}`) : 'none'} stroke={n.s} strokeWidth={n.w} strokeLinecap="round" opacity={n.o} />)}
    </svg>
  )
}
export const Cover = ({ k, media, className = '', small }: { k: SceneKey; media?: string | null; className?: string; small?: boolean }) => media ? <img src={mediaUrl(media, small)} alt="" loading="lazy" className={`object-cover ${className}`} style={{ objectPosition: focus(media) }} /> : <Art k={k} className={className} />

/** Luggage tag in the website's own colours: the quickest way to tell 20 sites apart. */
export function Tag({ b, full, sm }: { b?: Brand; full?: boolean; sm?: boolean }) {
  if (!b) return null
  const initials = b.name.split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w)).map((w) => w[0]).join('').slice(0, 2).toUpperCase(), code = initials.length > 1 ? initials : (b.quote_prefix || initials).slice(0, 3)
  const t = <span title={b.name} className="inline-flex items-center gap-1 pl-1.5 pr-2 font-head font-[700] text-white shrink-0" style={{ minWidth: sm ? 34 : 39, background: b.color, height: sm ? 18 : 22, fontSize: sm ? 11 : 12, clipPath: 'polygon(7px 0,100% 0,100% 100%,7px 100%,0 70%,0 30%)' }}><span className="w-[5px] h-[5px] rounded-full bg-white/90" />{code}</span>
  return full ? <span className="inline-flex items-center gap-2 min-w-0">{t}<span className="truncate">{b.name}</span></span> : t
}
const TONES = ['#F9D9E4', '#FFE4B8', '#CFEAE5', '#DDEBCB', '#E5DBF0', '#FBD8C6']
export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const h = [...name].reduce((a, c) => a + c.charCodeAt(0), 0)
  return <span aria-hidden className="inline-grid place-items-center rounded-full font-head font-[650] text-ink shrink-0" style={{ width: size, height: size, fontSize: size * .4, background: name === 'Unassigned' ? '#F1E6DB' : TONES[h % TONES.length] }}>{name === 'Unassigned' ? '–' : name.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}</span>
}
const STAGE_STYLE: Record<string, string> = { new: 'bg-gold-t text-gold2', contacted: 'bg-[#e8eff8] text-[#285480]', quoted: 'bg-[#f1e9fa] text-[#65408f]', negotiation: 'bg-teal-t text-teal', won: 'bg-leaf-t text-leaf', lost: 'bg-[#f1ebe6] text-ink2' }
export const StageChip = ({ s, label }: { s: string; label: string }) => <span className={`chip ${STAGE_STYLE[s] || STAGE_STYLE.lost}`}>{label}</span>
export const STAGE_DOT: Record<string, string> = { new: '#F2A21B', contacted: '#4C7FB5', quoted: '#8B62BD', negotiation: '#0B7A75', won: '#2B8A50', lost: '#A3938A' }
const STATE_STYLE: Record<LeadState, string> = { new: 'bg-[#e8eff8] text-[#285480]', hot: 'bg-chili-t text-chili', warm: 'bg-gold-t text-gold2', cold: 'bg-[#eef2f5] text-[#4a6075]', about: 'bg-jamun-t text-jamun', part: 'bg-teal-t text-teal', paid: 'bg-leaf-t text-leaf', lost: 'bg-[#f1ebe6] text-ink2' }
export const StateChip = ({ s = 'warm' }: { s?: LeadState }) => <span className={`chip whitespace-nowrap ${STATE_STYLE[s]}`} title={LEAD_STATES.find(([k]) => k === s)?.[2]}>{STATE_LABEL[s]}</span>
/** Hotel stars, or a guest's rating when `of` is given: the missing ones are drawn pale. */
export const Stars = ({ n, of = n }: { n: number; of?: number }) => n ? <span className="inline-flex text-gold shrink-0" role="img" aria-label={of > n ? `${n} of ${of} stars` : `${n} star`}>{Array.from({ length: of }, (_, i) => <Star key={i} size={13} fill="currentColor" strokeWidth={0} className={i < n ? '' : 'text-[#ead9c8]'} />)}</span> : null

export function Empty({ art = 'voyage', title, text, action }: { art?: SceneKey; title: string; text: string; action?: ReactNode }) {
  return <div className="card overflow-hidden max-w-lg mx-auto text-center my-6"><Art k={art} className="w-full h-40" /><div className="p-6"><h3 className="text-[18px]">{title}</h3><p className="text-ink2 mt-1 mb-4 text-pretty">{text}</p>{action}</div></div>
}
export const Skel = ({ n = 4, h = 72 }: { n?: number; h?: number }) => <div className="grid gap-3" aria-label="Loading">{Array.from({ length: n }, (_, i) => <div key={i} className="skel" style={{ height: h }} />)}</div>
export function Page({ title, sub, actions, back, children }: { back?: [string, string]; title: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return <div className="px-4 md:px-7 py-5 max-w-[1500px] mx-auto"><header className="flex flex-wrap items-end justify-between gap-3 mb-5"><div className="min-w-0">{back && <Link to={back[0]} className="link text-[14px] inline-flex items-center gap-1 mb-2"><ArrowLeft size={15} />{back[1]}</Link>}<h1>{title}</h1>{sub && <p className="text-ink2 mt-0.5">{sub}</p>}</div>{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</header>{children}</div>
}
export function ErrorCard({ e, retry }: { e: unknown; retry?: () => void }) { return <div className="card p-6 text-center max-w-md mx-auto my-8"><h3>This page could not load</h3><p className="text-ink2 my-2">{e instanceof Error ? e.message : 'Please try again.'}</p>{retry && <Btn onClick={retry}>Try again</Btn>}</div> }

/** Editable list of short lines: inclusions, highlights and so on. Paste several lines to add several items. */
export function LineList({ items, onChange, add, label }: { items: string[]; onChange: (v: string[]) => void; add: string; label: string }) {
  const box = useRef<HTMLDivElement>(null), focus = useRef(-1)
  useEffect(() => { if (focus.current >= 0) { box.current?.querySelectorAll('input')[focus.current]?.focus(); focus.current = -1 } })
  const put = (i: number, v: string[]) => onChange([...items.slice(0, i), ...v, ...items.slice(i + 1)])
  return (
    <div ref={box} className="grid gap-1.5" role="group" aria-label={label}>
      {items.map((x, i) => (
        <div key={i} className="flex items-center gap-1 group">
          <input aria-label={`${label} ${i + 1}`} className="field field-sm" value={x} onChange={(e) => put(i, [e.target.value])}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); focus.current = i + 1; put(i, [x, '']) } if (e.key === 'Backspace' && !x && items.length > 1) { e.preventDefault(); focus.current = Math.max(0, i - 1); put(i, []) } }}
            onPaste={(e) => { const l = e.clipboardData.getData('text').split(/\r?\n/).map((s) => s.replace(/^[\s•\-*✅❌✔]+/, '').trim()).filter(Boolean); if (l.length > 1) { e.preventDefault(); put(i, [...(x ? [x] : []), ...l]) } }} />
          <Btn kind="g" sm aria-label={`Remove ${label} ${i + 1}`} icon={<X size={15} />} onClick={() => put(i, [])} className="opacity-60 hover:opacity-100" />
        </div>
      ))}
      <button type="button" className="link text-[14px] inline-flex items-center gap-1 w-fit" onClick={() => { focus.current = items.length; onChange([...items, '']) }}><Plus size={15} />{add}</button>
    </div>
  )
}
