import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Brand, Me, Permission, Role, Settings, User } from '../../shared/types'
import { payFor } from '../../shared/pay'
import { api } from './api'

export interface Boot { me: Me; users: Pick<User, 'id' | 'name' | 'role' | 'active' | 'all_brands' | 'brand_ids'>[]; brands: Brand[]; roles: Role[]; settings: Settings; ai: boolean; sample: boolean; /** Sending address for each website that can send email. */ mail: Record<string, string>; /** Main address of the live site, empty on previews and on a developer’s computer. */ site: string }
interface Ctx extends Boot { can: (p: Permission) => boolean; brandId: string; setBrandId: (id: string) => void; brand: (id?: string | null) => Brand | undefined; userName: (id?: string | null) => string; reload: () => Promise<unknown> }
const C = createContext<Ctx>(null!)
export const useApp = () => useContext(C)

export function AppProvider({ boot, children }: { boot: Boot; children: ReactNode }) {
  const qc = useQueryClient()
  const [brandId, setB] = useState(() => { const v = localStorage.getItem('crm.brand') || ''; return boot.brands.some((b) => b.id === v) ? v : '' })
  const setBrandId = useCallback((id: string) => { localStorage.setItem('crm.brand', id); setB(id) }, [])
  const brands = useMemo(() => boot.brands.map((b) => ({ ...b, pay: payFor(boot.settings.pay, b.pay_ids) })), [boot])
  const v = useMemo<Ctx>(() => ({
    ...boot, brands, brandId, setBrandId, can: (p) => boot.me.permissions.includes(p), brand: (id) => brands.find((b) => b.id === id),
    userName: (id) => (id ? boot.users.find((u) => u.id === id)?.name || 'Former user' : 'Unassigned'), reload: () => qc.invalidateQueries({ queryKey: ['boot'] }),
  }), [boot, brands, brandId, setBrandId, qc])
  return <C.Provider value={v}>{children}</C.Provider>
}

/* ---------- toasts ---------- */
type Toast = { id: number; text: string; kind: 'ok' | 'bad' | 'info'; action?: { label: string; run: () => void } }
let push: (t: Omit<Toast, 'id'>) => void = () => {}
export const toast = (text: string, kind: Toast['kind'] = 'ok', action?: Toast['action']) => push({ text, kind, action })
export const oops = (e: unknown) => toast(e instanceof Error ? e.message : 'Something went wrong.', 'bad')
export function Toasts() {
  const [list, set] = useState<Toast[]>([]), n = useRef(0)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { push = (t) => { const id = ++n.current; set((l) => [...l.slice(-2), { ...t, id }]); setTimeout(() => set((l) => l.filter((x) => x.id !== id)), t.action ? 9000 : t.kind === 'bad' ? 7000 : 3500) } }, [])
  // A popover sits above open dialogs, which use the browser's top layer.
  useEffect(() => { const b = box.current; if (!b) return; if (b.matches(':popover-open')) b.hidePopover(); if (list.length) b.showPopover() }, [list])
  return (
    <div ref={box} popover="manual" aria-live="polite" className="fixed inset-auto bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 bg-transparent border-0 p-0 m-0 w-max max-w-[92vw] overflow-visible">
      <div className="flex flex-col gap-2 items-center">
        {list.map((t) => (
          <div key={t.id} className={`flex items-center gap-3 rounded-xl px-4 py-2.5 shadow-pop border text-[15px] font-medium bg-card ${t.kind === 'bad' ? 'border-chili/40 text-chili' : t.kind === 'info' ? 'border-gold/60 text-ink' : 'border-leaf/40 text-leaf'}`}>
            <span className={`w-2 h-2 rounded-full shrink-0 ${t.kind === 'bad' ? 'bg-chili' : t.kind === 'info' ? 'bg-gold' : 'bg-leaf'}`} />{t.text}
            {t.action && <button className="link shrink-0" onClick={() => { t.action!.run(); set((l) => l.filter((x) => x.id !== t.id)) }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------- live updates ---------- */
export interface Pulse { now: string; overdue: number; /** Open leads nobody can work on, by website. Empty for people who only see their own leads. */ unassigned?: { brand_id: string; n: number }[]; events: { id: string; type: string; body: string; created_at: string; lead_id: string; name: string; destination: string; brand_id: string }[] }
const SINCE = new Date(Date.now() - 48 * 3600e3).toISOString(), PULSE = { queryKey: ['pulse'], queryFn: () => api.get<Pulse>(`/pulse?since=${SINCE}`) }
/** Open leads nobody can work on, on the website picked in the menu. Reads what the menu already loaded. */
export function useUnassigned() { const { brandId } = useApp(), q = useQuery({ ...PULSE, enabled: false }); return (q.data?.unassigned || []).reduce((s, x) => s + (!brandId || x.brand_id === brandId ? x.n : 0), 0) }
export function usePulse() {
  const seen = useRef<Set<string> | null>(null), qc = useQueryClient()
  const q = useQuery({ ...PULSE, refetchInterval: 30000 })
  useEffect(() => {
    if (!q.data) return
    const fresh = seen.current ? q.data.events.filter((e) => !seen.current!.has(e.id)) : []
    seen.current = new Set(q.data.events.map((e) => e.id))
    if (fresh.length) { qc.invalidateQueries({ queryKey: ['leads'] }); qc.invalidateQueries({ queryKey: ['lead'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); const e = fresh[0]; toast(fresh.length > 1 ? `${fresh.length} new updates from guests` : `${e.name}: ${EVENT[e.type] || 'new activity'}`, 'info') }
  }, [q.data, qc])
  return q.data
}
export const EVENT: Record<string, string> = { created: 'new enquiry', reenquiry: 'enquired again', viewed: 'opened their itinerary', accepted: 'accepted the quote', change_request: 'asked for changes', feedback: 'gave feedback' }

export function useDebounced<T>(v: T, ms = 250) { const [d, set] = useState(v); useEffect(() => { const t = setTimeout(() => set(v), ms); return () => clearTimeout(t) }, [v, ms]); return d }
export function ago(d?: string | null) {
  if (!d) return ''
  const s = (Date.now() - +new Date(d)) / 1000, a = Math.abs(s), f = (n: number, u: string) => (s < 0 ? `in ${n}${u}` : `${n}${u} ago`)
  if (a < 60) return s < 0 ? 'now' : 'just now'
  if (a < 3600) return f(Math.round(a / 60), ' min')
  if (a < 86400) return f(Math.round(a / 3600), ' hr')
  if (a < 86400 * 30) { const n = Math.round(a / 86400); return f(n, n === 1 ? ' day' : ' days') }
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}
export const clock = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
/** A later time: some hours from now, or a clock hour some days ahead. */
export const soon = (h: number, day = 0) => { const d = new Date(); if (day) { d.setDate(d.getDate() + day); d.setHours(h, 0, 0, 0) } else d.setHours(d.getHours() + h); return d }
