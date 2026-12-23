import { useRef, useState, type ReactNode } from 'react'
import { addDays, fmtDate, num } from '../../shared/format'

const JAMUN = '#8A1F55', GOLD = '#D98A0B'
const nice = (m: number) => { if (m <= 4) return m <= 2 ? 2 : 4; const p = 10 ** Math.floor(Math.log10(m)); return (p === 1 ? [6, 8, 10] : [1, 2, 4, 6, 8, 10]).map((k) => k * p).find((x) => x >= m)! }

/** Enquiries and bookings over time, with a shared crosshair. Long ranges group by week. */
export function Trend({ from, to, leads, won }: { from: string; to: string; leads: { d: string; n: number }[]; won: { d: string; n: number }[] }) {
  const [at, setAt] = useState<number | null>(null), svg = useRef<SVGSVGElement>(null)
  const days: string[] = []; for (let d = from; d <= to && days.length < 800; d = addDays(d, 1)) days.push(d)
  const step = days.length > 62 ? 7 : 1, L = new Map(leads.map((x) => [x.d, x.n])), W = new Map(won.map((x) => [x.d, x.n]))
  const pts = Array.from({ length: Math.ceil(days.length / step) }, (_, i) => { const g = days.slice(i * step, i * step + step); return { d: g[0], a: g.reduce((s, x) => s + (L.get(x) || 0), 0), b: g.reduce((s, x) => s + (W.get(x) || 0), 0) } })
  const max = nice(Math.max(1, ...pts.map((p) => Math.max(p.a, p.b)))), w = 720, h = 210, l = 34, r = 10, t = 10, b = 26
  const x = (i: number) => l + (pts.length < 2 ? (w - l - r) / 2 : (i * (w - l - r)) / (pts.length - 1)), y = (n: number) => t + (h - t - b) * (1 - n / max)
  const path = (k: 'a' | 'b') => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p[k]).toFixed(1)}`).join(''), ticks = [0, max / 2, max], every = Math.max(1, Math.ceil(pts.length / 6)), p = at != null ? pts[at] : null
  const move = (cx: number) => { const q = svg.current!.getBoundingClientRect(); setAt(Math.max(0, Math.min(pts.length - 1, Math.round((((cx - q.left) / q.width) * w - l) / ((w - l - r) / Math.max(1, pts.length - 1)))))) }
  return (
    <div>
      <div className="flex gap-4 text-[14px] text-ink2 mb-1">{[[JAMUN, 'Enquiries'], [GOLD, 'Bookings']].map(([c, n]) => <span key={n} className="inline-flex items-center gap-1.5"><span className="w-3.5 h-[3px] rounded" style={{ background: c }} />{n}</span>)}{step > 1 && <span className="ml-auto text-ink3">by week</span>}</div>
      <div className="relative">
        <svg ref={svg} viewBox={`0 0 ${w} ${h}`} className="w-full h-auto touch-pan-y" role="img" tabIndex={0} aria-label={`Enquiries and bookings from ${fmtDate(from)} to ${fmtDate(to)}. Total ${pts.reduce((s, q) => s + q.a, 0)} enquiries, ${pts.reduce((s, q) => s + q.b, 0)} bookings.`} onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
          onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setAt((v) => Math.max(0, Math.min(pts.length - 1, (v ?? pts.length - 1) + (e.key === 'ArrowRight' ? 1 : -1)))) } }}>
          {ticks.map((n) => <g key={n}><line x1={l} x2={w - r} y1={y(n)} y2={y(n)} stroke="#EEE1D3" /><text x={l - 7} y={y(n) + 4} textAnchor="end" fontSize="12" fill="#7D6973">{num(n)}</text></g>)}
          {pts.map((q, i) => i % every === 0 && <text key={q.d} x={x(i)} y={h - 6} textAnchor={i === 0 ? 'start' : 'middle'} fontSize="12" fill="#7D6973">{fmtDate(q.d, { year: false })}</text>)}
          <path d={`${path('a')}L${x(pts.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z`} fill={JAMUN} opacity=".08" />
          <path d={path('a')} fill="none" stroke={JAMUN} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /><path d={path('b')} fill="none" stroke={GOLD} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {p && <g><line x1={x(at!)} x2={x(at!)} y1={t} y2={h - b} stroke="#64505A" strokeWidth="1" opacity=".5" /><circle cx={x(at!)} cy={y(p.a)} r="5" fill={JAMUN} stroke="#fff" strokeWidth="2" /><circle cx={x(at!)} cy={y(p.b)} r="5" fill={GOLD} stroke="#fff" strokeWidth="2" /></g>}
        </svg>
        {p && <div className="absolute top-0 pointer-events-none card shadow-pop px-3 py-2 text-[14px] whitespace-nowrap" style={{ left: `${(x(at!) / w) * 100}%`, transform: `translateX(${at! > pts.length / 2 ? 'calc(-100% - 12px)' : '12px'})` }}><b className="font-medium">{step > 1 ? `Week of ${fmtDate(p.d)}` : fmtDate(p.d, { weekday: true })}</b><br />{p.a} enquiries<br />{p.b} bookings</div>}
      </div>
    </div>
  )
}
/** Ranked rows with a bar; every value is printed, so nothing depends on hover. */
export function Bars({ rows, head }: { rows: { key: string; label: ReactNode; n: number; cells?: ReactNode[]; title?: string }[]; head: string[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n))
  if (!rows.length) return <p className="text-ink3 py-6 text-center">No data for these dates yet.</p>
  return (
    <div className="scroll-x"><table className="w-full"><thead><tr>{head.map((h, i) => <th key={h} className={`text-[13px] font-medium text-ink3 pb-1.5 whitespace-nowrap ${i === 0 ? 'text-left' : i === 1 ? 'text-left pl-3' : 'text-right pl-3'}`}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key} title={r.title} className="hover:bg-sand"><td className="py-1.5 pr-1 max-w-44 truncate">{r.label}</td><td className="py-1.5 pl-3 w-[45%] min-w-28"><div className="flex items-center gap-2"><span className="h-3.5 rounded-r-[4px]" style={{ width: `${(r.n / max) * 82}%`, minWidth: r.n ? 3 : 0, background: JAMUN }} /><span className="num text-[14px]">{num(r.n)}</span></div></td>{r.cells?.map((c, i) => <td key={i} className="py-1.5 pl-3 text-right num text-[14px] whitespace-nowrap">{c}</td>)}</tr>)}</tbody></table></div>
  )
}
