import type { ReactElement } from 'react'
import { Circle, Page, Path, Svg, Text, View } from '@react-pdf/renderer'
import { fmtDate, money } from '../../shared/format'
import { Cards, Cover, DayPic, Dot, F, Foot, Logo, mix, pageNo, Pic, Rest, Section, Tick, type DayX, type K, type X } from './base'

const W = 595.28, H = 841.89
const from = (x: X) => Math.min(...x.options.map((o) => o.p.total).filter((n) => n > 0))
const facts = (x: X): [string, string][] => ([[x.solo ? 'Departures' : 'Travel dates', x.when || (x.doc.kind === 'visa' ? '' : 'Flexible')], ['Duration', x.dur], [x.solo ? 'Group size' : 'Guests', x.guests], ['Quote', x.ref], ['Valid until', fmtDate(x.doc.valid_till)]] as [string, string][]).filter(([, v]) => v)
const extra = (d: DayX) => [d.transfer && `Transfer: ${d.transfer}`, d.meals && `Meals: ${d.meals}`, d.stay && `Overnight in ${d.stay}`].filter(Boolean) as string[]

/* ============ Essential (basic): one tidy sheet, price first ============ */
function essential(x: X) {
  const k: K = { ink: '#2A1C22', soft: '#66555D', line: '#E8DDD2', tint: mix(x.brand.color, '#ffffff', 0.91), main: x.main, accent: x.accent, panel: '#FFFFFF', head: { fontFamily: F('Anek'), fontWeight: 700 }, radius: 7, gap: 16, H: ({ children }) => <Text minPresenceAhead={60} style={{ fontFamily: F('Anek'), fontWeight: 700, fontSize: 14, color: x.main, marginBottom: 5 }}>{children}</Text> }
  const w = W - 72
  return [<Page key="e" size="A4" style={{ paddingHorizontal: 36, paddingTop: 30, paddingBottom: 48, fontFamily: 'Hind', fontSize: 9.5, color: k.ink, backgroundColor: '#FFFFFF' }}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 9, borderBottomWidth: 2, borderColor: x.brand.color, marginBottom: 14 }}><Logo x={x} size={18} /><Text style={{ fontSize: 9, color: k.soft }}>{[x.brand.phone, x.brand.email, x.brand.domain].filter(Boolean).join('   ')}</Text></View>
    <View style={{ borderRadius: 9, overflow: 'hidden', marginBottom: 12 }}><Cover x={x} w={w} h={128} py={0.7} /></View>
    <View style={{ flexDirection: 'row', gap: 22 }}>
      <View style={{ flex: 1 }}><Text style={{ ...k.head, fontSize: 23, lineHeight: 1.12 }}>{x.doc.title || x.doc.destination}</Text>{!!x.doc.customer && <Text style={{ fontSize: 10.5, marginTop: 4 }}>Prepared for {x.doc.customer}</Text>}{!!x.doc.intro && <Text style={{ fontSize: 9.5, color: k.soft, lineHeight: 1.45, marginTop: 5 }}>{x.doc.intro}</Text>}</View>
      <View style={{ width: 188, backgroundColor: k.tint, borderRadius: 8, padding: 11 }}>{facts(x).map(([a, b]) => <View key={a} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginBottom: 3 }}><Text style={{ fontSize: 8.5, color: k.soft }}>{a}</Text><Text style={{ fontSize: 8.5, fontWeight: 600, textAlign: 'right', flex: 1 }}>{b}</Text></View>)}
        {x.priced && <View style={{ borderTopWidth: 0.8, borderColor: mix(x.main, '#ffffff', 0.7), marginTop: 4, paddingTop: 6 }}><Text style={{ fontSize: 8.5, color: k.soft }}>{x.multi ? 'From' : 'Price'}{x.solo ? ', per person' : ''}</Text><Text style={{ ...k.head, fontSize: 20, color: x.main, lineHeight: 1.2 }}>{money(from(x), x.doc.currency)}</Text></View>}</View>
    </View>
    {!!x.doc.highlights.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 }}>{x.doc.highlights.map((h, i) => <View key={i} style={{ width: '50%', flexDirection: 'row', gap: 5, marginBottom: 2.5, paddingRight: 8 }}><View style={{ marginTop: 3 }}><Tick c={x.main} /></View><Text style={{ flex: 1 }}>{h}</Text></View>)}</View>}
    {!!x.days.length && <Section k={k} title="Day by day" items={x.days.map((d) => (
      <View key={d.n} wrap={false} style={{ flexDirection: 'row', gap: 12, paddingVertical: 8, borderTopWidth: 0.8, borderColor: k.line }}>
        <View style={{ width: 58 }}><Text style={{ ...k.head, fontSize: 12, color: x.main }}>Day {d.n}</Text><Text style={{ fontSize: 8, color: k.soft }}>{d.date}</Text></View>
        <View style={{ flex: 1 }}><Text style={{ ...k.head, fontWeight: 600, fontSize: 11.5 }}>{d.title}</Text>{!!d.text && <Text style={{ fontSize: 9.5, color: k.soft, lineHeight: 1.42, marginTop: 2 }}>{d.text}</Text>}
          {!!d.activities.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 3, columnGap: 10 }}>{d.activities.map((a, i) => <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Dot c={x.accent} /><Text style={{ fontSize: 9 }}>{a}</Text></View>)}</View>}
          {!!extra(d).length && <Text style={{ fontSize: 8.5, color: x.main, marginTop: 2.5 }}>{extra(d).join('   ')}</Text>}<Cards x={x} d={d} w={w - 70 - (d.media ? 130 : 0)} n={4} k={k} gap={6} /></View>
        {d.media && <View style={{ borderRadius: 6, overflow: 'hidden', width: 118, height: 84 }}><Pic x={x} media={d.media} k={d.scene} w={118} h={84} /></View>}
      </View>))} />}
    <Rest x={x} k={k} /><Foot x={x} c={k.soft} line={k.line} inset={36} />
  </Page>]
}

/* ============ Postcard (basic): bright cards, stamps and handwriting ============ */
function stampPath(w: number, h: number, r: number) {
  const nx = Math.round(w / (r * 3.2)), ny = Math.round(h / (r * 3.2)), sx = w / nx, sy = h / ny, g = (s: number) => (s - 2 * r) / 2; let d = 'M0 0'
  for (let i = 0; i < nx; i++) d += `h${g(sx)}a${r} ${r} 0 0 0 ${2 * r} 0h${g(sx)}`
  for (let i = 0; i < ny; i++) d += `v${g(sy)}a${r} ${r} 0 0 0 0 ${2 * r}v${g(sy)}`
  for (let i = 0; i < nx; i++) d += `h${-g(sx)}a${r} ${r} 0 0 0 ${-2 * r} 0h${-g(sx)}`
  for (let i = 0; i < ny; i++) d += `v${-g(sy)}a${r} ${r} 0 0 0 0 ${-2 * r}v${-g(sy)}`
  return d + 'Z'
}
function postcard(x: X) {
  const paper = '#FFF7E8', soft = '#6E5A50', PAL = [['#FFE1D2', '#A93E1E'], ['#D9EFE8', '#0B655F'], ['#FFEBB8', '#83560A'], ['#F8DBE7', '#8A1F55']]
  const k: K = { ink: '#33211F', soft, line: '#F0DFC8', tint: '#FFE9BD', main: x.main, accent: x.accent, panel: '#FFFFFF', head: { fontFamily: F('Baloo'), fontWeight: 800 }, radius: 13, gap: 18, H: ({ children }) => <View minPresenceAhead={60} style={{ marginBottom: 4 }}><Text style={{ fontFamily: F('Baloo'), fontWeight: 800, fontSize: 17, color: x.main, lineHeight: 1.3 }}>{children}</Text><Svg width={64} height={6} viewBox="0 0 64 6"><Path d="M1 4Q8 0 16 3T32 3T48 3T63 3" stroke={x.accent} strokeWidth={2} fill="none" /></Svg></View> }
  const w = W - 76, sw = 86, sh = 104
  return [<Page key="p" size="A4" style={{ paddingHorizontal: 38, paddingTop: 32, paddingBottom: 50, fontFamily: 'Hind', fontSize: 9.8, color: k.ink, backgroundColor: paper }}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}><Logo x={x} font="Baloo" weight={800} size={18} h={30} /><Text style={{ fontFamily: F('Kalam'), fontSize: 12, color: soft }}>{x.ref}</Text></View>
    <View style={{ height: 292 }}>
      <View style={{ position: 'absolute', left: 6, top: 8, width: w - 12, height: 272, backgroundColor: mix(x.accent, paper, 0.45), borderRadius: 6, transform: 'rotate(1.4deg)' }} />
      <View style={{ position: 'absolute', left: 0, top: 4, width: w, height: 276, backgroundColor: '#FFFFFF', padding: 10, borderRadius: 5, transform: 'rotate(-0.8deg)' }}><Cover x={x} w={w - 20} h={256} /></View>
      <View style={{ position: 'absolute', right: 22, top: 20, width: sw, height: sh, transform: 'rotate(3deg)' }}><Svg width={sw} height={sh} viewBox={`0 0 ${sw} ${sh}`} style={{ position: 'absolute' }}><Path d={stampPath(sw, sh, 2.8)} fill="#FFFDF6" /></Svg>
        <View style={{ margin: 8, flexGrow: 1, backgroundColor: x.main, alignItems: 'center', justifyContent: 'center' }}><Text style={{ ...k.head, color: '#ffffff', fontSize: 34, lineHeight: 1 }}>{x.stamp[0]}</Text><Text style={{ fontFamily: F('Baloo'), fontWeight: 600, color: '#ffffff', fontSize: 11, lineHeight: 1.2 }}>{x.stamp[1]}</Text></View></View>
      <Svg width={120} height={62} viewBox="0 0 120 62" style={{ position: 'absolute', right: 84, top: 66 }}><Circle cx={31} cy={31} r={27} stroke="#3B2A2F" strokeWidth={1.4} fill="none" opacity={0.55} /><Circle cx={31} cy={31} r={19} stroke="#3B2A2F" strokeWidth={1} fill="none" opacity={0.55} />{[16, 26, 36, 46].map((y) => <Path key={y} d={`M60 ${y}q8 -5 15 0t15 0t15 0t13 0`} stroke="#3B2A2F" strokeWidth={1.4} fill="none" opacity={0.55} />)}</Svg>
    </View>
    <Text style={{ ...k.head, fontSize: 31, color: x.main, lineHeight: 1.12, marginTop: 8 }}>{x.doc.title || x.doc.destination}</Text>
    <Text style={{ fontFamily: F('Kalam'), fontSize: 15, color: soft, marginTop: 1 }}>{x.doc.customer ? `For ${x.doc.customer}${x.doc.subtitle ? `. ${x.doc.subtitle}` : ''}` : x.doc.subtitle}</Text>
    <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>{([['When', x.when || 'Your dates'], ['How long', x.dur], ['Who', x.guests], ...(x.priced ? [[`${x.multi ? 'From' : 'Price'}${x.solo ? ', per person' : ''}`, money(from(x), x.doc.currency)]] : [])] as [string, string][]).filter(([, v]) => v).map(([a, b], i) => <View key={a} style={{ flex: i === 0 ? 1.4 : 1, backgroundColor: PAL[i][0], borderRadius: 10, paddingHorizontal: 11, paddingVertical: 7 }}><Text style={{ fontSize: 8.5, color: PAL[i][1] }}>{a}</Text><Text style={{ fontFamily: F('Baloo'), fontWeight: 600, fontSize: /^(From|Price)/.test(a) ? 13 : 10.5, color: PAL[i][1], lineHeight: 1.3 }}>{b}</Text></View>)}</View>
    {!!x.doc.intro && <Text style={{ lineHeight: 1.5, marginTop: 12, fontSize: 10.5 }}>{x.doc.intro}</Text>}
    {!!x.doc.highlights.length && <View wrap={false} style={{ marginTop: 12 }}><k.H>Highlights</k.H><View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{x.doc.highlights.map((h, i) => <View key={i} style={{ width: '50%', flexDirection: 'row', gap: 6, marginBottom: 4, paddingRight: 10 }}><View style={{ width: 15, height: 15, borderRadius: 8, backgroundColor: PAL[i % 4][0], alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontFamily: F('Baloo'), fontWeight: 800, fontSize: 8, color: PAL[i % 4][1] }}>{i + 1}</Text></View><Text style={{ fontSize: 9.8, flex: 1, lineHeight: 1.4 }}>{h}</Text></View>)}</View></View>}
    {!!x.days.length && <Section k={k} title="Day by day" items={x.days.map((d, i) => { const [a, b] = PAL[i % 4], art = d.media || (x.drawn && x.doc.show.dayArt); return (
      <View key={d.n} wrap={false} style={{ flexDirection: 'row', backgroundColor: '#FFFFFF', borderRadius: 13, borderWidth: 0.8, borderColor: k.line, marginBottom: 9, overflow: 'hidden' }}>
        <View style={{ width: 62, backgroundColor: a, alignItems: 'center', paddingTop: 11 }}><Text style={{ fontFamily: F('Baloo'), fontWeight: 600, fontSize: 9.5, color: b }}>Day</Text><Text style={{ ...k.head, fontSize: 29, color: b, lineHeight: 1 }}>{d.n}</Text><Text style={{ fontSize: 7.5, color: b, marginTop: 3, textAlign: 'center' }}>{d.date}</Text></View>
        <View style={{ flex: 1, padding: 11, paddingLeft: 13 }}><Text style={{ fontFamily: F('Baloo'), fontWeight: 600, fontSize: 13, lineHeight: 1.25 }}>{d.title}</Text>{!!d.text && <Text style={{ fontSize: 9.8, color: soft, lineHeight: 1.45, marginTop: 1 }}>{d.text}</Text>}
          {d.activities.map((t, j) => <View key={j} style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}><View style={{ marginTop: 4.5 }}><Dot c={b} /></View><Text style={{ flex: 1, fontSize: 9.3 }}>{t}</Text></View>)}
          {!!extra(d).length && <Text style={{ fontSize: 8.6, color: b, marginTop: 4 }}>{extra(d).join('   ')}</Text>}<Cards x={x} d={d} w={W - 76 - 62 - 24 - (art ? 137 : 0)} k={k} r={7} /></View>
        {art && <View style={{ padding: 9, paddingLeft: 0 }}><View style={{ borderRadius: 8, overflow: 'hidden', width: 128, height: 92 }}><DayPic x={x} d={d} w={128} h={92} /></View></View>}
      </View>) })} />}
    <Rest x={x} k={k} /><Foot x={x} c={soft} inset={38} />
  </Page>]
}

/* ============ Signature (premium): magazine ============ */
function signature(x: X) {
  const soft = '#6A5B5E', paper = '#FFFDF9', M = 52, w = W - M * 2, S = F('Marcellus')
  const k: K = { ink: '#2B2023', soft, line: '#E9DFD5', tint: mix(x.brand.color, paper, 0.92), main: x.main, accent: x.accent, panel: '#FFFFFF', head: { fontFamily: S, fontWeight: 400 }, radius: 0, gap: 30, H: ({ children }) => <Text minPresenceAhead={70} style={{ fontFamily: S, fontSize: 21, color: x.main, marginBottom: 8, lineHeight: 1.2 }}>{children}</Text> }
  const title = x.doc.title || x.doc.destination, ts = title.length > 34 ? 31 : title.length > 22 ? 37 : 45
  const base = { fontFamily: 'Hind', fontWeight: 300 as const, fontSize: 10, color: k.ink, backgroundColor: paper }
  return [
    <Page key="c" size="A4" style={base}><Cover x={x} w={W} h={H - 214} py={1} px={0.55} />
      <View style={{ position: 'absolute', top: 34, left: 0, right: 0, alignItems: 'center' }}><View style={{ backgroundColor: '#FFFDF9', paddingHorizontal: 18, paddingVertical: 9 }}><Logo x={x} font="Marcellus" weight={400} size={17} h={34} /></View></View>
      <View style={{ position: 'absolute', left: 40, right: 40, bottom: 40, backgroundColor: paper, paddingHorizontal: 34, paddingTop: 32, paddingBottom: 28 }}>
        {!!x.doc.customer && <Text style={{ fontWeight: 400, fontSize: 11, color: soft, marginBottom: 6 }}>Prepared for {x.doc.customer}</Text>}
        <Text style={{ fontFamily: S, fontSize: ts, lineHeight: 1.08, color: x.main }}>{title}</Text>{!!x.doc.subtitle && <Text style={{ fontSize: 12.5, color: soft, marginTop: 9, lineHeight: 1.4 }}>{x.doc.subtitle}</Text>}
        <View style={{ flexDirection: 'row', gap: 26, marginTop: 20, paddingTop: 13, borderTopWidth: 1.2, borderTopColor: x.accent }}>{facts(x).slice(0, 3).map(([a, b]) => <View key={a}><Text style={{ fontSize: 8.5, color: soft }}>{a}</Text><Text style={{ fontWeight: 500, fontSize: 10.5 }}>{b}</Text></View>)}</View></View></Page>,
    <Page key="b" size="A4" style={{ ...base, paddingHorizontal: M, paddingTop: 54, paddingBottom: 62 }}>
      {(!!x.doc.intro || !!x.doc.highlights.length) && <View style={{ marginBottom: 12 }}>
        {!!x.first && <Text style={{ fontFamily: S, fontSize: 27, color: x.main, marginBottom: 10 }}>Dear {x.first},</Text>}
        {!!x.doc.intro && <Text style={{ fontFamily: S, fontSize: 15.5, lineHeight: 1.5, color: k.ink }}>{x.doc.intro}</Text>}
        {!!x.doc.highlights.length && <View style={{ marginTop: 22, flexDirection: 'row', flexWrap: 'wrap', columnGap: 26 }}>{x.doc.highlights.map((h, i) => <View key={i} style={{ width: (w - 26) / 2, flexDirection: 'row', gap: 10, paddingVertical: 7, borderTopWidth: 0.7, borderColor: k.line }}><Text style={{ fontFamily: S, fontSize: 14, color: x.accent, width: 18, lineHeight: 1 }}>{i + 1}</Text><Text style={{ fontSize: 10, flex: 1, fontWeight: 400, lineHeight: 1.4 }}>{h}</Text></View>)}</View>}
        {!!x.agent.name && <Text style={{ marginTop: 16, color: soft }}>{x.agent.name}, {x.brand.name}</Text>}</View>}
      {!!x.days.length && <View style={{ marginTop: 14 }}>{x.days.map((d, i) => { const art = d.media || (x.drawn && x.doc.show.dayArt), flip = i % 2 === 1, big = i === 0 && art; const text = (
        <View style={{ flex: 1 }}><View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 9 }}><Text style={{ fontFamily: S, fontSize: 46, lineHeight: 0.95, color: x.accent }}>{d.n}</Text><Text style={{ fontSize: 9, color: soft }}>{[d.date, d.city].filter(Boolean).join('   ')}</Text></View>
          <Text style={{ fontFamily: S, fontSize: 18, lineHeight: 1.2, color: x.main, marginTop: 2 }}>{d.title}</Text>{!!d.text && <Text style={{ fontSize: 10, lineHeight: 1.55, marginTop: 6 }}>{d.text}</Text>}
          {!!d.activities.length && <View style={{ marginTop: 6 }}>{d.activities.map((a, j) => <Text key={j} style={{ fontWeight: 400, fontSize: 9.5, lineHeight: 1.55 }}>{a}</Text>)}</View>}
          {!!extra(d).length && <Text style={{ fontSize: 8.8, color: soft, marginTop: 6 }}>{extra(d).join('   ')}</Text>}<Cards x={x} d={d} w={art && !big ? w - 222 : w} k={k} r={0} gap={art && !big ? 8 : 14} /></View>)
        return big ? <View key={d.n} wrap={false} style={{ marginBottom: 30 }}><View style={{ marginBottom: 16 }}><DayPic x={x} d={d} w={w} h={176} /></View><View style={{ flexDirection: 'row' }}>{text}</View></View>
          : <View key={d.n} wrap={false} style={{ flexDirection: flip ? 'row-reverse' : 'row', gap: 26, marginBottom: 30 }}>{art && <DayPic x={x} d={d} w={196} h={206} />}{text}</View> })}</View>}
      <Rest x={x} k={k} />
      <View fixed style={{ position: 'absolute', left: M, right: M, bottom: 28, flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontFamily: S, fontSize: 9, color: soft }}>{x.brand.name}</Text><Text style={{ fontFamily: S, fontSize: 9, color: soft }} render={pageNo} /></View>
    </Page>]
}

/* ============ Maharaja (premium): cusped arch, jaali and gold ============ */
/** Multifoil Mughal arch: straight jambs, then foils along a pointed curve. */
function arch(w: number, h: number, x0 = 0, y0 = 0, n = 5) {
  const rise = Math.min(w * 0.62, h * 0.6), spring = y0 + rise, cx = x0 + w / 2, e = w * 0.05, pts: [number, number][] = []
  for (let i = 0; i <= n; i++) { const t = i / n, a = (t * Math.PI) / 2; pts.push([x0 + e + (w / 2 - e) * (1 - Math.cos(a) * (1 - 0.02 * t)), spring - rise * 0.86 * Math.sin(a)]) }
  let d = `M${x0} ${y0 + h}V${spring}H${x0 + e}`
  for (let i = 1; i <= n; i++) { const r = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * 0.56; d += `A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)}` }
  const m = (p: number) => (2 * cx - p).toFixed(1), tip = y0
  d = d.replace(/A[^A]*$/, '') + `Q${(cx - w * 0.07).toFixed(1)} ${(pts[n][1] + 1).toFixed(1)} ${cx} ${tip}Q${(cx + w * 0.07).toFixed(1)} ${(pts[n][1] + 1).toFixed(1)} ${m(pts[n - 1][0])} ${pts[n - 1][1].toFixed(1)}`
  for (let i = n - 1; i >= 1; i--) { const r = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * 0.56; d += `A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${m(pts[i - 1][0])} ${pts[i - 1][1].toFixed(1)}` }
  return d + `H${x0 + w}V${y0 + h}Z`
}
/** A picture seen through an arch. The spandrels are painted over the corners, so photos work as well as art. */
const Arched = ({ pic, w, h, fill, line, big, rose }: { pic: ReactElement; w: number; h: number; fill: string; line: string; big?: boolean; rose: string }) => {
  const p = big ? 9 : 4, a = arch(w - p * 2, h - p, p, p), r = big ? 17 : 6, q = big ? 30 : 11
  return <View style={{ width: w, height: h }}><View style={{ position: 'absolute', left: 1, top: 1 }}>{pic}</View><Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: 'absolute' }}><Path d={`M0 0H${w}V${h}H0Z${a}`} fill={fill} fillRule="evenodd" /><Path d={a} fill="none" stroke={line} strokeWidth={big ? 2.4 : 1.2} />
    {[q, w - q].map((c) => <Path key={c} d={petal(8, r, 0)} transform={`translate(${c} ${q})`} fill="none" stroke={rose} strokeWidth={big ? 1.3 : 0.7} />)}{[q, w - q].map((c) => <Circle key={`d${c}`} cx={c} cy={q} r={r * 0.34} fill={rose} />)}
    <Path d={`M1 1H${w - 1}V${h - 1}H1Z`} fill="none" stroke={line} strokeWidth={big ? 1.6 : 0.8} /></Svg></View>
}
function jaali(w: number, h: number, s: number) { let d = ''; for (let y = 0; y < h; y += s) for (let q = 0; q < w; q += s) { const a = s * 0.29, m = s / 2; d += `M${q + a} ${y}L${q} ${y + a}M${q + s - a} ${y}L${q + s} ${y + a}M${q + a} ${y + s}L${q} ${y + s - a}M${q + s - a} ${y + s}L${q + s} ${y + s - a}M${q + a} ${y}L${q + m} ${y + a * 0.75}L${q + s - a} ${y}M${q} ${y + a}L${q + a * 0.75} ${y + m}L${q} ${y + s - a}M${q + s} ${y + a}L${q + s - a * 0.75} ${y + m}L${q + s} ${y + s - a}M${q + a} ${y + s}L${q + m} ${y + s - a * 0.75}L${q + s - a} ${y + s}` } return d }
const petal = (n: number, r: number, c: number) => Array.from({ length: n }, (_, i) => { const a = (i * 2 * Math.PI) / n, q = Math.PI / n, p = (t: number, z: number) => `${(c + Math.cos(t) * z).toFixed(2)} ${(c + Math.sin(t) * z).toFixed(2)}`; return `M${p(a - q, r * 0.72)}Q${p(a - q * 0.7, r * 1.02)} ${p(a, r)}Q${p(a + q * 0.7, r * 1.02)} ${p(a + q, r * 0.72)}` }).join('')
function maharaja(x: X) {
  const paper = '#FFFAEE', gold = '#B98226', soft = '#6F564C', main = mix(x.main, '#5E1220', 0.35), R = F('Rozha')
  const Rule = ({ w = 150 }: { w?: number }) => <Svg width={w} height={11} viewBox={`0 0 ${w} 11`}><Path d={`M0 5.5H${w / 2 - 12}M${w / 2 + 12} 5.5H${w}`} stroke={gold} strokeWidth={0.9} /><Path d={`M${w / 2} 0L${w / 2 + 5.5} 5.5L${w / 2} 11L${w / 2 - 5.5} 5.5Z`} fill={gold} /><Circle cx={w / 2 - 10} cy={5.5} r={1.6} fill={gold} /><Circle cx={w / 2 + 10} cy={5.5} r={1.6} fill={gold} /></Svg>
  const k: K = { ink: '#38211B', soft, line: '#E9D5AC', tint: '#FBEBCB', main, accent: gold, panel: '#FFFDF7', head: { fontFamily: R, fontWeight: 400 }, radius: 3, gap: 24, H: ({ children }) => <View minPresenceAhead={70} style={{ alignItems: 'flex-start', marginBottom: 7 }}><Text style={{ fontFamily: R, fontSize: 17, color: main, lineHeight: 1.3 }}>{children}</Text><Rule w={110} /></View> }
  const Frame = () => <View fixed style={{ position: 'absolute', top: 0, left: 0, width: W, height: H }}><Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
    <Path d={`M20 20H${W - 20}V${H - 20}H20Z`} stroke={gold} strokeWidth={1.4} fill="none" /><Path d={`M25 25H${W - 25}V${H - 25}H25Z`} stroke={gold} strokeWidth={0.5} fill="none" />
    {([[20, 20, 1, 1], [W - 20, 20, -1, 1], [20, H - 20, 1, -1], [W - 20, H - 20, -1, -1]] as number[][]).map(([a, b, q, r], i) => <Path key={i} d={`M${a - q * 2} ${b - r * 2}h${q * 26}q${-q * 2} ${r * 12} ${-q * 12} ${r * 14}q${-q * 2} ${r * 10} ${-q * 14} ${r * 12}Z`} fill={paper} stroke={gold} strokeWidth={1.1} />)}
    {([[29, 29], [W - 29, 29], [29, H - 29], [W - 29, H - 29]] as number[][]).map(([a, b], i) => <Circle key={i} cx={a} cy={b} r={2.6} fill={main} />)}</Svg></View>
  const title = x.doc.title || x.doc.destination, aw = 392, ah = 452, base = { fontFamily: 'Hind', fontSize: 10, color: k.ink, backgroundColor: paper }
  return [
    <Page key="c" size="A4" style={base}>
      <View style={{ position: 'absolute', top: 25, left: 25 }}><Svg width={W - 50} height={H - 50} viewBox={`0 0 ${W - 50} ${H - 50}`}><Path d={jaali(W - 50, 520, 27.25)} stroke="#EED9A8" strokeWidth={0.8} fill="none" /></Svg></View><Frame />
      <View style={{ alignItems: 'center', paddingTop: 48 }}><View style={{ backgroundColor: paper, paddingHorizontal: 20, paddingVertical: 7, borderWidth: 0.8, borderColor: gold }}><Logo x={x} font="Rozha" weight={400} size={18} h={32} color={main} /></View>
        <View style={{ marginTop: 24 }}><Arched big w={aw} h={ah} fill={main} line={gold} rose="#E9C979" pic={<Cover x={x} w={aw - 2} h={ah - 2} py={1} />} /></View></View>
      <View style={{ position: 'absolute', left: 60, right: 60, bottom: 46, alignItems: 'center' }}>{!!x.doc.customer && <Text style={{ fontSize: 11.5, color: soft }}>Namaste, {x.doc.customer} ji</Text>}
        <Text style={{ fontFamily: R, fontSize: title.length > 30 ? 28 : 37, color: main, textAlign: 'center', lineHeight: 1.2, marginBottom: 3 }}>{title}</Text>{!!x.doc.subtitle && <Text style={{ fontSize: 11.5, textAlign: 'center', color: soft, marginBottom: 8 }}>{x.doc.subtitle}</Text>}<Rule w={220} />
        <Text style={{ marginTop: 9, fontSize: 10.5, fontWeight: 500 }}>{[x.when, x.dur, x.guests].filter(Boolean).join('     ')}</Text></View></Page>,
    <Page key="b" size="A4" style={{ ...base, paddingHorizontal: 56, paddingTop: 56, paddingBottom: 66 }}><Frame />
      {!!x.doc.intro && <View style={{ alignItems: 'center', marginBottom: 14 }}><Text style={{ fontFamily: R, fontSize: 21, color: main, marginBottom: 5 }}>{x.doc.scene === 'rajasthan' ? 'Padharo mhare desh' : 'Swagatam'}</Text><Text style={{ textAlign: 'center', lineHeight: 1.6, fontSize: 11, maxWidth: 410 }}>{x.doc.intro}</Text></View>}
      {!!x.doc.highlights.length && <View wrap={false} style={{ borderWidth: 0.9, borderColor: gold, backgroundColor: k.panel, padding: 14, marginBottom: 8, flexDirection: 'row', flexWrap: 'wrap' }}>{x.doc.highlights.map((h, i) => <View key={i} style={{ width: '50%', flexDirection: 'row', gap: 7, marginBottom: 4, paddingRight: 8 }}><Svg width={9} height={9} viewBox="0 0 10 10" style={{ marginTop: 3 }}><Path d="M5 0L10 5L5 10L0 5Z" fill={gold} /></Svg><Text style={{ fontSize: 10, flex: 1, lineHeight: 1.4 }}>{h}</Text></View>)}</View>}
      {!!x.days.length && <Section k={k} title="Your journey" items={x.days.map((d, i) => { const art = d.media || (x.drawn && x.doc.show.dayArt); return (
        <View key={d.n} wrap={false} style={{ flexDirection: i % 2 ? 'row-reverse' : 'row', gap: 18, marginBottom: 18 }}>
          {art ? <Arched w={118} h={142} fill="#F6E3B8" line={gold} rose={gold} pic={<DayPic x={x} d={d} w={116} h={140} />} /> : null}
          <View style={{ flex: 1, paddingTop: 4 }}><View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><View style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }}><Svg width={38} height={38} viewBox="0 0 38 38" style={{ position: 'absolute' }}><Circle cx={19} cy={19} r={13.6} fill={main} /><Path d={petal(12, 18.4, 19)} stroke={gold} strokeWidth={1.1} fill="none" /></Svg><Text style={{ fontFamily: R, fontSize: 14, color: '#FFF6E0', lineHeight: 1 }}>{d.n}</Text></View><View style={{ flex: 1 }}><Text style={{ fontSize: 8.8, color: soft }}>{[d.date, d.city].filter(Boolean).join('   ')}</Text><Text style={{ fontFamily: R, fontSize: 14.5, color: main, lineHeight: 1.25 }}>{d.title}</Text></View></View>
            {!!d.text && <Text style={{ fontSize: 10, lineHeight: 1.5, marginTop: 5 }}>{d.text}</Text>}{d.activities.map((a, j) => <View key={j} style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}><Svg width={6} height={6} viewBox="0 0 10 10" style={{ marginTop: 4 }}><Path d="M5 0L10 5L5 10L0 5Z" fill={gold} /></Svg><Text style={{ flex: 1, fontSize: 9.5 }}>{a}</Text></View>)}{!!extra(d).length && <Text style={{ fontSize: 8.8, color: soft, marginTop: 4 }}>{extra(d).join('   ')}</Text>}<Cards x={x} d={d} w={W - 116 - (art ? 136 : 0)} k={k} r={2} /></View>
        </View>) })} />}
      <Rest x={x} k={k} /><Foot x={x} c={soft} inset={58} bottom={34} />
    </Page>]
}

/* ============ Wilderness (premium): naturalist's field journal ============ */
function contours(cx: number, cy: number, n: number, step: number, seed: number) { let d = ''; for (let j = 1; j <= n; j++) { const p = Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5, r = j * step * (1 + 0.24 * Math.sin(a * 2 + seed) + 0.13 * Math.cos(a * 3 + seed * 2)); return [cx + Math.cos(a) * r * 1.35, cy + Math.sin(a) * r] }); const m = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], s = m(p[9], p[0]); d += `M${s[0].toFixed(1)} ${s[1].toFixed(1)}`; p.forEach((q, i) => { const e = m(q, p[(i + 1) % 10]); d += `Q${q[0].toFixed(1)} ${q[1].toFixed(1)} ${e[0].toFixed(1)} ${e[1].toFixed(1)}` }) } return d }
const Paw = ({ c, s = 14 }: { c: string; s?: number }) => <Svg width={s} height={s} viewBox="0 0 24 24"><Path d="M12 11.5c3.2 0 6.2 3.6 6.2 6.4c0 2.4 -2.2 3 -3.7 2.5c-1.6 -.5 -3.4 -.5 -5 0c-1.5 .5 -3.7 -.1 -3.7 -2.5c0 -2.8 3 -6.4 6.2 -6.4Z" fill={c} />{[[5, 10.5, 2.1], [9, 6, 2.3], [15, 6, 2.3], [19, 10.5, 2.1]].map(([a, b, r]) => <Circle key={a} cx={a} cy={b} r={r} fill={c} />)}</Svg>
function wilderness(x: X) {
  const paper = '#FBF5E4', soft = '#66593F', green = mix(x.main, '#2F4A25', 0.45), rust = '#A8481F', Z = F('Zilla'), KA = F('Kalam')
  const k: K = { ink: '#2F2A1C', soft, line: '#DCCFAB', tint: '#EFE5C6', main: green, accent: '#C67B1C', panel: '#FFFCF1', head: { fontFamily: Z, fontWeight: 700 }, num: { fontFamily: F('Anek'), fontWeight: 700 }, radius: 4, gap: 24, H: ({ children }) => <View minPresenceAhead={70} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 7 }}><Paw c={rust} /><Text style={{ fontFamily: Z, fontWeight: 700, fontSize: 17, color: green }}>{children}</Text></View> }
  const Map = () => <View fixed style={{ position: 'absolute', top: 0, left: 0, width: W, height: H }}><Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}><Path d={contours(500, 170, 9, 26, 1) + contours(60, 640, 10, 27, 4)} stroke="#EDE2C1" strokeWidth={1} fill="none" /></Svg></View>
  const Polaroid = ({ d, i, w, h, cap, media, sc }: { d?: DayX; i: number; w: number; h: number; cap?: string; media?: string | null; sc?: DayX['scene'] }) => <View style={{ width: w + 16, height: h + (cap ? 34 : 16), backgroundColor: '#FFFFFF', padding: 8, borderWidth: 0.6, borderColor: '#E2D6B6', transform: `rotate(${i % 2 ? 1.8 : -1.8}deg)` }}>{sc ? <Pic x={x} media={media} k={sc} w={w} h={h} py={0.9} /> : <DayPic x={x} d={d!} w={w} h={h} />}{!!cap && <Text style={{ fontFamily: KA, fontSize: w > 200 ? 13 : 9.5, color: soft, textAlign: 'center', marginTop: 4, lineHeight: 1.2 }}>{cap}</Text>}<View style={{ position: 'absolute', top: -7, left: (w + 16) / 2 - 26, width: 52, height: 15, backgroundColor: '#E9CF8F', opacity: 0.8, transform: 'rotate(-3deg)' }} /></View>
  const title = x.doc.title || x.doc.destination, base = { fontFamily: 'Hind', fontSize: 10, color: k.ink, backgroundColor: paper }
  return [
    <Page key="c" size="A4" style={{ ...base, padding: 48 }}><Map />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Logo x={x} font="Zilla" size={18} h={32} color={green} /><Text style={{ fontFamily: KA, fontSize: 13, color: soft }}>{x.ref}</Text></View>
      <Text style={{ fontFamily: Z, fontWeight: 700, fontSize: title.length > 28 ? 38 : 50, lineHeight: 1.05, color: green, marginTop: 44 }}>{title}</Text>{!!x.doc.subtitle && <Text style={{ fontFamily: KA, fontSize: 16, color: rust, marginTop: 8 }}>{x.doc.subtitle}</Text>}
      <View style={{ marginTop: 34, alignItems: 'center' }}><Polaroid i={0} w={454} h={318} media={x.cover} sc={x.doc.scene} cap={x.doc.customer ? `Prepared for ${x.doc.customer}` : x.doc.destination} /></View>
      <View style={{ position: 'absolute', left: 48, right: 48, bottom: 54, flexDirection: 'row', alignItems: 'center', gap: 24 }}>
        <Svg width={98} height={98} viewBox="0 0 98 98"><Circle cx={49} cy={49} r={46} stroke={rust} strokeWidth={2.2} fill="none" /><Circle cx={49} cy={49} r={40} stroke={rust} strokeWidth={0.9} fill="none" strokeDasharray="3 2.5" /></Svg>
        <View style={{ position: 'absolute', left: 0, width: 98, alignItems: 'center' }}><Text style={{ fontFamily: Z, fontWeight: 700, fontSize: 30, color: rust, lineHeight: 1 }}>{x.stamp[0]}</Text><Text style={{ fontFamily: Z, fontWeight: 600, fontSize: 11, color: rust }}>{x.stamp[1]}</Text></View>
        <View style={{ flex: 1 }}>{facts(x).slice(0, 3).map(([a, b]) => <View key={a} style={{ flexDirection: 'row', borderBottomWidth: 0.8, borderColor: k.line, paddingVertical: 5 }}><Text style={{ width: 90, color: soft }}>{a}</Text><Text style={{ fontWeight: 500 }}>{b}</Text></View>)}</View></View></Page>,
    <Page key="b" size="A4" style={{ ...base, paddingLeft: 66, paddingRight: 48, paddingTop: 50, paddingBottom: 60 }}><Map /><View fixed style={{ position: 'absolute', left: 50, top: 0, width: 1, height: H, backgroundColor: '#E3B79B' }} />
      {!!x.doc.intro && <View style={{ marginBottom: 14 }}><k.H>Before you set out</k.H><Text style={{ lineHeight: 1.6, fontSize: 10.8 }}>{x.doc.intro}</Text></View>}
      {!!x.doc.highlights.length && <View wrap={false} style={{ marginBottom: 8 }}><k.H>Look out for</k.H><View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{x.doc.highlights.map((h, i) => <View key={i} style={{ width: '50%', flexDirection: 'row', gap: 7, marginBottom: 5, paddingRight: 10 }}><View style={{ width: 9, height: 9, borderWidth: 1.1, borderColor: green, marginTop: 3 }} /><Text style={{ fontSize: 10, flex: 1, lineHeight: 1.4 }}>{h}</Text></View>)}</View></View>}
      {!!x.days.length && <Section k={k} title="Daily log" items={x.days.map((d, i) => { const art = d.media || (x.drawn && x.doc.show.dayArt); return (
        <View key={d.n} wrap={false} style={{ flexDirection: 'row', gap: 18, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: k.line, borderStyle: 'dashed' }}>
          <View style={{ position: 'absolute', left: -29, top: 16, width: 26, height: 26, borderRadius: 13, backgroundColor: green, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontFamily: Z, fontWeight: 700, color: '#ffffff', fontSize: 12, lineHeight: 1 }}>{d.n}</Text></View>
          <View style={{ flex: 1, paddingLeft: 6 }}>{!!(d.date || d.city) && <Text style={{ fontFamily: KA, fontSize: 11, color: rust, lineHeight: 1.3 }}>{[d.date, d.city].filter(Boolean).join(', ')}</Text>}<Text style={{ fontFamily: Z, fontWeight: 700, fontSize: 15, color: green, lineHeight: 1.2 }}>{d.title}</Text>{!!d.text && <Text style={{ fontSize: 10, lineHeight: 1.5, marginTop: 4 }}>{d.text}</Text>}
            {!!d.activities.length && <View style={{ marginTop: 4 }}>{d.activities.map((a, j) => <View key={j} style={{ flexDirection: 'row', gap: 7, marginTop: 2 }}><View style={{ width: 7.5, height: 7.5, borderWidth: 1, borderColor: soft, marginTop: 3.5 }} /><Text style={{ flex: 1, fontSize: 9.5 }}>{a}</Text></View>)}</View>}
            {!!extra(d).length && <Text style={{ fontSize: 8.8, color: soft, marginTop: 5 }}>{extra(d).join('   ')}</Text>}<Cards x={x} d={d} w={W - 66 - 48 - 6 - (art ? 168 : 0)} k={k} r={2} /></View>
          {art ? <View style={{ paddingTop: 6 }}><Polaroid d={d} i={i} w={132} h={96} cap={d.city} /></View> : null}
        </View>) })} />}
      <Rest x={x} k={k} /><Foot x={x} c={soft} inset={66} bottom={26} />
    </Page>]
}

export const DRAW: Record<string, (x: X) => ReactElement[]> = { essential, postcard, signature, maharaja, wilderness }
