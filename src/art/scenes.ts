import type { SceneKey } from '../../shared/types'

/** Destination art as plain data on a 1200×800 stage, drawn by both the browser and the PDF engine. */
export type Node =
  | { t: 'p'; d: string; f?: string; s?: string; w?: number; o?: number }
  | { t: 'c'; x: number; y: number; r: number; f: string; o?: number }
export interface Grad { id: string; stops: [number, string][]; }
export interface Scene { grads: Grad[]; nodes: Node[] }

const n1 = (x: number) => Math.round(x * 10) / 10
const P = (d: string, f: string, o?: number): Node => ({ t: 'p', d, f, o })
const L = (d: string, s: string, w = 3, o?: number): Node => ({ t: 'p', d, s, w, o })
const C = (x: number, y: number, r: number, f: string, o?: number): Node => ({ t: 'c', x: n1(x), y: n1(y), r: n1(r), f, o })
const R = (x: number, y: number, w: number, h: number) => `M${n1(x)} ${n1(y)}h${n1(w)}v${n1(h)}h${n1(-w)}Z`
const poly = (...p: number[]) => { let d = ''; for (let i = 0; i < p.length; i += 2) d += `${i ? 'L' : 'M'}${n1(p[i])} ${n1(p[i + 1])}`; return d + 'Z' }
const rnd = (s: number) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
const sky = (id: string, ...stops: [number, string][]): Grad => ({ id, stops })
const BG = (id: string) => P(R(0, 0, 1200, 800), `url(#${id})`)

/** Rolling hill: smooth curve through evenly spaced points. */
function hill(y: number, amp: number, seed: number, seg = 6, base = 800) {
  const r = rnd(seed), pts = Array.from({ length: seg + 1 }, (_, i) => [(i * 1200) / seg, y + (r() - 0.5) * 2 * amp])
  let d = `M0 ${n1(pts[0][1])}`
  for (let i = 1; i <= seg; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], m = (x0 + x1) / 2; d += `C${n1(m)} ${n1(y0)} ${n1(m)} ${n1(y1)} ${n1(x1)} ${n1(y1)}` }
  return d + `L1200 ${base}L0 ${base}Z`
}
function cloud(x: number, y: number, s: number, f: string, o: number): Node {
  return P(`M${x} ${y}h${190 * s}a${20 * s} ${20 * s} 0 0 0 0 -${40 * s}h-${22 * s}a${38 * s} ${38 * s} 0 0 0 -${72 * s} -${14 * s}a${28 * s} ${28 * s} 0 0 0 -${50 * s} ${14 * s}h-${46 * s}a${20 * s} ${20 * s} 0 0 0 0 ${40 * s}Z`, f, o)
}
const birds = (x: number, y: number, c: string, s = 1): Node[] => [[0, 0, 1], [46, -20, .8], [84, 6, .7], [-40, -26, .65]].map(([a, b, k]) => { const w = 15 * k * s; return L(`M${n1(x + a * s - w)} ${n1(y + b * s - w * .5)}Q${n1(x + a * s - w * .4)} ${n1(y + b * s - w * .7)} ${n1(x + a * s)} ${n1(y + b * s)}Q${n1(x + a * s + w * .4)} ${n1(y + b * s - w * .7)} ${n1(x + a * s + w)} ${n1(y + b * s - w * .5)}`, c, 3 * s) })
function pine(x: number, y: number, h: number, f: string, g?: string): Node[] {
  const w = h * .36, o: Node[] = [P(R(x - h * .025, y - h * .1, h * .05, h * .1), '#6B4A35')]
  for (let i = 0; i < 4; i++) { const ty = y - h + i * h * .2, by = ty + h * .34, ww = w * (.4 + i * .2); o.push(P(poly(x, ty, x + ww, by, x - ww, by), f)); if (g) o.push(P(poly(x, ty, x + ww, by, x + ww * .1, by), g)) }
  return o
}
function palm(x: number, y: number, h: number, lean: number, leaf: string, trunk: string, leaf2 = leaf): Node[] {
  const tx = x + lean, ty = y - h, k = h / 300, o: Node[] = []
  o.push(P(`M${n1(x - 9 * k)} ${y}C${n1(x + lean * .1 - 7 * k)} ${n1(y - h * .4)} ${n1(x + lean * .5 - 6 * k)} ${n1(y - h * .75)} ${n1(tx - 4 * k)} ${n1(ty)}L${n1(tx + 5 * k)} ${n1(ty)}C${n1(x + lean * .5 + 7 * k)} ${n1(y - h * .72)} ${n1(x + lean * .15 + 9 * k)} ${n1(y - h * .4)} ${n1(x + 11 * k)} ${y}Z`, trunk))
  const fr: [number, number][] = [[-150, 58], [-128, -8], [-78, -62], [-30, -80], [58, -74], [126, -14], [150, 52], [70, 84], [-72, 88]]
  fr.forEach(([dx, dy], i) => {
    const ex = tx + dx * k, ey = ty + dy * k, mx = tx + dx * .5 * k, up = ty + (dy * .5 - 52) * k, lo = ty + (dy * .5 - 14) * k
    o.push(P(`M${n1(tx)} ${n1(ty)}Q${n1(mx)} ${n1(up)} ${n1(ex)} ${n1(ey)}Q${n1(mx + 4 * k)} ${n1(lo)} ${n1(tx)} ${n1(ty + 6 * k)}Z`, i % 2 ? leaf2 : leaf))
  })
  for (const [a, b] of [[-8, 8], [7, 10], [0, 16]]) o.push(C(tx + a * k, ty + b * k, 7.5 * k, trunk))
  return o
}
/** Onion dome with finial. */
const dome = (cx: number, base: number, w: number, h: number) => { const a = w / 2; return `M${n1(cx - a * .82)} ${n1(base)}C${n1(cx - a * 1.32)} ${n1(base - h * .42)} ${n1(cx - a * .42)} ${n1(base - h * .72)} ${n1(cx)} ${n1(base - h)}C${n1(cx + a * .42)} ${n1(base - h * .72)} ${n1(cx + a * 1.32)} ${n1(base - h * .42)} ${n1(cx + a * .82)} ${n1(base)}Z` }
/** Pointed Mughal arch. */
const arch = (x: number, base: number, w: number, h: number) => `M${n1(x)} ${n1(base)}V${n1(base - h * .55)}C${n1(x)} ${n1(base - h * .82)} ${n1(x + w * .32)} ${n1(base - h * .88)} ${n1(x + w / 2)} ${n1(base - h)}C${n1(x + w * .68)} ${n1(base - h * .88)} ${n1(x + w)} ${n1(base - h * .82)} ${n1(x + w)} ${n1(base - h * .55)}V${n1(base)}Z`
const ripples = (y0: number, y1: number, c: string, seed: number, n = 26, o = .5): Node[] => { const r = rnd(seed); return Array.from({ length: n }, () => { const y = y0 + (y1 - y0) * r(), k = (y - y0) / (y1 - y0), w = 26 + k * 110 * r() + 14, x = r() * 1200; return P(`M${n1(x)} ${n1(y)}q${n1(w / 2)} ${n1(-2 - k * 3)} ${n1(w)} 0q${n1(-w / 2)} ${n1(2 + k * 3)} ${n1(-w)} 0Z`, c, o) }) }
function peak(cx: number, top: number, w: number, base: number, rock: string, shade: string, snow = '#FFFDF8', snow2 = '#DCE6EC'): Node[] {
  const l = cx - w * .52, r = cx + w * .5, h = base - top, s = .42
  return [
    P(poly(l, base, cx - w * .3, top + h * .5, cx - w * .2, top + h * .42, cx, top, cx + w * .16, top + h * .34, cx + w * .27, top + h * .46, r, base), rock),
    P(poly(cx, top, cx + w * .16, top + h * .34, cx + w * .27, top + h * .46, r, base, cx + w * .06, base, cx - w * .03, top + h * .6, cx + w * .05, top + h * .34), shade),
    P(poly(cx, top, cx + w * .16, top + h * .34, cx + w * .2, top + h * .4, cx + w * .12, top + h * s, cx + w * .08, top + h * .34, cx + w * .02, top + h * .47, cx - w * .04, top + h * .37, cx - w * .1, top + h * .49, cx - w * .13, top + h * .38, cx - w * .21, top + h * .43, cx - w * .2, top + h * .42), snow),
    P(poly(cx, top, cx + w * .16, top + h * .34, cx + w * .2, top + h * .4, cx + w * .12, top + h * s, cx + w * .08, top + h * .34, cx + w * .02, top + h * .47, cx + w * .045, top + h * .3), snow2),
  ]
}
function camel(x: number, y: number, s: number, f: string): Node[] {
  const q = (a: number, b: number) => `${n1(x + a * s)} ${n1(y + b * s)}`
  return [P(`M${q(0, -46)}C${q(6, -62)} ${q(20, -66)} ${q(30, -58)}C${q(36, -84)} ${q(52, -86)} ${q(60, -60)}C${q(70, -60)} ${q(76, -58)} ${q(82, -52)}C${q(92, -50)} ${q(96, -62)} ${q(98, -78)}C${q(99, -88)} ${q(108, -92)} ${q(118, -88)}L${q(126, -83)}L${q(124, -78)}L${q(110, -77)}C${q(110, -56)} ${q(102, -38)} ${q(84, -34)}L${q(80, 0)}L${q(74, 0)}L${q(73, -32)}L${q(69, -32)}L${q(66, 0)}L${q(60, 0)}L${q(62, -34)}C${q(48, -30)} ${q(34, -30)} ${q(24, -34)}L${q(22, 0)}L${q(16, 0)}L${q(15, -30)}L${q(11, -30)}L${q(8, 0)}L${q(2, 0)}L${q(5, -30)}Z`, f)]
}

const make: Record<SceneKey, () => Scene> = {
  dubai() {
    const o: Node[] = [BG('a'), C(600, 330, 190, '#FFE9BD', .55), C(600, 330, 132, '#FFF3D6', .95), cloud(120, 190, .9, '#FFF8EC', .7), cloud(850, 140, 1, '#FFF8EC', .65), ...birds(330, 250, '#A65B4A')]
    const r = rnd(9), tower = (x: number, w: number, h: number, f: string, cap = 0) => { o.push(P(R(x, 560 - h, w, h), f)); if (cap === 1) o.push(P(poly(x, 560 - h, x + w, 560 - h - w * .8, x + w, 560 - h), f)); if (cap === 2) o.push(P(poly(x, 560 - h, x + w / 2, 560 - h - w * 1.3, x + w, 560 - h), f)); if (cap === 3) o.push(P(`M${x} ${560 - h}a${w / 2} ${w / 2} 0 0 1 ${w} 0Z`, f)) }
    for (let x = 0; x < 1200; x += 34) tower(x, 30, 50 + r() * 110, '#EDB79C', Math.floor(r() * 4))
    const mid: [number, number, number, number][] = [[150, 44, 170, 1], [204, 36, 210, 2], [250, 50, 130, 3], [390, 40, 190, 2], [440, 46, 150, 0], [700, 42, 180, 1], [752, 36, 240, 2], [800, 50, 160, 3], [905, 38, 205, 1], [958, 46, 150, 0], [1050, 40, 120, 2]]
    mid.forEach(([x, w, h, c]) => { tower(x, w, h, '#D98F77', c); for (let y = 560 - h + 12; y < 545; y += 14) o.push(P(R(x + 6, y, w - 12, 3), '#F3C3A4', .55)) })
    // the tall tower
    const T = (w: number, y: number, h: number, f: string) => P(R(600 - w / 2, y, w, h), f)
    ;[[92, 455, 105], [74, 385, 75], [58, 315, 75], [43, 245, 75], [30, 185, 65], [18, 130, 60]].forEach(([w, y, h]) => { o.push(T(w, y, h, '#B4604F')); o.push(P(R(600, y, w / 2, h), '#984A40')); for (let k = -w / 2 + 6; k < w / 2; k += 9) o.push(P(R(600 + k, y + 4, 2, h - 4), '#E5A184', .45)) })
    o.push(P(poly(594, 132, 600, 36, 606, 132), '#984A40'))
    // sail-shaped hotel
    o.push(P('M322 566C318 470 332 390 372 330C420 390 446 480 448 566Z', '#FFF4E4'), P('M372 330C420 390 446 480 448 566H392C396 470 390 390 372 330Z', '#F0CDB0'), L('M372 330V296', '#B4604F', 4), L('M326 520H440M328 480H434M336 440H424M346 400H410', '#D98F77', 3, .6))
    o.push(P(hill(570, 14, 5), '#F2BE78'), P(hill(610, 34, 21, 4), '#E9A659'), P('M0 660C180 590 330 600 520 668C700 730 900 640 1200 610V800H0Z', '#DD9147'), P('M520 668C700 730 900 640 1200 610V640C930 680 760 760 560 720C420 690 330 640 180 632C330 622 430 636 520 668Z', '#C97836'), P('M0 742C240 690 420 760 640 756C860 750 1010 700 1200 716V800H0Z', '#C06C32'))
    o.push(...camel(760, 664, .62, '#7A3B2A'), ...camel(860, 652, .62, '#7A3B2A'), ...camel(958, 640, .62, '#7A3B2A'), L('M838 616L862 612M936 604L960 600', '#7A3B2A', 1.5))
    return { grads: [sky('a', [0, '#F7B58C'], [.45, '#FCD3A2'], [1, '#FFE9C8'])], nodes: o }
  },
  jungle() {
    const o: Node[] = [BG('a'), C(600, 280, 170, '#FFF3C9', .5), C(600, 280, 108, '#FFF7DD', .95), P(hill(380, 50, 11, 5), '#C9D9A6'), P(hill(430, 46, 23, 6), '#A9C586'), ...birds(420, 200, '#5E7A45'), ...birds(800, 170, '#5E7A45', .8), P(hill(490, 30, 37, 7), '#86AD69')]
    const r = rnd(5)
    for (let i = 0; i < 26; i++) { const x = i * 48 + r() * 20, h = 70 + r() * 60, y = 540 + r() * 12; o.push(P(R(x - 3, y - h * .5, 6, h * .5), '#6E7F4A'), C(x, y - h * .75, h * .33, '#6D9755'), C(x - h * .2, y - h * .55, h * .25, '#6D9755'), C(x + h * .2, y - h * .58, h * .26, '#5F8A4B')) }
    // river
    o.push(P(R(0, 540, 1200, 260), '#D9C77E'), P('M520 540C580 580 470 620 420 680C380 730 330 770 300 800H900C880 740 770 700 720 650C680 610 700 570 670 540Z', '#BFE0D2'), P('M560 540C610 590 520 630 490 690C470 740 460 770 450 800H560C560 760 580 720 600 680C625 630 640 590 620 540Z', '#DDF0E4', .8))
    // tall trees framing the scene
    const sal = (x: number, w: number, top: number, f: string, g: string) => { o.push(P(`M${x - w} 800C${x - w * .5} 620 ${x - w * .4} 420 ${x - w * .35} ${top}H${x + w * .35}C${x + w * .4} 420 ${x + w * .5} 620 ${x + w} 800Z`, f), P(`M${x} ${top}H${x + w * .35}C${x + w * .4} 420 ${x + w * .5} 620 ${x + w} 800H${x + w * .3}C${x + w * .1} 620 ${x} 420 ${x} ${top}Z`, g)) }
    sal(80, 34, 0, '#8A5A3A', '#70452B'); sal(230, 22, 60, '#9A6A46', '#7D5134'); sal(1120, 36, 0, '#8A5A3A', '#70452B'); sal(980, 22, 70, '#9A6A46', '#7D5134')
    const leaf = (x: number, y: number, k: number, f: string) => o.push(C(x, y, 74 * k, f), C(x + 70 * k, y + 22 * k, 58 * k, f), C(x - 68 * k, y + 26 * k, 56 * k, f), C(x + 20 * k, y + 52 * k, 56 * k, f))
    leaf(60, 60, 1.5, '#4E7F45'); leaf(230, 90, 1, '#5F9151'); leaf(150, 20, 1.2, '#3F6E3B'); leaf(1140, 60, 1.5, '#4E7F45'); leaf(980, 100, 1, '#5F9151'); leaf(1060, 16, 1.2, '#3F6E3B')
    // grass behind the tiger
    const blade = (x: number, y: number, h: number, b: number, w: number, f: string) => o.push(P(`M${n1(x - w)} ${n1(y)}Q${n1(x + b * .3)} ${n1(y - h * .6)} ${n1(x + b)} ${n1(y - h)}Q${n1(x + b * .5)} ${n1(y - h * .5)} ${n1(x + w)} ${n1(y)}Z`, f))
    for (let i = 0; i < 90; i++) blade(r() * 1200, 800, 90 + r() * 90, (r() - .5) * 60, 7, ['#B9A74E', '#A3963F', '#8E9A45'][i % 3])
    // tiger, facing us
    const X = 600, Y = 590, F = '#EE8E2E', D = '#3A241A', W = '#FFF6E6', m = (fn: (s: number) => void) => { fn(-1); fn(1) }
    o.push(P(`M${X - 150} 800C${X - 170} 700 ${X - 120} 640 ${X} 640C${X + 120} 640 ${X + 170} 700 ${X + 150} 800Z`, '#DD7A20'))
    m((s) => o.push(P(`M${X + s * 142} 730Q${X + s * 100} 716 ${X + s * 84} 690Q${X + s * 116} 700 ${X + s * 146} 704Z`, D), P(`M${X + s * 152} 778Q${X + s * 108} 768 ${X + s * 90} 742Q${X + s * 122} 752 ${X + s * 152} 754Z`, D)))
    m((s) => o.push(C(X + s * 78, Y - 78, 33, D), C(X + s * 78, Y - 76, 24, F), C(X + s * 76, Y - 72, 14, W)))
    o.push(P(`M${X} ${Y - 100}C${X + 78} ${Y - 100} ${X + 112} ${Y - 46} ${X + 110} ${Y + 8}C${X + 108} ${Y + 62} ${X + 58} ${Y + 96} ${X} ${Y + 96}C${X - 58} ${Y + 96} ${X - 108} ${Y + 62} ${X - 110} ${Y + 8}C${X - 112} ${Y - 46} ${X - 78} ${Y - 100} ${X} ${Y - 100}Z`, F))
    m((s) => o.push(P(`M${X + s * 108} ${Y + 18}C${X + s * 92} ${Y + 14} ${X + s * 62} ${Y + 18} ${X + s * 50} ${Y + 34}C${X + s * 46} ${Y + 66} ${X + s * 40} ${Y + 82} ${X + s * 34} ${Y + 90}C${X + s * 76} ${Y + 80} ${X + s * 104} ${Y + 54} ${X + s * 108} ${Y + 18}Z`, W), P(`M${X + s * 20} ${Y - 44}C${X + s * 34} ${Y - 60} ${X + s * 62} ${Y - 58} ${X + s * 70} ${Y - 40}C${X + s * 56} ${Y - 46} ${X + s * 36} ${Y - 44} ${X + s * 20} ${Y - 44}Z`, W)))
    o.push(C(X - 25, Y + 46, 32, W), C(X + 25, Y + 46, 32, W), P(`M${X - 28} ${Y + 62}H${X + 28}C${X + 22} ${Y + 92} ${X - 22} ${Y + 92} ${X - 28} ${Y + 62}Z`, W))
    m((s) => o.push(P(`M${X + s * 24} ${Y - 20}C${X + s * 36} ${Y - 36} ${X + s * 58} ${Y - 34} ${X + s * 66} ${Y - 20}C${X + s * 54} ${Y - 8} ${X + s * 34} ${Y - 8} ${X + s * 24} ${Y - 20}Z`, D), C(X + s * 45, Y - 22, 9.5, '#F6D24A'), C(X + s * 45, Y - 22, 4.6, D), C(X + s * 47.5, Y - 25, 2, '#fff')))
    o.push(P(`M${X - 22} ${Y + 14}Q${X} ${Y + 6} ${X + 22} ${Y + 14}Q${X + 14} ${Y + 34} ${X} ${Y + 36}Q${X - 14} ${Y + 34} ${X - 22} ${Y + 14}Z`, '#C4574B'), L(`M${X} ${Y + 36}V${Y + 50}M${X - 26} ${Y + 56}Q${X - 10} ${Y + 62} ${X} ${Y + 50}Q${X + 10} ${Y + 62} ${X + 26} ${Y + 56}`, D, 4))
    // stripes
    o.push(P(`M${X - 7} ${Y - 99}H${X + 7}L${X} ${Y - 58}Z`, D))
    m((s) => o.push(P(`M${X + s * 16} ${Y - 98}Q${X + s * 34} ${Y - 80} ${X + s * 26} ${Y - 62}Q${X + s * 16} ${Y - 78} ${X + s * 16} ${Y - 98}Z`, D), P(`M${X + s * 40} ${Y - 92}Q${X + s * 56} ${Y - 80} ${X + s * 50} ${Y - 64}Q${X + s * 40} ${Y - 76} ${X + s * 40} ${Y - 92}Z`, D),
      P(`M${X + s * 107} ${Y - 30}Q${X + s * 86} ${Y - 28} ${X + s * 76} ${Y - 14}Q${X + s * 94} ${Y - 14} ${X + s * 111} ${Y - 10}Z`, D), P(`M${X + s * 111} ${Y + 6}Q${X + s * 88} ${Y + 6} ${X + s * 74} ${Y + 18}Q${X + s * 94} ${Y + 20} ${X + s * 108} ${Y + 26}Z`, D), P(`M${X + s * 102} ${Y + 42}Q${X + s * 84} ${Y + 38} ${X + s * 70} ${Y + 46}Q${X + s * 82} ${Y + 54} ${X + s * 92} ${Y + 60}Z`, D)))
    m((s) => [0, 8, 16].forEach((k) => o.push(C(X + s * (22 + k), Y + 46 + (k % 16 ? 6 : 0), 2, D))))
    for (let i = 0; i < 110; i++) { const x = r() * 1200, near = Math.abs(x - 600) < 150; blade(x, 804, near ? 50 + r() * 60 : 80 + r() * 120, (r() - .5) * 70, 8, ['#7F9A3E', '#5E8238', '#96A548', '#4C7031'][i % 4]) }
    return { grads: [sky('a', [0, '#F9DC9A'], [.5, '#FCEBBE'], [1, '#EFF0C8'])], nodes: o }
  },
  kerala() {
    const o: Node[] = [BG('a'), C(780, 270, 150, '#FFE3A8', .5), C(780, 270, 92, '#FFF2CF', .95), cloud(160, 170, .9, '#fff', .55), cloud(520, 120, .7, '#fff', .5), P(hill(400, 34, 13, 5, 470), '#B9CFA0'), P(hill(432, 20, 29, 7, 470), '#8FB27A')]
    const r = rnd(31); for (let i = 0; i < 17; i++) { const x = 20 + i * 72 + r() * 26; o.push(...palm(x, 466, 90 + r() * 44, (r() - .5) * 40, '#5D9160', '#8B6B4A', '#4F8255')) }
    o.push(P(R(0, 452, 1200, 18), '#6E9A5D'), P(R(0, 466, 1200, 334), 'url(#w)'), P(poly(690, 470, 870, 470, 960, 800, 600, 800), '#FFF0C4', .35), ...ripples(486, 790, '#FFFDF2', 17, 34, .6), ...ripples(480, 700, '#5BA59A', 41, 22, .35))
    // houseboat
    o.push(P('M300 640C420 652 780 652 920 626C900 676 850 690 800 692H420C360 690 318 672 300 640Z', '#6B3E26'), P('M306 646C430 660 780 660 914 634L908 648C780 672 440 672 316 660Z', '#8A5532'), P(R(424, 566, 400, 78), '#F3DDB3'))
    for (let i = 0; i < 6; i++) o.push(P(arch(440 + i * 63, 636, 44, 60), '#8A5532'), P(arch(446 + i * 63, 636, 32, 50), '#5B9C97'))
    o.push(P('M396 576C420 500 500 470 610 470C730 470 820 496 852 574C760 562 490 562 396 576Z', '#D8A25A'), P('M620 470C730 470 820 496 852 574C790 566 720 564 650 564C680 530 668 494 620 470Z', '#C08944'))
    for (let i = 0; i < 9; i++) o.push(L(`M${430 + i * 50} ${565 - (i % 8 ? 0 : -4)}Q${445 + i * 45} 510 ${520 + i * 24} 474`, '#B27C3B', 2.5, .55))
    o.push(P('M356 640C350 600 380 566 424 560V640Z', '#D8A25A'), P('M824 640V566C860 572 884 600 884 628Z', '#D8A25A'), P('M340 706H880C840 730 400 730 340 706Z', '#3E7F78', .3))
    o.push(...palm(118, 812, 520, 130, '#2F6B45', '#7A5334', '#3E7F52'), ...palm(1110, 820, 440, -120, '#2F6B45', '#7A5334', '#3E7F52'), ...birds(420, 260, '#6F7F63'))
    return { grads: [sky('a', [0, '#F9CF94'], [.6, '#FDE7BC'], [1, '#F3F0D0']), sky('w', [0, '#CDE6CF'], [.4, '#8FCABB'], [1, '#5CADA2'])], nodes: o }
  },
  rajasthan() {
    const S = '#D9874A', S2 = '#C46F38', Hh = '#EDA766', DK = '#8F4526', o: Node[] = [BG('a'), C(860, 250, 160, '#FFE1A6', .5), C(860, 250, 96, '#FFF1CC', .95), ...birds(300, 180, '#A85A3A'), P(hill(500, 30, 19, 5), '#F0BC86')]
    o.push(P('M100 640C200 520 330 500 470 494H860C980 500 1060 540 1130 640Z', '#E0A068'), P('M600 494H860C980 500 1060 540 1130 640H760C740 580 690 520 600 494Z', '#D28C55'))
    const wall = (x: number, y: number, w: number, h: number, f = S) => { o.push(P(R(x, y, w, h), f)); for (let k = x; k < x + w - 6; k += 16) o.push(P(`M${n1(k)} ${y}v-8a5 5 0 0 1 10 0v8Z`, f)) }
    const chh = (x: number, y: number, w: number, f = Hh) => o.push(P(R(x - w / 2, y - w * .62, w * .1, w * .62), S2), P(R(x + w * .4, y - w * .62, w * .1, w * .62), S2), P(R(x - w * .05, y - w * .62, w * .1, w * .62), S2), P(R(x - w * .66, y - w * .72, w * 1.32, w * .12), DK), P(dome(x, y - w * .72, w, w * .62), f), L(`M${x} ${n1(y - w * 1.32)}v${n1(-w * .24)}`, DK, 3))
    const bastion = (x: number, y: number, w: number, h: number) => { o.push(P(`M${x - w * .08} ${y + h}L${x} ${y}H${x + w}L${x + w * 1.08} ${y + h}Z`, S), P(`M${x + w * .6} ${y}H${x + w}L${x + w * 1.08} ${y + h}H${x + w * .62}Z`, S2)); for (let k = x; k < x + w - 6; k += 16) o.push(P(`M${n1(k)} ${y}v-8a5 5 0 0 1 10 0v8Z`, S)); o.push(P(R(x - 3, y + 12, w + 6, 6), Hh)) }
    wall(420, 330, 360, 200); wall(500, 250, 200, 90, Hh); chh(536, 242, 46); chh(664, 242, 46); wall(566, 200, 68, 52, S); chh(600, 192, 62)
    for (let i = 0; i < 5; i++) o.push(P(arch(514 + i * 36, 322, 24, 46), DK), P(arch(519 + i * 36, 322, 14, 34), '#5F2B1A'))
    for (let i = 0; i < 9; i++) o.push(P(arch(434 + i * 38, 400, 24, 40), S2), P(arch(439 + i * 38, 400, 14, 30), DK))
    bastion(200, 420, 90, 150); bastion(330, 370, 96, 180); bastion(780, 360, 96, 190); bastion(920, 420, 96, 160); wall(290, 440, 50, 120, S2); wall(876, 440, 54, 120, S2)
    chh(245, 412, 50); chh(378, 362, 54); chh(828, 352, 54); chh(968, 412, 50); wall(420, 440, 360, 120, S)
    o.push(P(R(420, 452, 360, 6), Hh), P(R(540, 420, 120, 140), Hh), P(arch(558, 560, 84, 124), DK), P(arch(570, 560, 60, 100), '#5F2B1A'), P(R(540, 420, 120, 8), S2))
    for (const x of [440, 480, 520, 680, 720, 760]) o.push(P(arch(x - 9, 520, 18, 34), S2))
    o.push(P('M0 600C200 560 400 556 620 566C860 576 1040 556 1200 590V800H0Z', '#EDB56F'), P('M0 660C220 610 420 640 640 676C860 710 1040 660 1200 640V800H0Z', '#E19F55'), P('M640 676C860 710 1040 660 1200 640V676C1040 710 900 748 720 722C560 700 420 664 250 660C420 648 540 660 640 676Z', '#CF8841'), P('M0 750C260 700 500 770 760 762C940 756 1080 730 1200 740V800H0Z', '#C67A36'))
    o.push(...camel(300, 700, 1.05, '#7B3A22'), P('M340 634l22 -4 14 6 -2 26 -32 0Z', '#C2316A'), C(359, 612, 9, '#7B3A22'), P('M347 610a12 9 0 0 1 24 0Z', '#F2A21B'), P('M350 620h18l4 18h-26Z', '#FFF3DC'))
    return { grads: [sky('a', [0, '#F6A978'], [.5, '#FBCB9A'], [1, '#FFE7C4'])], nodes: o }
  },
  himalaya() {
    const o: Node[] = [BG('a'), C(330, 200, 130, '#FFF1CF', .55), C(330, 200, 76, '#FFFAEA', .95), cloud(760, 150, .9, '#fff', .8), cloud(90, 300, .8, '#fff', .55), ...peak(180, 260, 520, 600, '#B7C3CE', '#9CABB9'), ...peak(1040, 230, 560, 600, '#B7C3CE', '#9CABB9'), ...peak(640, 110, 760, 620, '#8FA3B5', '#74899D'), ...peak(400, 300, 420, 620, '#A2B3C1', '#8799AA'), ...peak(880, 290, 420, 620, '#A2B3C1', '#8799AA'), P(hill(530, 30, 15, 5), '#B8CBA4'), P(hill(580, 26, 27, 6), '#96B487')]
    const r = rnd(77); for (let i = 0; i < 40; i++) { const x = r() * 1200; o.push(...pine(x, 640 + r() * 14 + Math.abs(x - 600) * -.03, 60 + r() * 40, '#6F9A78', '#5E8868')) }
    o.push(P(hill(650, 18, 35, 5), '#A8BF78'), P('M560 800C540 760 640 740 660 712C680 684 600 676 610 652L622 650C624 672 700 680 690 716C680 750 610 760 660 800Z', '#F6E4BF'))
    // cottage
    o.push(P(R(760, 640, 110, 62), '#F7E3C2'), P(R(760, 680, 110, 22), '#B79A7A'), P(poly(742, 644, 815, 590, 888, 644), '#B4553A'), P(poly(815, 590, 888, 644, 840, 644), '#99432D'), P(R(780, 656, 20, 20), '#7A4A32'), P(R(832, 656, 22, 46), '#7A4A32'), P(R(846, 594, 12, 26), '#8F7257'))
    ;[[60, 800, 260], [150, 812, 200], [250, 810, 150], [1140, 806, 270], [1050, 812, 200], [960, 812, 140]].forEach(([x, y, h]) => o.push(...pine(x, y, h, '#3E6E55', '#315B46')))
    // prayer flags
    o.push(L('M0 330Q330 520 700 420T1200 300', '#8A6A55', 2.5)); const fl = ['#2E6DA4', '#FFFDF8', '#C8443A', '#4B8E57', '#F0B429']
    for (let i = 0; i < 26; i++) { const t = i / 25.5, a = t < .583, u = a ? t / .583 : (t - .583) / .417, B = (p0: number, p1: number, p2: number) => (1 - u) ** 2 * p0 + 2 * u * (1 - u) * p1 + u * u * p2, x = a ? B(0, 330, 700) : B(700, 1070, 1200), y = a ? B(330, 520, 420) : B(420, 320, 300); o.push(P(poly(x, y, x + 24, y + 1, x + 22, y + 28, x + 2, y + 29), fl[i % 5])) }
    return { grads: [sky('a', [0, '#BFDDE8'], [.5, '#E3EDE6'], [1, '#FDF0D6'])], nodes: o }
  },
  beach() {
    const o: Node[] = [BG('a'), C(600, 300, 170, '#FFE7AE', .5), C(600, 300, 104, '#FFF5D8', .96), cloud(140, 190, 1, '#fff', .75), cloud(820, 140, .85, '#fff', .7), ...birds(420, 220, '#8A7A66'), P('M760 420C800 380 870 366 930 384C980 366 1060 372 1120 420Z', '#8FB79A'), P('M930 384C980 366 1060 372 1120 420H960C960 404 948 392 930 384Z', '#7AA588'), P(R(0, 418, 1200, 382), 'url(#w)'), P(poly(540, 420, 660, 420, 740, 640, 460, 640), '#FFF5D0', .45), ...ripples(430, 640, '#FFFFFF', 7, 34, .7)]
    // water villas on stilts
    for (const [x, k] of [[90, .8], [210, .92], [350, 1.06]]) { const y = 470 + (k - .8) * 90; o.push(P(R(x + 8 * k, y, 5 * k, 34 * k), '#7A5334'), P(R(x + 84 * k, y, 5 * k, 34 * k), '#7A5334'), P(R(x + 46 * k, y, 5 * k, 34 * k), '#7A5334'), P(R(x - 4, y - 4, 106 * k, 8 * k), '#9A6A42'), P(R(x + 10 * k, y - 38 * k, 78 * k, 36 * k), '#F7E0B8'), P(R(x + 40 * k, y - 30 * k, 18 * k, 28 * k), '#8A5A3A'), P(poly(x - 6 * k, y - 36 * k, x + 49 * k, y - 84 * k, x + 104 * k, y - 36 * k), '#C08A48'), P(poly(x + 49 * k, y - 84 * k, x + 104 * k, y - 36 * k, x + 62 * k, y - 36 * k), '#A87439')) }
    o.push(P(R(0, 478, 470, 7), '#9A6A42'))
    // sailing boat
    o.push(P('M800 520H930C920 546 900 552 880 552H840C820 552 806 540 800 520Z', '#8A4A2C'), L('M862 520V392', '#6B3A24', 5), P('M868 396C920 430 934 470 932 510H868Z', '#FFFDF6'), P('M856 410C826 440 812 476 810 510H856Z', '#F2A24B'), P('M806 556H928C900 566 834 566 806 556Z', '#2F8E8C', .35))
    o.push(P('M0 640C200 600 420 612 640 650C860 690 1040 668 1200 620V800H0Z', '#FFFFFF', .75), P('M0 656C200 616 420 630 640 666C860 704 1040 684 1200 638V800H0Z', '#F7DFAE'), P('M0 720C260 690 460 730 700 742C900 750 1080 720 1200 704V800H0Z', '#EFCB8C'))
    // parasol and loungers
    o.push(L('M640 740L668 610', '#8A5A3A', 6), P('M572 640C590 580 650 556 700 570C750 584 776 624 770 664Z', '#D8486B'), P('M610 648C616 600 650 570 690 568C700 590 690 630 676 652Z', '#FFF6E6'), P('M716 657C730 630 730 596 712 574C754 590 776 626 770 664Z', '#FFF6E6'), P('M560 742l70 4 40 -26 12 6 -42 34 -80 -6Z', '#FFFDF6'), P('M700 752l70 4 40 -26 12 6 -42 34 -80 -6Z', '#FFFDF6'))
    o.push(...palm(1080, 800, 560, -170, '#3E8A5C', '#8A5E3C', '#2F7650'), ...palm(1170, 810, 420, -60, '#4D9A69', '#9A6C46', '#3E8A5C'))
    o.push(P('M250 762l8 -16 8 16 17 2 -13 11 4 17 -16 -9 -16 9 4 -17 -13 -11Z', '#E8794A'))
    return { grads: [sky('a', [0, '#FBC79A'], [.6, '#FFE3BC'], [1, '#FFF3DA']), sky('w', [0, '#A9E0D6'], [.5, '#5CC3BE'], [1, '#8EDCCB'])], nodes: o }
  },
  kashmir() {
    const o: Node[] = [BG('a'), C(840, 190, 120, '#FFF0CB', .6), C(840, 190, 68, '#FFFAEA', .95), cloud(180, 150, .9, '#fff', .75), ...peak(230, 190, 600, 470, '#A9B8C8', '#8FA0B3'), ...peak(980, 220, 560, 470, '#A9B8C8', '#8FA0B3'), ...peak(610, 130, 640, 470, '#8CA0B6', '#73889F'), P(hill(410, 24, 9, 6, 470), '#A9C3A0'), P(hill(436, 14, 25, 8, 470), '#83A883')]
    const r = rnd(3); for (let i = 0; i < 24; i++) { const x = i * 52 + r() * 20, h = 56 + r() * 34; o.push(P(`M${n1(x)} ${n1(468 - h)}C${n1(x + 12)} ${n1(468 - h * .6)} ${n1(x + 10)} 460 ${n1(x)} 468C${n1(x - 10)} 460 ${n1(x - 12)} ${n1(468 - h * .6)} ${n1(x)} ${n1(468 - h)}Z`, i % 4 === 0 ? '#E08A3C' : i % 4 === 2 ? '#C95F35' : '#6E9870')) }
    // houseboats moored on the far bank
    for (const x of [90, 300, 860]) o.push(P(R(x, 430, 170, 34), '#9A5F3A'), P(poly(x - 8, 432, x + 14, 414, x + 156, 414, x + 178, 432), '#7D4528'), ...[0, 1, 2, 3, 4, 5].map((k) => P(arch(x + 10 + k * 26, 458, 16, 22), '#FFE9BE')), P(`M${x - 14} 462H${x + 184}L${x + 170} 478H${x}Z`, '#6B3A22'))
    o.push(P(R(0, 470, 1200, 330), 'url(#w)'), P(poly(560, 470, 650, 470, 720, 640, 470, 640), '#fff', .25), ...ripples(486, 790, '#FFFFFF', 19, 34, .55))
    // shikara
    o.push(P('M250 630C330 668 440 676 600 676C770 676 890 664 980 606C940 690 840 712 760 714H450C360 712 290 690 250 630Z', '#B5472E'), P('M258 640C350 680 460 688 600 688C760 688 880 676 970 620L962 634C870 690 760 702 600 702C450 702 340 692 270 654Z', '#F0B63E'))
    o.push(...[470, 560, 650, 740].map((x) => L(`M${x} 672V566`, '#8A3A22', 6)), P('M440 570C450 536 520 520 606 520C692 520 762 536 772 570Z', '#C8324F'), P('M606 520C692 520 762 536 772 570H650C650 550 634 530 606 520Z', '#A92540'), ...Array.from({ length: 12 }, (_, i) => P(`M${440 + i * 27.7} 568h27.7l-13.8 20Z`, i % 2 ? '#F0B63E' : '#FFF3DC')))
    o.push(P('M480 672V640C480 628 500 626 520 630L560 672Z', '#F0B63E'), P('M560 672C566 640 640 640 650 672Z', '#D9583A'), L('M884 560L820 738', '#7A4A2C', 6), P('M812 730l18 6 -14 44 -18 -8Z', '#7A4A2C'), C(872, 566, 15, '#8A5136'), P('M852 584C868 572 890 578 896 600L900 652H846Z', '#5B6E8E'), P('M856 560a16 13 0 0 1 32 -2Z', '#FFF3DC'), P('M300 736H900C840 758 380 758 300 736Z', '#4B8C93', .28))
    const lotus = (x: number, y: number, k: number) => { o.push(P(`M${x - 44 * k} ${y + 8 * k}a44 12 0 0 0 ${88 * k} 0a44 12 0 0 0 ${-88 * k} 0Z`, '#5E9A6E')); for (const [a, b] of [[-26, -12], [26, -12], [-14, -26], [14, -26], [0, -32]]) o.push(P(`M${x} ${y + 6 * k}Q${n1(x + a * k - 12 * k)} ${n1(y + b * .5 * k)} ${n1(x + a * k)} ${n1(y + b * k)}Q${n1(x + a * k + 12 * k)} ${n1(y + b * .5 * k)} ${x} ${y + 6 * k}Z`, a ? '#F19BB0' : '#F8C0CC')) }
    lotus(150, 730, 1.1); lotus(260, 772, .8); lotus(1040, 744, 1.2); lotus(1140, 700, .7); lotus(60, 660, .6)
    return { grads: [sky('a', [0, '#C7DDE6'], [.5, '#F3E9DC'], [1, '#FFE8CC']), sky('w', [0, '#CFE4E2'], [.5, '#9CCBCB'], [1, '#6FB0B4'])], nodes: o }
  },
  temple() {
    const o: Node[] = [BG('a'), C(420, 250, 150, '#FFE5AF', .5), C(420, 250, 90, '#FFF4D3', .95), P('M560 520L800 200C816 186 842 186 860 202L1140 520Z', '#C6B4B8'), P('M860 202L1140 520H900C900 400 870 290 836 192C846 192 854 196 860 202Z', '#AF9BA4'), cloud(700, 300, .8, '#fff', .7), cloud(120, 160, .8, '#fff', .55), ...birds(240, 330, '#A06B52'), P(hill(500, 24, 33, 6), '#B7CC93')]
    const g = ['#9CBF6C', '#86AF5B', '#74A050', '#5F9045', '#4E803C']
    for (let i = 0; i < 9; i++) { const y = 530 + i * 31, a = 26 * (i % 2 ? 1 : -1); o.push(P(`M0 ${y}C240 ${y - a} 460 ${y + a} 640 ${y}C860 ${y - a} 1020 ${y + a} 1200 ${y - 8}V800H0Z`, '#D7E3A0'), P(`M0 ${y + 7}C240 ${y + 7 - a} 460 ${y + 7 + a} 640 ${y + 7}C860 ${y + 7 - a} 1020 ${y + 7 + a} 1200 ${y - 1}V800H0Z`, g[i % 5])) }
    // meru pagoda
    const cx = 600; o.push(P(R(cx - 120, 560, 240, 44), '#B98B6A'), P(R(cx - 140, 596, 280, 24), '#A37453'), P(R(cx - 92, 536, 184, 30), '#CFA47F'), P(R(cx - 30, 470, 60, 70), '#8E3E2C'), P(arch(cx - 15, 540, 30, 54), '#F0B63E'), P(R(cx - 64, 476, 10, 62), '#7A3324'), P(R(cx + 54, 476, 10, 62), '#7A3324'))
    for (let i = 0; i < 7; i++) { const w = 210 - i * 24, y = 484 - i * 48; o.push(P(`M${cx - w / 2} ${y}C${cx - w * .32} ${y - 8} ${cx - w * .2} ${y - 26} ${cx - w * .13} ${y - 38}H${cx + w * .13}C${cx + w * .2} ${y - 26} ${cx + w * .32} ${y - 8} ${cx + w / 2} ${y}Z`, '#5B3A30'), P(`M${cx} ${y - 38}H${cx + w * .13}C${cx + w * .2} ${y - 26} ${cx + w * .32} ${y - 8} ${cx + w / 2} ${y}H${cx + w * .1}Z`, '#482C25'), P(R(cx - w / 2, y - 1, w, 5), '#D99A3C'), P(R(cx - w * .1, y - 50, w * .2, 13), '#B5472E')) }
    o.push(L(`M${cx} 146V112`, '#D99A3C', 5), C(cx, 110, 6, '#D99A3C'))
    // split gate
    const gate = (s: number) => { const x = cx + s * 210, p: number[] = []; for (const [a, b] of [[0, 640], [0, 440], [16, 452], [16, 476], [34, 488], [34, 516], [54, 528], [54, 560], [76, 572], [76, 640]]) p.push(x + s * a, b); o.push(P(poly(...p), '#C98E66'), P(poly(x + s * 40, 640, x + s * 40, 540, x + s * 54, 552, x + s * 54, 560, x + s * 76, 572, x + s * 76, 640), '#AE7550'), P(poly(x, 520, x + s * 34, 520, x + s * 34, 526, x, 526), '#E5B58B')) }
    gate(-1); gate(1)
    for (const s of [-1, 1]) o.push(L(`M${cx + s * 160} 620V490`, '#8A5A3A', 4), P(`M${cx + s * 160 - 44} 494Q${cx + s * 160} 456 ${cx + s * 160 + 44} 494Z`, s < 0 ? '#F2A21B' : '#FFFDF6'), ...[-38, -20, 0, 20, 38].map((k) => L(`M${cx + s * 160 + k} 494v12`, '#C2316A', 3)))
    o.push(...palm(100, 720, 420, 60, '#3C7A4A', '#7F5637', '#2F6A3F'), ...palm(1110, 730, 460, -70, '#3C7A4A', '#7F5637', '#2F6A3F'), ...palm(1010, 690, 260, 30, '#4F8F58', '#8E6442', '#3C7A4A'))
    return { grads: [sky('a', [0, '#F8B795'], [.5, '#FCD9B0'], [1, '#FFF0D2'])], nodes: o }
  },
  city() {
    const o: Node[] = [BG('a'), C(330, 230, 130, '#FFE7B8', .55), C(330, 230, 78, '#FFF6DC', .95), cloud(700, 130, .9, '#fff', .65), cloud(90, 120, .7, '#fff', .55)], r = rnd(14)
    for (let x = 0; x < 1200; x += 40) { const h = 80 + r() * 150; o.push(P(R(x, 520 - h, 36, h), '#E6C2BE')) }
    for (const [x, w, h, f] of [[60, 60, 230, '#CC9A9C'], [130, 46, 290, '#BD8790'], [186, 70, 190, '#D2A5A2'], [820, 58, 270, '#CC9A9C'], [890, 48, 330, '#BD8790'], [950, 74, 220, '#D2A5A2'], [1040, 52, 290, '#C79296'], [1110, 80, 180, '#D2A5A2']] as const) { o.push(P(R(x, 520 - h, w, h), f)); for (let y = 520 - h + 12; y < 505; y += 16) for (let k = x + 7; k < x + w - 8; k += 13) o.push(P(R(k, y, 7, 8), r() < .6 ? '#FFF0CE' : '#E9BDB4', .8)) }
    // three towers with a sky deck
    for (const x of [430, 550, 670]) { o.push(P(`M${x} 520C${x + 10} 420 ${x + 18} 320 ${x + 24} 230H${x + 74}C${x + 74} 330 ${x + 80} 430 ${x + 86} 520Z`, '#8F5B77'), P(`M${x + 50} 230H${x + 74}C${x + 74} 330 ${x + 80} 430 ${x + 86} 520H${x + 54}C${x + 54} 420 ${x + 52} 320 ${x + 50} 230Z`, '#774862')); for (let y = 250; y < 510; y += 13) o.push(P(R(x + 26 - (y - 230) * .06, y, 24, 4), '#F3CFB8', .75)) }
    o.push(P('M396 214C470 236 760 236 838 196C836 226 800 238 760 238H450C420 238 402 230 396 214Z', '#5F3850'), P('M396 214C470 230 760 230 838 196L836 206C760 240 470 240 400 222Z', '#F2A24B'), ...[470, 540, 610, 690, 750].map((x, i) => C(x, 214 - (i % 2) * 3, 10, '#6E9E6A')))
    o.push(P(R(0, 512, 1200, 16), '#8E6A62'), P(R(0, 526, 1200, 274), 'url(#w)'))
    for (const [x, w, f] of [[430, 86, '#8F5B77'], [550, 86, '#8F5B77'], [670, 86, '#8F5B77'], [130, 46, '#BD8790'], [890, 48, '#BD8790']] as const) o.push(P(R(x, 528, w, 120), f, .22))
    o.push(...ripples(536, 780, '#FFF8E8', 23, 44, .65))
    // supertrees
    const tree = (x: number, y: number, h: number, f: string, g: string) => { const w = h * .34; o.push(P(`M${x - h * .035} ${y}C${x - h * .03} ${y - h * .5} ${x - h * .05} ${y - h * .75} ${x - w} ${y - h}C${x - w * .4} ${y - h * .9} ${x + w * .4} ${y - h * .9} ${x + w} ${y - h}C${x + h * .05} ${y - h * .75} ${x + h * .03} ${y - h * .5} ${x + h * .035} ${y}Z`, f)); for (let i = -4; i <= 4; i++) o.push(L(`M${x} ${y - h * .62}Q${n1(x + i * w * .1)} ${n1(y - h * .86)} ${n1(x + (i * w) / 4)} ${n1(y - h - (4 - Math.abs(i)) * h * .012)}`, g, 3)); o.push(P(`M${x - w} ${y - h}Q${x} ${y - h * 1.1} ${x + w} ${y - h}Q${x} ${y - h * .95} ${x - w} ${y - h}Z`, g)) }
    o.push(P(hill(720, 18, 8, 6), '#8FB47A')); tree(210, 760, 330, '#A34C74', '#D8729A'); tree(90, 790, 240, '#8F3F66', '#C75F8B'); tree(980, 770, 360, '#A34C74', '#D8729A'); tree(1120, 790, 250, '#8F3F66', '#C75F8B'); tree(860, 790, 190, '#B95D85', '#E48BAE'); tree(330, 800, 180, '#B95D85', '#E48BAE')
    o.push(P(hill(762, 14, 18, 7), '#6E9E62'), ...Array.from({ length: 34 }, () => C(r() * 1200, 776 + r() * 20, 12 + r() * 16, r() < .5 ? '#5C8D55' : '#7CAB6A')))
    return { grads: [sky('a', [0, '#F3B9B0'], [.5, '#FBD9BD'], [1, '#FFEFD8']), sky('w', [0, '#F2CDB9'], [.4, '#C9C6C4'], [1, '#9FC3C4'])], nodes: o }
  },
  alps() {
    const o: Node[] = [BG('a'), C(900, 180, 130, '#FFF3D0', .6), C(900, 180, 74, '#FFFBEC', .95), cloud(120, 170, .9, '#fff', .85), cloud(560, 110, .7, '#fff', .8), ...peak(960, 240, 560, 560, '#A9BCC9', '#90A6B5'), ...peak(250, 200, 620, 560, '#A9BCC9', '#90A6B5'), ...peak(600, 90, 620, 580, '#8CA4B5', '#728B9E'), P(hill(470, 34, 45, 5), '#B9D39B'), P(hill(520, 26, 61, 6), '#9CC27F')], r = rnd(8)
    for (let i = 0; i < 26; i++) { const x = r() * 1200; if (Math.abs(x - 600) > 90) o.push(...pine(x, 556 + r() * 16, 54 + r() * 36, '#5F9270', '#4F8061')) }
    // viaduct and red train
    o.push(P(R(0, 566, 1200, 22), '#C9B08E')); for (let i = 0; i < 11; i++) { const x = i * 112 - 10; o.push(P(`M${x} 586H${x + 112}V700H${x + 96}V640A40 40 0 0 0 ${x + 16} 640V700H${x}Z`, i % 2 ? '#BFA581' : '#C9B08E')) }
    o.push(P(R(0, 562, 1200, 6), '#8A7356')); for (let i = 0; i < 4; i++) { const x = 330 + i * 142; o.push(P(`M${x} 514h${i === 3 ? 108 : 134}${i === 3 ? 'c16 2 24 22 26 46' : 'v46'}H${x}Z`, '#C93B32'), P(R(x, 548, i === 3 ? 130 : 134, 6), '#FFF6E6'), ...[0, 1, 2, 3].map((k) => P(R(x + 10 + k * 30, 522, 22, 17), '#FFF0C9')), P(R(x + 4, 508, 126, 6), '#8F2822')) }
    o.push(P(hill(680, 22, 71, 5), '#8DBB67'), P('M0 720C260 676 500 740 760 730C960 722 1100 690 1200 700V800H0Z', '#79AB57'))
    // chalets
    const chalet = (x: number, y: number, k: number) => o.push(P(R(x, y - 60 * k, 130 * k, 60 * k), '#A86A3E'), P(R(x, y - 26 * k, 130 * k, 26 * k), '#FBEBD0'), P(poly(x - 22 * k, y - 54 * k, x + 65 * k, y - 118 * k, x + 152 * k, y - 54 * k), '#6E3F26'), P(poly(x - 4 * k, y - 56 * k, x + 65 * k, y - 104 * k, x + 134 * k, y - 56 * k), '#B97B4B'), ...[14, 54, 94].map((a) => P(R(x + a * k, y - 50 * k, 22 * k, 18 * k), '#FFF0C9')), ...[12, 52, 92].map((a) => P(R(x + a * k, y - 31 * k, 26 * k, 6 * k), '#D8486B')), P(R(x + 54 * k, y - 22 * k, 20 * k, 22 * k), '#6E3F26'))
    chalet(190, 760, 1.15); chalet(850, 768, 1.3); ;[[70, 800, 190], [390, 806, 150], [1110, 806, 230], [1180, 800, 170], [760, 806, 120]].forEach(([x, y, h]) => o.push(...pine(x, y, h, '#3F7758', '#326349')))
    for (let i = 0; i < 40; i++) o.push(C(r() * 1200, 752 + r() * 44, 3 + r() * 2.5, ['#FFFDF6', '#F2B33D', '#E77A95'][i % 3]))
    return { grads: [sky('a', [0, '#B9DCEA'], [.55, '#E6F0EA'], [1, '#FFF3D9'])], nodes: o }
  },
  taj() {
    const W = '#FFFBF3', S = '#EBDCCB', K = '#C8B09C', o: Node[] = [BG('a'), C(600, 270, 210, '#FFE9C2', .5), C(600, 270, 150, '#FFF3D8', .7), ...birds(270, 200, '#B07A6A'), ...birds(900, 160, '#B07A6A', .8), P(hill(520, 14, 6, 7), '#CBBF9B')], r = rnd(12)
    for (let i = 0; i < 30; i++) { const x = i * 42 + r() * 16; if (Math.abs(x - 600) > 300) o.push(C(x, 526, 22 + r() * 16, i % 2 ? '#8FA874' : '#7F9A68')) }
    const minar = (x: number, h: number) => { o.push(P(poly(x - 10, 530, x - 7, 530 - h, x + 7, 530 - h, x + 10, 530), W), P(poly(x, 530, x, 530 - h, x + 7, 530 - h, x + 10, 530), S)); for (const k of [.33, .66, 1]) o.push(P(R(x - 12, 530 - h * k, 24, 6), K)); o.push(P(R(x - 7, 516 - h, 14, 16), S), P(dome(x, 518 - h, 18, 22), W), L(`M${x} ${497 - h}v-12`, '#C79A4A', 2.5)) }
    minar(310, 260); minar(890, 260); minar(376, 220); minar(824, 220)
    o.push(P(R(270, 526, 660, 22), S), P(R(270, 526, 660, 6), W), P(poly(410, 526, 410, 380, 430, 362, 770, 362, 790, 380, 790, 526), W), P(poly(690, 362, 770, 362, 790, 380, 790, 526, 690, 526), S))
    for (const x of [430, 716]) for (const y of [450, 520]) o.push(P(arch(x, y, 50, 62), S), P(arch(x + 7, y, 36, 50), K)); for (const x of [494, 676]) for (const y of [450, 520]) o.push(P(arch(x, y, 24, 58), K))
    o.push(P(R(526, 336, 148, 190), W), P(R(526, 336, 148, 8), K), P(arch(542, 526, 116, 168), S), P(arch(556, 526, 88, 142), K), P(arch(578, 526, 44, 84), '#A48A76'))
    for (const x of [410, 526, 674, 790]) o.push(P(R(x - 4, x === 410 || x === 790 ? 350 : 316, 8, 180), S), C(x, x === 410 || x === 790 ? 348 : 312, 6, W))
    for (const x of [480, 720]) o.push(P(R(x - 26, 326, 52, 38), S), ...[-18, -4, 10].map((k) => P(arch(x + k, 362, 9, 28), K)), P(R(x - 31, 320, 62, 7), W), P(dome(x, 322, 54, 50), W), P(`M${x} 272C${x + 12} 286 ${x + 36} 300 ${x + 22} 322H${x + 6}Z`, S), L(`M${x} 272v-16`, '#C79A4A', 3))
    o.push(P(R(536, 280, 128, 58), W), P(R(610, 280, 54, 58), S), P(R(530, 276, 140, 8), K), P(dome(600, 280, 160, 172), W), P('M600 108C632 156 706 190 666 280H620C650 220 632 160 600 108Z', S), L('M600 110V62', '#C79A4A', 4), C(600, 84, 6, '#C79A4A'), C(600, 68, 4, '#C79A4A'))
    // garden and long pool
    o.push(P(R(0, 546, 1200, 254), '#B9CB8B'), P(poly(520, 548, 680, 548, 900, 800, 300, 800), '#EAD9BC'), P(poly(552, 548, 648, 548, 800, 800, 400, 800), 'url(#w)'))
    o.push(P('M600 762C586 720 560 690 580 636H620C640 690 614 720 600 762Z', W, .55), P(R(560, 552, 80, 84), W, .5), P(poly(590, 548, 610, 548, 612, 640, 588, 640), K, .25), L('M480 670H720M440 736H760', '#fff', 2, .6))
    for (let i = 0; i < 6; i++) { const k = i / 5, y = 566 + k * k * 210, h = 62 + k * 130, dx = 100 + k * k * 260 + k * 30; for (const s of [-1, 1]) { const x = 600 + s * dx; o.push(P(`M${n1(x)} ${n1(y - h)}C${n1(x + h * .17)} ${n1(y - h * .5)} ${n1(x + h * .15)} ${n1(y - 6)} ${n1(x)} ${n1(y)}C${n1(x - h * .15)} ${n1(y - 6)} ${n1(x - h * .17)} ${n1(y - h * .5)} ${n1(x)} ${n1(y - h)}Z`, '#4F8157'), P(`M${n1(x)} ${n1(y - h)}C${n1(x + h * .17)} ${n1(y - h * .5)} ${n1(x + h * .15)} ${n1(y - 6)} ${n1(x)} ${n1(y)}Z`, '#3F6E49')) } }
    for (let i = 0; i < 44; i++) { const s = i % 2 ? 1 : -1, y = 640 + r() * 156, x = 600 + s * (260 + (y - 560) * .9 + r() * 260); o.push(C(x, y, 4 + r() * 4, ['#E77A95', '#F2B33D', '#FFFDF6'][i % 3])) }
    return { grads: [sky('a', [0, '#F6BFA8'], [.5, '#FCDDBF'], [1, '#FFF1DB']), sky('w', [0, '#DCE9E2'], [1, '#8FC2C4'])], nodes: o }
  },
  voyage() {
    const o: Node[] = [BG('a'), C(600, 330, 200, '#FFE9B8', .5), C(600, 330, 130, '#FFF5D9', .95), cloud(90, 230, 1, '#fff', .8), cloud(840, 170, 1.05, '#fff', .75), cloud(520, 520, .8, '#fff', .55), P(hill(560, 40, 17, 5), '#F0C9A0'), P(hill(600, 36, 31, 6), '#E2AE86'), P(hill(650, 30, 43, 5), '#A9C08A'), P(hill(700, 24, 51, 6), '#86A972')]
    const balloon = (x: number, y: number, k: number, a: string, b: string, c: string) => {
      const q = (u: number, v: number) => `${n1(x + u * k)} ${n1(y + v * k)}`, half = (w: number) => `M${q(0, -100)}C${q(w * 1.32, -100)} ${q(w * 1.36, 10)} ${q(w * .2, 100)}H${n1(x - w * .2 * k)}C${q(-w * 1.36, 10)} ${q(-w * 1.32, -100)} ${q(0, -100)}Z`
      o.push(P(half(82), a), P(half(54), b), P(half(24), a), P(`M${q(0, -100)}C${q(108, -100)} ${q(112, 10)} ${q(16, 100)}H${n1(x)}C${q(70, 20)} ${q(66, -60)} ${q(0, -100)}Z`, '#5B1F2E', .13), P(`M${q(-86, -14)}C${q(-50, 6)} ${q(50, 6)} ${q(86, -14)}L${q(80, 10)}C${q(46, 28)} ${q(-46, 28)} ${q(-80, 10)}Z`, c, .9), L(`M${q(-15, 100)}L${q(-11, 128)}M${q(15, 100)}L${q(11, 128)}`, '#7A4A32', 2.5 * k), P(`M${q(-14, 126)}H${n1(x + 14 * k)}L${q(11, 148)}H${n1(x - 11 * k)}Z`, '#9A6238'))
    }
    balloon(600, 300, 1.55, '#C2316A', '#F6B73C', '#FFF6E6'); balloon(270, 400, .85, '#E8794A', '#FFF1D6', '#8A1F55'); balloon(950, 420, .95, '#2E8C86', '#FBE3B4', '#F2A21B'); balloon(1090, 270, .45, '#F2A21B', '#FFF1D6', '#C2316A'); balloon(130, 240, .4, '#8A1F55', '#F7C9D6', '#F2A21B')
    // paper plane and its route
    o.push(L('M60 120C200 60 330 90 420 150', '#C98A5A', 3, .0), ...Array.from({ length: 13 }, (_, i) => { const t = i / 13, x = (1 - t) ** 2 * 690 + 2 * t * (1 - t) * 800 + t * t * 925, y = (1 - t) ** 2 * 150 + 2 * t * (1 - t) * 70 + t * t * 92; return C(x, y, 3.2, '#B86A45', .8) }), P('M940 78L1010 100L948 116L956 100Z', '#FFFDF8'), P('M956 100L1010 100L948 116Z', '#E9CDB4'))
    // fort, palms and pines on the horizon
    o.push(P('M430 690V640h12v-10h12v10h16v-10h12v10h16V606h14v-9h12v9h14v-9h12v9h14v34h16v-10h12v10h16v-10h12v10h12v50Z', '#C4774C'), P(dome(520, 600, 40, 40), '#D98F5F'), P(arch(505, 692, 34, 52), '#8A4A2E'), ...palm(790, 712, 130, 20, '#4F8A5C', '#8A6242', '#3F7A4E'), ...palm(850, 716, 96, -14, '#4F8A5C', '#8A6242', '#3F7A4E'))
    ;[[120, 730, 90], [170, 736, 70], [1040, 728, 96], [1090, 734, 72], [1000, 736, 60]].forEach(([x, y, h]) => o.push(...pine(x, y, h, '#5C8A62', '#4B7852')))
    o.push(P('M0 740C200 706 420 760 640 744C860 728 1020 760 1200 730V800H0Z', '#6E9A60'), P('M500 800C520 776 610 772 590 752C580 742 550 744 556 736L566 735C566 742 610 742 616 754C626 776 560 780 580 800Z', '#F3E0B8'))
    return { grads: [sky('a', [0, '#F9BE95'], [.5, '#FDDDB4'], [1, '#FFF1D8'])], nodes: o }
  },
}
const cache = new Map<SceneKey, Scene>()
export function scene(k: SceneKey): Scene { let s = cache.get(k); if (!s) cache.set(k, (s = (make[k] || make.voyage)())); return s }
export const SCENE_NAMES: Record<SceneKey, string> = { dubai: 'Desert city', jungle: 'Tiger forest', kerala: 'Backwaters', rajasthan: 'Desert fort', himalaya: 'Himalaya', beach: 'Island beach', kashmir: 'Dal Lake', temple: 'Bali temple', city: 'Bay skyline', alps: 'Alpine railway', taj: 'Taj Mahal', voyage: 'Balloons' }
