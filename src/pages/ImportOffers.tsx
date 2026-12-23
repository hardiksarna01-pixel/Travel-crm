import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ArrowRight, Check, FileText, FileUp, Pencil, Sparkles, TriangleAlert, Undo2, X } from 'lucide-react'
import { fmtDate, money, num, phoneDigits, plural, todayIST, uid } from '../../shared/format'
import { openDates, readText, shown, UNITS, type Draft, type Sender, type Vendor } from '../../shared/vendor'
import { api } from '../lib/api'
import { ago, oops, toast, useApp } from '../lib/app'
import { aiRead, readVendorFile, VENDOR_TYPES, type Read } from '../lib/vendorFiles'
import { Area, Btn, confirmBox, In, Page, Pick } from '../ui/kit'
import { OfferForm, useVendors, what } from '../ui/Offers'

interface Item { id: string; read: string; from: string; on: boolean; d: Draft }
interface Group { key: string; sender: Sender; /** A saved vendor's id, or "new". */ vendor: string; items: Item[] }
interface Verdict { same: { id: string; title: string; price: number; currency: string; updated_at: string; unchanged: boolean } | null; rivals: { id: string; vendor_name: string; title: string; nights: number | null; price: number }[]; count: number; inr: number | null }
interface Past { id: string; name: string; added: number; updated: number; here: number; undone_at: string | null; created_at: string; user_name: string | null }
const key = (s: string) => s.toLowerCase().replace(/\b(pvt|ltd|llp|private|limited|the|and)\b/g, '').replace(/[^a-z0-9]+/g, '')
const find = (s: Sender, all: Vendor[]) => { const p = phoneDigits(s.phone); return all.find((v) => (p.length >= 11 && phoneDigits(v.phone) === p) || (s.email && v.email.toLowerCase() === s.email.toLowerCase()) || (key(s.name).length > 3 && key(v.name) === key(s.name)))?.id || '' }

export default function ImportOffers() {
  const { ai, can } = useApp(), qc = useQueryClient(), vs = useVendors(), all = vs.data || [], costs = can('costing.view')
  const [text, setText] = useState(''), [reads, setReads] = useState<Read[]>([]), [groups, setGroups] = useState<Group[]>([]), [busy, setBusy] = useState(false), [aiBusy, setAi] = useState<string[]>([]), [over, setOver] = useState(false), [edit, setEdit] = useState<Item | null>(null), [saving, setSaving] = useState(false), [done, setDone] = useState<{ id: string[]; added: number; updated: number } | null>(null)
  const input = useRef<HTMLInputElement>(null), past = useQuery({ queryKey: ['offer-imports'], queryFn: () => api.get<Past[]>('/vendors/imports') })
  const place = (r: Read, old: Group[]) => {
    const g = old.map((x) => ({ ...x, items: x.items.filter((i) => i.read !== r.id) }))
    for (const b of r.batches) {
      const vendor = find(b.sender, all), k = vendor || key(b.sender.name) || phoneDigits(b.sender.phone) || `file:${r.id}`, items = b.offers.map((d) => ({ id: uid(), read: r.id, from: r.name, on: true, d })), at = g.find((x) => x.key === k || (vendor && x.vendor === vendor))
      if (at) { at.items = [...at.items, ...items]; at.sender = { name: at.sender.name || b.sender.name, phone: at.sender.phone || b.sender.phone, email: at.sender.email || b.sender.email } } else g.push({ key: k, sender: b.sender, vendor: vendor || 'new', items })
    }
    return g.filter((x) => x.items.length)
  }
  const take = (list: Read[]) => { setDone(null); setReads((o) => [...o.filter((x) => !list.some((y) => y.id === x.id)), ...list]); setGroups((o) => list.reduce((g, r) => place(r, g), o)); return list }
  const viaAi = async (r: Read) => { setAi((x) => [...x, r.id]); try { const batches = await aiRead(r), n = batches.reduce((s, b) => s + b.offers.length, 0); take([{ ...r, batches, problem: n ? '' : 'none', note: n ? 'Read by AI. Check prices and dates.' : 'The AI found no package or rate in this.' }]) } catch (e) { oops(e) } finally { setAi((x) => x.filter((y) => y !== r.id)) } }
  const files = async (l: Iterable<File>) => { const fs = [...l]; if (!fs.length) return; setBusy(true); try { const got: Read[] = []; for (const f of fs) got.push(...await readVendorFile(f)); take(got); if (ai) for (const r of got.filter((x) => x.problem === 'scan')) await viaAi(r) } finally { setBusy(false) } }
  const paste = () => { const b = readText(text, 'Pasted message', todayIST()), r: Read = { id: uid(), name: 'Pasted message', text, batches: b, problem: b.length ? '' : 'none', note: '' }; take([r]); if (b.length) setText(''); else if (!ai) toast('No package or rate was found. Include a destination and a price.', 'bad') }
  useEffect(() => { if (vs.data) setGroups((g) => g.map((x) => x.vendor === 'new' ? { ...x, vendor: find(x.sender, vs.data) || 'new' } : x)) }, [vs.data])

  /* What we already hold is checked as the list changes. */
  const flat = useMemo(() => groups.flatMap((g) => g.items.map((i) => ({ i, vendor_id: g.vendor === 'new' ? '' : g.vendor }))), [groups]), sig = JSON.stringify(flat.map((x) => [x.i.id, x.vendor_id, x.i.d.price, x.i.d.title, x.i.d.destination, x.i.d.nights, x.i.d.departures.length]))
  const chk = useQuery({ queryKey: ['offer-check', sig], enabled: flat.length > 0, placeholderData: (p) => p, queryFn: async () => { const m: Record<string, Verdict> = {}; for (let n = 0; n < flat.length; n += 60) { const part = flat.slice(n, n + 60); (await api.post<Verdict[]>('/vendors/check', { items: part.map((x) => ({ ...x.i.d, raw: '', days: [], vendor_id: x.vendor_id })) })).forEach((v, k) => { m[part[k].i.id] = v }) } return m } })
  const setItem = (id: string, p: Partial<Item>) => setGroups((g) => g.map((x) => ({ ...x, items: x.items.map((i) => i.id === id ? { ...i, ...p } : i) }))), setGroup = (k: string, p: Partial<Group>) => setGroups((g) => g.map((x) => x.key === k ? { ...x, ...p } : x))
  const chosen = flat.filter((x) => x.i.on), unnamed = groups.filter((g) => g.vendor === 'new' && !g.sender.name.trim() && g.items.some((i) => i.on)), reset = () => { setReads([]); setGroups([]); setText('') }
  const refresh = () => { for (const k of ['offers', 'vendors', 'have', 'offer-imports', 'offer-check']) qc.invalidateQueries({ queryKey: [k] }) }
  const save = async () => {
    if (unnamed.length) return toast('Give each new vendor a name first.', 'bad')
    setSaving(true); const sum = { id: [] as string[], added: 0, updated: 0 }; let left = groups
    try {
      for (const g of groups) {
        const l = g.items.filter((i) => i.on), name = [...new Set(l.map((i) => i.from))].slice(0, 3).join(', '); let iid: string | undefined, vid = g.vendor === 'new' ? undefined : g.vendor
        for (let n = 0; n < l.length; n += 40) { const r = await api.post<{ import_id: string; vendor_id: string; added: number; updated: number }>('/vendors/import', { import_id: iid, name: `${g.vendor === 'new' ? g.sender.name : all.find((v) => v.id === g.vendor)?.name}: ${name}`.slice(0, 200), vendor_id: vid, vendor: vid ? undefined : { ...g.sender, contact: '', city: '', notes: '' }, offers: l.slice(n, n + 40).map((i) => ({ ...i.d, raw: (i.d.raw || '').slice(0, 20000) })) }); iid = r.import_id; vid = r.vendor_id; if (!sum.id.includes(iid)) sum.id.push(iid); sum.added += r.added; sum.updated += r.updated }
        left = left.filter((x) => x.key !== g.key); setGroups(left)
      }
      setDone(sum); reset(); window.scrollTo(0, 0)
    } catch (e) { oops(e); if (sum.id.length) setDone(sum) } finally { setSaving(false); refresh() }
  }
  const undo = async (ids: string[], name: string) => { if (!await confirmBox('Take back this import?', `New packages from ${name} are deleted. Rates that were updated go back to what they were.`, 'Take back')) return; try { let a = 0, b = 0; for (const id of ids) { const r = await api.del<{ removed: number; restored: number }>(`/vendors/imports/${id}`); a += r.removed; b += r.restored } toast([a && `${plural(a, 'package')} removed`, b && `${plural(b, 'rate')} put back`].filter(Boolean).join(', ') || 'Taken back'); setDone(null); refresh() } catch (e) { oops(e) } }
  const stuck = reads.filter((r) => r.problem), drop = { onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(true) }, onDragLeave: () => setOver(false), onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(false); files(e.dataTransfer.files) } }
  return (
    <Page back={['/vendors', 'Vendors']} title="Import vendor packages" sub="Several packages and several vendors at once. Nothing is saved until you have checked it.">
      {done && <section className="card p-5 mb-5"><h2 className="flex items-center gap-2"><span className="w-7 h-7 rounded-full bg-leaf-t text-leaf grid place-items-center"><Check size={17} /></span>{[done.added && `${plural(done.added, 'package')} added`, done.updated && `${plural(done.updated, 'rate')} updated`].filter(Boolean).join(', ') || 'Saved'}</h2><p className="text-ink2 mt-1">They are suggested from now on when someone plans a matching trip.</p><div className="flex flex-wrap gap-2 mt-4"><Link to="/vendors" className="btn btn-p">See vendor packages<ArrowRight size={17} /></Link><Btn kind="g" icon={<Undo2 size={17} />} onClick={() => undo(done.id, 'this import')}>Take back</Btn></div></section>}

      <div {...drop} className="grid lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-4 items-stretch">
        <section className="card p-4 flex flex-col"><Area label="Paste a message" rows={groups.length ? 4 : 9} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Bali fixed departure 6N/7D\nRs 54,999 per person twin sharing\nDates: 12, 19, 26 Jan\n…'} hint="WhatsApp, email or a broadcast list. Several packages can be pasted together." /><Btn kind="p" className="mt-3 self-start" disabled={text.trim().length < 10} onClick={paste}>Read message</Btn></section>
        <section className={`rounded-2xl border-2 border-dashed p-6 grid place-content-center text-center justify-items-center transition-colors ${over ? 'border-jamun bg-jamun-t' : 'border-line2 bg-card'}`}><FileUp size={28} className="text-jamun mb-2" /><Btn busy={busy} onClick={() => input.current?.click()}>Choose files</Btn><p className="text-ink2 mt-2.5 text-pretty max-w-xs">Or drop them here. PDF, Word, Excel, CSV, an exported WhatsApp chat{ai ? ', photos and scans' : ''}. As many as you like.</p>{!ai && <p className="text-ink3 text-[14.5px] mt-1.5 max-w-xs">Photos and scanned PDFs need the AI key, which an admin adds in Netlify.</p>}<input ref={input} type="file" hidden multiple accept={VENDOR_TYPES} onChange={(e) => { files([...(e.target.files || [])]); e.target.value = '' }} /></section>
      </div>

      {(stuck.length > 0 || aiBusy.length > 0) && <section className="card divide-y divide-line mt-4">{reads.filter((r) => r.problem || aiBusy.includes(r.id)).map((r) => <div key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3"><FileText size={18} className="text-ink3 shrink-0" /><div className="grow min-w-48"><b className="font-medium block break-words">{r.name}</b><span className="text-[14.5px] text-ink2">{aiBusy.includes(r.id) ? 'AI is reading this. It can take a minute.' : r.note || 'No package with a destination and a price was found.'}</span></div>{ai && (r.text || r.file) && <Btn sm busy={aiBusy.includes(r.id)} icon={<Sparkles size={15} />} onClick={() => viaAi(r)}>Read with AI</Btn>}<Btn kind="g" sm aria-label={`Remove ${r.name}`} icon={<X size={16} />} onClick={() => setReads((o) => o.filter((x) => x.id !== r.id))} /></div>)}</section>}

      {groups.length > 0 && <div className="grid gap-6 mt-7">{groups.map((g) => <section key={g.key}>
        <div className="flex flex-wrap items-end gap-3 mb-3"><Pick wrap="w-64" label="Vendor" value={g.vendor} onChange={(e) => setGroup(g.key, { vendor: e.target.value })}><option value="new">New vendor</option>{all.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Pick>{g.vendor === 'new' && <><In wrap="w-60" label="Name" value={g.sender.name} onChange={(e) => setGroup(g.key, { sender: { ...g.sender, name: e.target.value } })} /><In wrap="w-44" label="Phone" type="tel" value={g.sender.phone} onChange={(e) => setGroup(g.key, { sender: { ...g.sender, phone: e.target.value } })} /></>}
          {ai && [...new Set(g.items.map((i) => i.read))].length === 1 && (() => { const r = reads.find((x) => x.id === g.items[0].read); return r && r.text && !r.note ? <Btn kind="g" busy={aiBusy.includes(r.id)} icon={<Sparkles size={16} />} onClick={() => viaAi(r)}>Read again with AI</Btn> : null })()}</div>
        <div className="card divide-y divide-line">{g.items.map((i) => { const o = i.d, v = chk.data?.[i.id], open = openDates(o), best = v?.rivals[0], per = best && v?.inr && best.price && (best.nights || null) === o.nights ? Math.round(best.price - v.inr) : 0, warn = [!o.price && 'No price found', !o.destination && 'No destination found', o.kind === 'package' && o.nights === null && 'Number of nights not found', o.departures.length > 0 && !open.length && 'All dates are in the past'].filter(Boolean)
          return <div key={i.id} className={`grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 px-4 py-3 items-start ${i.on ? '' : 'opacity-55'}`}><input type="checkbox" className="w-4.5 h-4.5 mt-1 accent-jamun" aria-label={`Import ${o.title}`} checked={i.on} onChange={(e) => setItem(i.id, { on: e.target.checked })} />
            <div className="min-w-0 leading-snug"><button type="button" className="font-medium text-left hover:text-jamun" onClick={() => setEdit(i)}>{o.title}</button><p className="text-[14.5px] text-ink2">{[what({ ...o, departures: [] }), open.length > 0 && `${plural(open.length, 'departure')} from ${fmtDate(open[0].date)}`, o.valid_to && `valid till ${fmtDate(o.valid_to)}`, o.days.length > 1 && `${o.days.length}-day plan`, o.inclusions.length > 0 && plural(o.inclusions.length, 'inclusion')].filter(Boolean).join(', ')}</p>
              {warn.length > 0 && <p className="text-[14.5px] text-[#8a5a00] flex gap-1.5 mt-0.5"><TriangleAlert size={14} className="shrink-0 mt-[3px]" />{warn.join('. ')}</p>}
              {v?.same ? <p className="text-[14.5px] mt-0.5 text-jamun">{v.same.unchanged ? `Already saved, no change since ${fmtDate(v.same.updated_at.slice(0, 10))}` : costs && v.same.price && o.price && (v.same.price !== o.price || v.same.currency !== o.currency) ? `Already saved. Rate changes from ${shown(v.same)} to ${shown(o)}` : 'Already saved. Dates and details are updated'}</p> : null}
              {best && <p className="text-[14.5px] mt-0.5 text-ink2">{best.vendor_name} has {best.nights && best.nights !== o.nights ? `${plural(best.nights, 'night')} ` : 'this '}at {money(best.price)}{per ? <>, <span className={per < 0 ? 'text-chili' : 'text-leaf'}>{money(Math.abs(per))} {per < 0 ? 'less' : 'more'}</span></> : ''}{v!.count > 1 ? `. ${plural(v!.count - 1, 'other vendor package')} to compare` : ''}</p>}</div>
            <div className="text-right flex flex-col items-end gap-1.5"><div className="leading-tight">{o.price > 0 && <><b className="num text-[16px]">{shown(o)}</b><span className="block text-[13px] text-ink3">{UNITS[o.unit]}</span></>}</div><Btn sm kind="g" icon={<Pencil size={14} />} onClick={() => setEdit(i)}>Check</Btn></div></div> })}</div></section>)}
        <div className="sticky bottom-[calc(58px+env(safe-area-inset-bottom))] md:bottom-3 z-20 -mx-4 md:mx-0 bg-card md:rounded-2xl border-t md:border border-line shadow-pop px-4 py-3 flex flex-wrap items-center gap-3"><span className="grow text-ink2 max-sm:basis-full">{[`${num(chosen.length)} of ${num(flat.length)} selected`, chosen.filter((x) => chk.data?.[x.i.id]?.same).length && `${num(chosen.filter((x) => chk.data?.[x.i.id]?.same).length)} already saved`].filter(Boolean).join(', ')}</span><Btn disabled={saving} onClick={reset}>Clear</Btn><Btn kind="p" busy={saving} disabled={!chosen.length} onClick={save}>Save {plural(chosen.length, 'package')}</Btn></div></div>}

      {!groups.length && !!past.data?.length && <><h2 className="mt-8 mb-3">Past imports</h2><div className="card divide-y divide-line">{past.data.map((p) => <div key={p.id} className="flex items-center gap-3 px-4 py-3"><div className="grow min-w-0"><b className="font-medium block truncate">{p.name}</b><span className="text-[14.5px] text-ink2">{[p.added && `${num(p.added)} added`, p.updated && `${num(p.updated)} updated`].filter(Boolean).join(', ')}. {p.user_name ? `${p.user_name}, ` : ''}{ago(p.created_at)}</span></div>{p.undone_at ? <span className="text-ink3 text-[14.5px]">Taken back</span> : p.here > 0 && <Btn sm kind="g" icon={<Undo2 size={16} />} onClick={() => undo([p.id], p.name)}>Take back</Btn>}</div>)}</div></>}
      {edit && <OfferForm draft={edit.d} onClose={() => setEdit(null)} onDraft={(d) => { setItem(edit.id, { d }); setEdit(null) }} />}
    </Page>
  )
}
