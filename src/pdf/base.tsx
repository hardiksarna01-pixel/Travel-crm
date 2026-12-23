import type { FC, ReactNode } from 'react'
import { Circle, Defs, Font, Image, LinearGradient, Link, Path, Stop, Svg, Text, View } from '@react-pdf/renderer'
import type { Style } from '@react-pdf/types'
import QRCode from 'qrcode'
import type { Brand, ItineraryDoc, Part, PriceOption, SceneKey, ThemeKey } from '../../shared/types'
import { addDays, fmtDate, lines, money, phoneDigits, plural, todayIST } from '../../shared/format'
import { asPriced, cabEnd, cabMore, cabRoute, flightMore, flightTitle, flightWhat, guestText, isBrochure, isGroup, lengthText, nextDay, partOrder, seatText, showsDates, sightMore, span, spanText, stampOf, visaFacts } from '../../shared/kinds'
import { payIn, payName, payRows, upiLink } from '../../shared/pay'
import { coverRef, dayPics, focus, isBuiltIn, photoCredits, photoPath, sightPic, type Credit, type Pic as PicRef } from '../../shared/photos'
import { deep } from '../../shared/color'
import { departurePrice, perHead, priceNote, priceOption, priceRows, type Price } from '../../shared/pricing'
import { daySceneFor } from '../art/match'
import { scene } from '../art/scenes'

export type PdfBrand = Pick<Brand, 'name' | 'domain' | 'tagline' | 'color' | 'accent' | 'logo_id' | 'phone' | 'whatsapp' | 'email' | 'address' | 'gstin' | 'pay' | 'terms' | 'quote_prefix'>
export interface TripPdf { doc: ItineraryDoc; brand: PdfBrand; theme: ThemeKey; ref: number; agent: { name: string; phone: string }; base: string }

export { contrast, deep, mix } from '../../shared/color'

let ready = false
export function fonts(base: string) {
  if (ready) return; ready = true
  const f = (family: string, ...v: [string, number][]) => Font.register({ family, fonts: v.map(([n, fontWeight]) => ({ src: `${base}/fonts/${n}.ttf`, fontWeight })) })
  f('Hind', ['Hind-Light', 300], ['Hind-Regular', 400], ['Hind-Medium', 500], ['Hind-SemiBold', 600], ['Hind-Bold', 700])
  f('Anek', ['Anek-400', 400], ['Anek-500', 500], ['Anek-600', 600], ['Anek-700', 700], ['Anek-800', 800])
  f('Wide', ['AnekWide-700', 700]); f('Cond', ['AnekCond-600', 600]); f('Baloo', ['Baloo-600', 600], ['Baloo-800', 800])
  f('Marcellus', ['Marcellus', 400]); f('Rozha', ['Rozha', 400]); f('Kalam', ['Kalam', 400]); f('Credits', ['Credits', 400]); f('Zilla', ['Zilla-Regular', 400], ['Zilla-SemiBold', 600], ['Zilla-Bold', 700])
  Font.registerHyphenationCallback((w) => [w])
}
export const F = (name: string) => [name, 'Hind', 'Credits']

/* ---------- data ---------- */
const tidy = (s: string) => s.replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\uFE0F\u200D\u20E3✓✔★☆]/gu, (c) => (/[©®™\d#*]/.test(c) ? c : '')).replace(/\s*(?:→|➔|➜|»)\s*/g, ' – ').replace(/[ \t]{2,}/g, ' ').trim()
function clean<T>(v: T): T { if (typeof v === 'string') return tidy(v) as T; if (Array.isArray(v)) return v.map(clean).filter((x) => x !== '') as T; if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) as T; return v }
export interface DayX { n: number; date: string; title: string; city: string; text: string; activities: string[]; meals: string; stay: string; transfer: string; media: string | null; cards: PicRef[]; scene: SceneKey }
export interface X extends Omit<TripPdf, 'ref'> { ref: string; days: DayX[]; options: (PriceOption & { p: Price })[]; multi: boolean; priced: boolean; when: string; dur: string; guests: string; first: string; src: (id: string, small?: boolean) => string; cover: string | null; drawn: boolean; credits: Credit[]; stamp: [string, string]; solo: boolean; main: string; accent: string }
export function prep(t: TripPdf): X {
  const doc = asPriced(clean(t.doc)), solo = isBrochure(clean(t.doc)), brand = clean(t.brand), options = doc.options.map((o) => ({ ...o, p: priceOption(doc, o) })), n = Math.max(doc.days.length, 1), pics = dayPics(t.doc, t.theme === 'essential' ? 4 : 3)
  const priced = doc.show.price && options.some((o) => o.p.total > 0)
  return {
    ...t, doc, brand, options, priced, solo, stamp: stampOf(t.doc), multi: options.filter((o) => (priced ? o.p.total > 0 : o.hotels.length > 0)).length > 1, ref: `${brand.quote_prefix || 'Q'}-${t.ref}`,
    when: solo && doc.group?.departures.length ? (doc.group.departures.length > 1 ? `${doc.group.departures.length} departures` : fmtDate(doc.group.departures[0].date)) : spanText(doc),
    dur: lengthText(doc), guests: solo ? guestText(t.doc) : guestText(doc), first: doc.customer.split(/\s+/)[0] || '',
    days: doc.days.map((d, i) => ({ n: i + 1, date: doc.start_date ? fmtDate(addDays(doc.start_date, i), { weekday: true, year: false }) : '', title: d.title || d.city || 'Day at leisure', city: d.city, text: d.text, activities: pics[i].rest, cards: pics[i].cards, meals: [d.meals.b && 'Breakfast', d.meals.l && 'Lunch', d.meals.d && 'Dinner'].filter(Boolean).join(', '), stay: i < n - 1 ? d.stay : '', transfer: d.transfer, media: pics[i].main, scene: daySceneFor(d, doc.scene) })),
    src: (id, small) => t.base + (isBuiltIn(id) ? photoPath(id, small) : `/api/media/${id}`), cover: coverRef(t.doc), drawn: !pics.some((p) => p.main), credits: photoCredits(t.doc, t.theme === 'essential' ? 4 : 3), main: deep(brand.color), accent: brand.accent,
  }
}

/* ---------- art ---------- */
/** Destination art cropped to w × h. px and py choose which part of the scene is kept. */
export function Art({ k, w, h, px = 0.5, py = 0.6, z = 1 }: { k: SceneKey; w: number; h: number; px?: number; py?: number; z?: number }) {
  const s = scene(k), r = w / h, vw = (r > 1.5 ? 1200 : 800 * r) / z, vh = (r > 1.5 ? 1200 / r : 800) / z, x = (1200 - vw) * px, y = (800 - vh) * py
  return (
    <View style={{ width: w, height: h, overflow: 'hidden' }}>
      <Svg width={w} height={h} viewBox={`${x} ${y} ${vw} ${vh}`}>
        <Defs>{s.grads.map((g) => <LinearGradient key={g.id} id={g.id} x1="0" y1="0" x2="0" y2="1">{g.stops.map(([o, c]) => <Stop key={o} offset={o} stopColor={c} />)}</LinearGradient>)}</Defs>
        {s.nodes.map((n, i) => n.t === 'c' ? <Circle key={i} cx={n.x} cy={n.y} r={n.r} fill={n.f} opacity={n.o ?? 1} /> : <Path key={i} d={n.d} fill={n.f || 'none'} stroke={n.s} strokeWidth={n.w} strokeLinecap={n.s ? 'round' : undefined} opacity={n.o ?? 1} />)}
      </Svg>
    </View>
  )
}
export const Pic = ({ x, media, k, w, h, px, py }: { x: X; media?: string | null; k: SceneKey; w: number; h: number; px?: number; py?: number }) => media ? <Image src={x.src(media)} style={{ width: w, height: h, objectFit: 'cover', objectPosition: focus(media) }} /> : <Art k={k} w={w} h={h} px={px} py={py} />
/** Moves the camera for each day, so days in one place still get their own picture. */
const SHOTS = [[0.5, 0.75, 1.12], [0.12, 0.85, 1.55], [0.9, 0.7, 1.45], [0.5, 0.95, 1.7], [0.3, 0.3, 1.35], [0.75, 0.95, 1.6]]
export const DayPic = ({ x, d, w, h }: { x: X; d: DayX; w: number; h: number }) => { const [px, py, z] = SHOTS[(d.n - 1) % SHOTS.length]; return d.media ? <Pic x={x} media={d.media} k={d.scene} w={w} h={h} /> : <Art k={d.scene} w={w} h={h} px={px} py={py} z={z} /> }
export const Cover = ({ x, ...p }: { x: X; w: number; h: number; px?: number; py?: number }) => <Pic x={x} media={x.cover} k={x.doc.scene} {...p} />
/** Captioned photographs of what the day holds. */
export const Cards = ({ x, d, w, n = 3, k, r = 4, gap = 8 }: { x: X; d: DayX; w: number; n?: number; k: { soft: string }; r?: number; gap?: number }) => {
  if (!d.cards.length) return null
  const cw = (w - gap * (n - 1)) / n, h = Math.round(cw * 0.66)
  return <View style={{ flexDirection: 'row', gap, marginTop: 7 }}>{d.cards.slice(0, n).map((c) => <View key={c.ref} style={{ width: cw }}><View style={{ borderRadius: r, overflow: 'hidden', width: cw, height: h }}><Image src={x.src(c.ref, cw < 130)} style={{ width: cw, height: h, objectFit: 'cover' }} /></View><Text style={{ fontSize: 8, color: k.soft, lineHeight: 1.25, marginTop: 3 }}>{c.label}</Text></View>)}</View>
}
export const Credits = ({ x, k }: { x: X; k: { soft: string } }) => x.credits.length ? <Text style={{ fontFamily: F('Hind'), fontSize: 6.5, lineHeight: 1.35, color: k.soft, marginTop: 12 }}>Photos, cropped to fit: {x.credits.map((c, i) => <Text key={i}>{c.url ? <Link src={c.url} style={{ color: k.soft, textDecoration: 'none' }}>{c.text}</Link> : c.text}{c.more.map((u, j) => <Text key={u}>, <Link src={u} style={{ color: k.soft, textDecoration: 'none' }}>{j + 2}</Link></Text>)}{i < x.credits.length - 1 ? '; ' : '.'}</Text>)}</Text> : null
const STAR = 'M6 0L7.7 4L12 4.3L8.7 7.1L9.8 11.4L6 9L2.2 11.4L3.3 7.1L0 4.3L4.3 4Z'
export const Stars = ({ n, c }: { n: number; c: string }) => <View style={{ flexDirection: 'row', gap: 1.5 }}>{Array.from({ length: n }, (_, i) => <Svg key={i} width={7} height={7} viewBox="0 0 12 12"><Path d={STAR} fill={c} /></Svg>)}</View>
export const Tick = ({ c, s = 8 }: { c: string; s?: number }) => <Svg width={s} height={s} viewBox="0 0 12 12"><Path d="M1.5 6.5L4.7 9.7L10.5 2.7" stroke={c} strokeWidth={2} fill="none" /></Svg>
export const Cross = ({ c, s = 7 }: { c: string; s?: number }) => <Svg width={s} height={s} viewBox="0 0 12 12"><Path d="M2 2L10 10M10 2L2 10" stroke={c} strokeWidth={1.8} fill="none" /></Svg>
export const Dot = ({ c, s = 3.5 }: { c: string; s?: number }) => <View style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: c }} />
export const Logo = ({ x, h = 26, size = 15, color, font = 'Anek', weight = 700 }: { x: X; h?: number; size?: number; color?: string; font?: string; weight?: number }) => x.brand.logo_id ? <Image src={x.src(x.brand.logo_id)} style={{ height: h, objectFit: 'contain', objectPosition: 'left' }} /> : <Text style={{ fontFamily: F(font), fontWeight: weight, fontSize: size, color: color || x.main, lineHeight: 1.2 }}>{x.brand.name}</Text>

/* ---------- shared sections, dressed by each theme ---------- */
export interface K { ink: string; soft: string; line: string; tint: string; main: string; accent: string; panel: string; head: Style; num?: Style; radius: number; H: FC<{ children: string }>; tick?: (c: string) => ReactNode; gap: number }
const small = (k: K): Style => ({ fontSize: 8.5, color: k.soft, lineHeight: 1.4 })

/** A heading that always keeps company with its first block, so none is left alone at the foot of a page. */
export const Section = ({ k, title, items }: { k: K; title: string; items: ReactNode[] }) => <View style={{ marginTop: k.gap }}><View wrap={false}><k.H>{title}</k.H>{items[0]}</View>{items.slice(1)}</View>
export function Hotels({ x, k }: { x: X; k: K }) {
  const os = x.options.filter((o) => o.hotels.length); if (!x.doc.show.hotels || !os.length) return null
  return (
    <Section k={k} title={x.doc.kind === 'hotels' && os.length > 1 ? 'Hotels to choose from' : 'Where you will stay'} items={os.map((o) => <View key={o.id} style={{ marginBottom: 8 }} wrap={o.hotels.length > 9}>
        {os.length > 1 && <Text style={{ ...k.head, fontSize: 11, color: k.main, marginBottom: 3 }}>{o.name}</Text>}
        {o.hotels.map((h, i) => <View key={h.id} wrap={false} style={{ flexDirection: 'row', paddingVertical: 6, borderTopWidth: i ? 0.7 : 0, borderColor: k.line, alignItems: 'flex-start', gap: 10 }}>
          <View style={{ width: 92 }}><Text style={{ fontWeight: 600, fontSize: 10 }}>{h.city}</Text><Text style={small(k)}>{plural(h.nights, 'night')}</Text></View>
          <View style={{ flex: 1 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Text style={{ fontWeight: 600, fontSize: 10, maxWidth: 290 }}>{h.name}</Text><Stars n={h.stars} c={k.accent} /></View><Text style={small(k)}>{[h.room, h.meal].filter(Boolean).join(', ')}</Text></View>
        </View>)}
      </View>)} />
  )
}
export function Flights({ x, k }: { x: X; k: K }) {
  if (!x.doc.show.flights || !x.doc.flights.length) return null
  return <Section k={k} title={flightTitle(x.doc)} items={x.doc.flights.map((f, i) => (
    <View key={f.id} wrap={false} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7, borderTopWidth: i ? 0.7 : 0, borderColor: k.line }}>
      <View style={{ width: 92 }}><Text style={{ fontWeight: 600, fontSize: 10 }}>{fmtDate(f.date, { weekday: true, year: false }) || 'Date to confirm'}</Text><Text style={small(k)}>{flightWhat(f)}</Text></View>
      <View style={{ width: 90 }}><Text style={{ ...k.head, fontSize: 13 }}>{f.depart || '–'}</Text><Text style={small(k)}>{f.from}</Text></View>
      <View style={{ flex: 1 }}><Svg height={14} width={130} viewBox="0 0 130 14"><Path d="M2 7H122" stroke={k.accent} strokeWidth={1} strokeDasharray="3 3" fill="none" /><Path d="M116 2.5L127 7L116 11.5L118.5 7Z" fill={k.main} /></Svg>{!!flightMore(f) && <Text style={{ ...small(k), marginTop: 2 }}>{flightMore(f)}</Text>}</View>
      <View style={{ width: 90 }}><Text style={{ ...k.head, fontSize: 13 }}>{f.arrive || '–'}</Text><Text style={small(k)}>{[f.to, nextDay(f) && 'next day'].filter(Boolean).join(', ')}</Text></View>
    </View>))} />
}
export function Cabs({ x, k }: { x: X; k: K }) {
  if (!x.doc.cabs.length) return null
  return <Section k={k} title="Your cabs" items={x.doc.cabs.map((c, i) => (
    <View key={c.id} wrap={false} style={{ flexDirection: 'row', gap: 12, paddingVertical: 7, borderTopWidth: i ? 0.7 : 0, borderColor: k.line }}>
      <View style={{ width: 92 }}><Text style={{ fontWeight: 600, fontSize: 10 }}>{fmtDate(c.date, { weekday: true, year: false }) || 'Date to confirm'}</Text><Text style={small(k)}>{c.days > 1 && c.date ? `to ${fmtDate(cabEnd(c), { year: false })}${c.time ? `, ${c.time}` : ''}` : c.time ? `Pick-up ${c.time}` : ''}</Text></View>
      <View style={{ flex: 1 }}><Text style={{ fontWeight: 600, fontSize: 10.5 }}>{cabRoute(c)}</Text><Text style={small(k)}>{cabMore(c)}</Text>{!!c.note && <Text style={{ ...small(k), marginTop: 1 }}>{c.note}</Text>}</View>
    </View>))} />
}
export function Sights({ x, k }: { x: X; k: K }) {
  if (!x.doc.sights.length) return null
  return <Section k={k} title={x.doc.days.length ? 'More to do' : 'What you will do'} items={x.doc.sights.map((s, i) => { const pic = sightPic(s, x.doc); return (
    <View key={s.id} wrap={false} style={{ flexDirection: 'row', gap: 14, paddingVertical: 8, borderTopWidth: i ? 0.7 : 0, borderColor: k.line }}>
      {!!pic && <View style={{ borderRadius: Math.min(k.radius, 7), overflow: 'hidden', width: 138, height: 92 }}><Image src={x.src(pic)} style={{ width: 138, height: 92, objectFit: 'cover' }} /></View>}
      <View style={{ flex: 1 }}>{!!s.date && <Text style={small(k)}>{fmtDate(s.date, { weekday: true })}</Text>}<Text style={{ ...k.head, fontSize: 12.5, lineHeight: 1.3 }}>{s.title}</Text>{!!sightMore(s) && <Text style={small(k)}>{sightMore(s)}</Text>}{!!s.text && <Text style={{ fontSize: 9.5, lineHeight: 1.45, marginTop: 3 }}>{s.text}</Text>}</View>
    </View>) })} />
}
export function Visas({ x, k }: { x: X; k: K }) {
  if (!x.doc.visas.length) return null
  return <>{x.doc.visas.map((v) => <View key={v.id} style={{ marginTop: k.gap }}>
    <View wrap={false}><k.H>{`${v.country} visa`.trim()}</k.H>
      {!!visaFacts(v).length && <View style={{ flexDirection: 'row', backgroundColor: k.tint, borderRadius: k.radius, paddingVertical: 9, paddingHorizontal: 12, gap: 12 }}>{visaFacts(v).map(([a, b]) => <View key={a} style={{ flex: 1 }}><Text style={small(k)}>{a}</Text><Text style={{ fontSize: 10, fontWeight: 600 }}>{b}</Text></View>)}</View>}
      {!!v.docs.length && <Text style={{ ...k.head, fontSize: 11.5, color: k.main, marginTop: 10, marginBottom: 4 }}>Papers we need from you</Text>}</View>
    {!!v.docs.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 18 }}>{v.docs.map((d, i) => <View key={i} wrap={false} style={{ width: '47.5%', flexDirection: 'row', gap: 7, marginBottom: 4 }}><View style={{ width: 9, height: 9, borderWidth: 0.9, borderColor: k.main, borderRadius: 1.5, marginTop: 2.5 }} /><Text style={{ flex: 1, fontSize: 9.5, lineHeight: 1.4 }}>{d}</Text></View>)}</View>}
    {!!v.note && <Text style={{ ...small(k), marginTop: 4 }}>{v.note}</Text>}</View>)}</>
}
/** Dates, seats and sharing rates of a group tour. */
export function Departures({ x, k }: { x: X; k: K }) {
  const g = x.doc.group; if (!isGroup(x.doc) || !g) return null
  const price = x.priced, dates = showsDates(x.doc) ? g.departures.filter((d) => d.date) : [], rates = x.doc.show.price ? g.rates.filter((r) => r.amount > 0) : [], n = span(x.doc).nights
  const about = ([['Tour code', g.code], ['Tour manager', g.leader], ['Joining point', g.pickup], ['Runs with at least', g.min ? plural(g.min, 'guest') : '']] as [string, string][]).filter(([, v]) => v)
  const cell = (w: number, right?: boolean): Style => ({ width: `${w}%`, fontSize: 9.5, ...(right ? { textAlign: 'right' } : {}) }), cols = price ? [40, 28, 32] : [60, 40]
  return <>
    {dates.length > 0 && <View style={{ marginTop: k.gap }}><View wrap={false}><k.H>{dates.length > 1 ? 'Departure dates' : 'Departure date'}</k.H>
      <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: k.main, paddingBottom: 3 }}><Text style={{ ...cell(cols[0]), color: k.soft, fontSize: 8.5 }}>Leaves and returns</Text><Text style={{ ...cell(cols[1]), color: k.soft, fontSize: 8.5 }}>Seats</Text>{price && <Text style={{ ...cell(cols[2], true), color: k.soft, fontSize: 8.5 }}>Per person</Text>}</View></View>
      {dates.map((d) => { const full = !!d.seats && seatText(d) === 'Full'; return <View key={d.id} wrap={false} style={{ flexDirection: 'row', borderBottomWidth: 0.7, borderColor: k.line, paddingVertical: 5.5, opacity: full ? 0.5 : 1 }}><Text style={{ ...cell(cols[0]), fontWeight: 600 }}>{fmtDate(d.date, { weekday: true, year: false })}{n ? ` to ${fmtDate(addDays(d.date, n), { weekday: true })}` : ''}</Text><Text style={cell(cols[1])}>{seatText(d)}</Text>{price && <Text style={{ ...cell(cols[2], true), fontWeight: 600 }}>{money(departurePrice(x.doc, d), x.doc.currency)}</Text>}</View> })}
      <Text style={{ ...small(k), marginTop: 4 }}>Seats as of {fmtDate(todayIST())}. A seat is held once the advance is paid.</Text></View>}
    {rates.length > 0 && <View style={{ marginTop: k.gap }} wrap={false}><k.H>Other rates, per person</k.H><View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 24 }}>{rates.map((r) => <View key={r.id} style={{ width: '46.5%', flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 0.7, borderColor: k.line, paddingVertical: 5 }}><Text style={{ fontSize: 9.5 }}>{r.label}</Text><Text style={{ fontSize: 9.5, fontWeight: 600 }}>{money(perHead(x.doc, r.amount), x.doc.currency)}</Text></View>)}</View></View>}
    {about.length > 0 && <View style={{ marginTop: dates.length || rates.length ? 10 : k.gap, flexDirection: 'row', flexWrap: 'wrap', backgroundColor: k.tint, borderRadius: k.radius, padding: 11, rowGap: 6 }} wrap={false}>{about.map(([a, b]) => <View key={a} style={{ width: '50%', paddingRight: 10 }}><Text style={small(k)}>{a}</Text><Text style={{ fontSize: 10, fontWeight: 600 }}>{b}</Text></View>)}</View>}
  </>
}
const Attached = ({ x, k }: { x: X; k: K }) => x.doc.files.length ? <View wrap={false} style={{ marginTop: k.gap }}><k.H>On the pages after this</k.H>{x.doc.files.map((f) => <View key={f.id} style={{ flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 0.7, borderColor: k.line, paddingVertical: 4.5 }}><Text style={{ fontSize: 9.5 }}>{f.name}</Text><Text style={small(k)}>{plural(f.pages, 'page')}</Text></View>)}</View> : null
const rows = (x: X, o: PriceOption & { p: Price }): [string, string][] => x.solo && x.doc.price_mode === 'per_person' ? priceRows(x.doc, o).map(([a, b], i) => [i ? a : 'Tour price', b < 0 ? `– ${money(-b, x.doc.currency)}` : money(b, x.doc.currency)]) : priceRows(x.doc, o).map(([a, b]) => [a, b < 0 ? `– ${money(-b, x.doc.currency)}` : money(b, x.doc.currency)])
export function Prices({ x, k }: { x: X; k: K }) {
  if (!x.priced) return null
  const os = x.options.filter((o) => o.p.total > 0), note = priceNote(x.doc), many = os.length > 1, num = k.num || k.head, w = os.length === 2 || os.length === 4 ? '48.5%' : '31.7%'
  return (
    <View style={{ marginTop: k.gap }} wrap={os.length > 3}><k.H>{many ? (x.doc.kind === 'hotels' ? 'Price by hotel' : x.doc.kind === 'package' ? 'Choose your package' : 'Choose an option') : x.solo ? 'Price per person' : 'Your price'}</k.H>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: '3%' as never, rowGap: 12 }}>{os.map((o) => (
        <View key={o.id} wrap={false} style={{ width: many ? w : '100%', backgroundColor: k.panel, borderRadius: k.radius, borderWidth: 0.8, borderColor: k.line, overflow: 'hidden' }}>
          <View style={{ padding: 12, flexGrow: 1 }}>{many && <Text style={{ ...k.head, fontSize: 13, color: k.main, marginBottom: 5 }}>{o.name}</Text>}
            {x.doc.show.breakup ? rows(x, o).map(([a, b], i) => <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6, paddingVertical: 2 }}><Text style={{ fontSize: 9, color: k.soft, flex: 1 }}>{a}</Text><Text style={{ fontSize: 9 }}>{b}</Text></View>) : <Text style={small(k)}>{x.solo ? 'Per person' : `For ${x.guests}`}</Text>}</View>
          <View style={{ backgroundColor: k.main, paddingHorizontal: 12, paddingVertical: 9, ...(many ? {} : { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }) }}><Text style={{ color: '#ffffff', fontSize: 9 }}>{x.solo ? 'Per person' : many ? 'Total' : `Total for ${x.guests}`}</Text><View style={many ? {} : { alignItems: 'flex-end' }}><Text style={{ ...num, color: '#ffffff', fontSize: many ? 17 : 20, lineHeight: 1.25 }}>{money(o.p.total, x.doc.currency)}</Text>{x.doc.adults + x.doc.children > 1 && <Text style={{ color: '#ffffff', fontSize: 8.5 }}>{money(o.p.perPerson, x.doc.currency)} per person</Text>}</View></View>
        </View>))}</View>
      <Text style={{ ...small(k), marginTop: 6 }}>{[note && `${note}.`, x.doc.valid_till && `Price held until ${fmtDate(x.doc.valid_till)}, subject to availability at the time of booking.`].filter(Boolean).join(' ')}</Text>
      {x.doc.international && x.doc.tcs_pct > 0 && <Text style={small(k)}>TCS is collected for the Income Tax Department. You can claim it in your tax return.</Text>}
    </View>
  )
}
const Item = ({ k, mark, children }: { k: K; mark: ReactNode; children: string }) => <View style={{ flexDirection: 'row', gap: 6, marginBottom: 3.5 }} wrap={false}><View style={{ marginTop: 3, width: 9 }}>{mark}</View><Text style={{ flex: 1, fontSize: 9.5, lineHeight: 1.4 }}>{children}</Text></View>
export function Lists({ x, k }: { x: X; k: K }) {
  const { inclusions: a, exclusions: b, notes } = x.doc; if (!a.length && !b.length && !notes.length) return null
  return (<>
    {(a.length > 0 || b.length > 0) && <View style={{ marginTop: k.gap, flexDirection: 'row', gap: 26 }} wrap={a.length + b.length > 40}>
      {a.length > 0 && <View style={{ flex: 1 }}><k.H>What is included</k.H>{a.map((t, i) => <Item key={i} k={k} mark={<Tick c="#2B7A4B" />}>{t}</Item>)}</View>}
      {b.length > 0 && <View style={{ flex: 1 }}><k.H>Not included</k.H>{b.map((t, i) => <Item key={i} k={k} mark={<Cross c="#B3402F" />}>{t}</Item>)}</View>}
    </View>}
    {notes.length > 0 && <View style={{ marginTop: k.gap }} wrap={notes.length > 10}><View wrap={false}><k.H>Good to know</k.H><Item k={k} mark={<View style={{ marginTop: 2 }}><Dot c={k.accent} s={4} /></View>}>{notes[0]}</Item></View>{notes.slice(1).map((t, i) => <Item key={i} k={k} mark={<View style={{ marginTop: 2 }}><Dot c={k.accent} s={4} /></View>}>{t}</Item>)}</View>}
  </>)
}
export function Terms({ x, k }: { x: X; k: K }) {
  const d = x.doc, blocks = d.show.terms ? ([['Payment', d.payment_terms], ['Cancellation', d.cancellation], ['Terms', x.brand.terms]] as const).filter(([, t]) => t) : []
  if (!blocks.length) return null
  const cols = blocks.length > 1 && blocks.every(([, s]) => lines(s).length <= 9 && s.length < 700)
  return <View style={{ marginTop: k.gap, ...(cols ? { flexDirection: 'row', gap: 20 } : {}) }} wrap={!cols}>{blocks.map(([h, s]) => { const l = lines(s), head = <Text style={{ ...k.head, fontSize: 12, color: k.main, marginBottom: 3, lineHeight: 1.3 }}>{h}</Text>, row = (v: string, n: number) => <Text key={n} style={{ fontSize: 8.8, color: k.soft, lineHeight: 1.45, marginBottom: 2 }}>{v}</Text>; return <View key={h} style={cols ? { flex: 1 } : { marginBottom: 12 }}><View wrap={false}>{head}{row(l[0], 0)}</View>{l.slice(1).map((v, n) => row(v, n + 1))}</View> })}</View>
}
export function Qr({ text, size, c = '#231820' }: { text: string; size: number; c?: string }) {
  const { size: n, data } = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules; let d = ''
  for (let y = 0; y < n; y++) for (let i = 0; i < n; i++) if (data[y * n + i]) { let w = 1; while (i + w < n && data[y * n + i + w]) w++; d += `M${i} ${y}h${w}v1h-${w}Z`; i += w }
  return <Svg width={size} height={size} viewBox={`-2 -2 ${n + 4} ${n + 4}`}><Path d={`M-2 -2h${n + 4}v${n + 4}h-${n + 4}Z`} fill="#ffffff" /><Path d={d} fill={c} /></Svg>
}
export function Bank({ x, k }: { x: X; k: K }) {
  const l = payIn(x.brand.pay, x.doc.currency); if (!x.doc.show.bank || !l.length) return null
  const banks = l.filter((m) => m.kind === 'bank'), upis = l.filter((m) => m.kind === 'upi'), rest = l.filter((m) => m.kind === 'link' || m.kind === 'other')
  const card: Style = { backgroundColor: k.panel, borderWidth: 0.8, borderColor: k.line, borderRadius: k.radius, padding: 12 }, half = (n: number, i: number) => (n > 1 && !(n % 2 && i === n - 1) ? '48.5%' : '100%')
  const blocks = [
    ...banks.map((m, i) => <View key={m.id} wrap={false} style={{ ...card, width: half(banks.length, i) }}><Text style={{ fontWeight: 600, fontSize: 10.5, marginBottom: 4 }}>{payName(m)}</Text>{payRows(m).map(([a, b]) => <View key={a} style={{ flexDirection: 'row', gap: 8, paddingVertical: 1.5 }}><Text style={{ fontSize: 9, color: k.soft, width: 76 }}>{a}</Text><Text style={{ fontSize: 9.5, flex: 1, fontWeight: a === 'Account number' || a === 'IFSC' ? 600 : 400 }}>{b}</Text></View>)}{!!m.note && <Text style={{ ...small(k), marginTop: 3 }}>{m.note}</Text>}</View>),
    ...upis.map((m, i) => <View key={m.id} wrap={false} style={{ ...card, width: half(upis.length, i), flexDirection: 'row', gap: 10, alignItems: 'center' }}><Qr text={upiLink(m.upi, m.holder || x.brand.name, undefined, x.ref)} size={74} /><View style={{ flex: 1 }}><Text style={{ fontWeight: 600, fontSize: 10 }}>Scan to pay by UPI</Text><Text style={{ fontSize: 9.5, marginTop: 2 }}>{m.upi}</Text>{!!(m.holder || m.note) && <Text style={small(k)}>{[m.holder, m.note].filter(Boolean).join('. ')}</Text>}</View></View>),
    ...rest.map((m, i) => <View key={m.id} wrap={false} style={{ ...card, width: half(rest.length, i), flexDirection: 'row', gap: 10, alignItems: 'center' }}><View style={{ flex: 1 }}><Text style={{ fontWeight: 600, fontSize: 10 }}>{payName(m)}</Text>{!!m.note && <Text style={small(k)}>{m.note}</Text>}</View>{m.kind === 'link' && <Link src={m.url} style={{ textDecoration: 'none' }}><View style={{ backgroundColor: k.main, borderRadius: 6, paddingHorizontal: 12, paddingVertical: 7 }}><Text style={{ color: '#ffffff', fontWeight: 600, fontSize: 9.5 }}>Pay online</Text></View></Link>}</View>),
  ]
  const pack = (a: ReactNode[]) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: '3%' as never, rowGap: 10, marginBottom: 10 }}>{a}</View>
  return <View style={{ marginTop: k.gap }} wrap={l.length > 6}><k.H>How to pay</k.H>{!!banks.length && pack(blocks.slice(0, banks.length))}{!!upis.length && pack(blocks.slice(banks.length, banks.length + upis.length))}{!!rest.length && pack(blocks.slice(banks.length + upis.length))}</View>
}
export function Contact({ x, k, title = 'Ready to go, or want something changed?' }: { x: X; k: K; title?: string }) {
  const b = x.brand, wa = phoneDigits(x.agent.phone || b.whatsapp || b.phone)
  return (
    <View wrap={false} style={{ marginTop: k.gap + 4, backgroundColor: k.tint, borderRadius: k.radius, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
      <View style={{ flex: 1 }}><Text style={{ ...k.head, fontSize: 14, color: k.main, lineHeight: 1.3 }}>{title}</Text>
        <Text style={{ fontSize: 9.5, marginTop: 4, lineHeight: 1.5 }}>{[x.agent.name && `${x.agent.name}, your travel planner`, x.agent.phone || b.phone, b.email].filter(Boolean).join('   ')}</Text>
        {!!(b.address || b.gstin) && <Text style={{ ...small(k), marginTop: 2 }}>{[b.address.replace(/\n/g, ', '), b.gstin && `GSTIN ${b.gstin}`].filter(Boolean).join('   ')}</Text>}</View>
      {!!wa && <Link src={`https://wa.me/${wa}?text=${encodeURIComponent(`Hi, about my ${x.doc.destination || 'trip'} quote ${x.ref}`)}`} style={{ textDecoration: 'none' }}><View style={{ backgroundColor: '#157347', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9 }}><Text style={{ color: '#ffffff', fontWeight: 600, fontSize: 10 }}>Reply on WhatsApp</Text></View></Link>}
    </View>
  )
}
const PART_VIEW: Record<Part, FC<{ x: X; k: K }>> = { flights: Flights, hotels: Hotels, cabs: Cabs, sights: Sights, visa: Visas, price: Prices }
/** The back half every quote needs, in reading order. */
export const Rest = ({ x, k }: { x: X; k: K }) => <><Departures x={x} k={k} />{partOrder(x.doc).map((p) => { const P = PART_VIEW[p]; return <P key={p} x={x} k={k} /> })}<Lists x={x} k={k} /><Bank x={x} k={k} /><View wrap={x.brand.terms.length + x.doc.payment_terms.length + x.doc.cancellation.length > 1400}><Terms x={x} k={k} /><Contact x={x} k={k} /></View><Attached x={x} k={k} /><Credits x={x} k={k} /></>
export const pageNo = ({ pageNumber, totalPages }: { pageNumber: number; totalPages: number }) => `${pageNumber} of ${totalPages}`
export const Foot = ({ x, c, line, inset = 40, bottom = 20 }: { x: X; c: string; line?: string; inset?: number; bottom?: number }) => <View fixed style={{ position: 'absolute', left: inset, right: inset, bottom, flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: line ? 0.7 : 0, borderColor: line, paddingTop: 6 }}><Text style={{ fontSize: 8, color: c }}>{[x.brand.name, x.brand.phone, x.brand.domain].filter(Boolean).join('   ')}</Text><Text style={{ fontSize: 8, color: c }} render={pageNo} /></View>
