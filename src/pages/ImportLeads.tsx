import { useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ArrowRight, Check, ChevronDown, ClipboardPaste, Download, FileSpreadsheet, TriangleAlert, Undo2, X } from 'lucide-react'
import { STAGE_LABEL, STAGES, type Stage } from '../../shared/types'
import { detectPlatform, guessTargets, headerRow, norm, orders, readRow, readStage, TARGETS, type ReadRow, type Target } from '../../shared/exchange'
import { parseDelimited, toCsv } from '../../shared/xlsx'
import { rateFor } from '../../shared/currency'
import type { Order } from '../../shared/dates'
import { fmtDate, num, plural, todayIST } from '../../shared/format'
import { KINDS } from '../../shared/kinds'
import { api, download } from '../lib/api'
import { ago, oops, toast, useApp } from '../lib/app'
import { readTables, SHEET_TYPES, type Table } from '../lib/sheets'
import { Area, Btn, confirmBox, Modal, Page, Pick, Seg } from '../ui/kit'

interface Sheet { id: number; name: string; from: string; head: string[]; rows: unknown[][]; map: Target[]; travel: Order; created: Order; ambiguous: boolean; open: boolean }
interface Ready { s: Sheet; i: number; r: ReadRow; brand_id: string; owner_id: string | null }
interface Done { added: number; filled: number; skipped: { cells: unknown[]; head: string[]; why: string }[]; id: string; failed: string }
interface Past { id: string; name: string; added: number; updated: number; skipped: number; here: number; undone_at: string | null; created_at: string; user_name: string | null }
let seq = 0
const names = (l: [string, number][]) => l.slice(0, 5).map(([n, k]) => `${n} (${num(k)})`).join(', ') + (l.length > 5 ? ` and ${l.length - 5} more` : '')
const text = (v: unknown) => v instanceof Date ? fmtDate(v.toISOString()) : String(v ?? '')

function makeSheet(t: Table): Sheet | null {
  const h = headerRow(t.rows), head = t.rows[h].map((x) => text(x).trim()), rows = t.rows.slice(h + 1); if (!rows.length) return null
  const map = guessTargets(head), o = orders(rows, map), slash = (k: Target) => rows.some((r) => /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/.test(text(r[map.indexOf(k)])))
  return { id: ++seq, name: t.name, from: detectPlatform(head), head, rows, map, ...o, ambiguous: slash('travel_date') || slash('created_at'), open: !map.some((k) => k === 'phone' || k === 'email') }
}

export default function ImportLeads() {
  const { brands, users, me, can, settings } = useApp(), qc = useQueryClient(), input = useRef<HTMLInputElement>(null)
  const active = brands.filter((b) => b.active && (me.all_brands || me.brand_ids.includes(b.id))), team = users.filter((u) => u.active)
  const [sheets, setSheets] = useState<Sheet[]>([]), [over, setOver] = useState(false), [reading, setReading] = useState(false), [paste, setPaste] = useState<string | null>(null)
  const [brand, setBrand] = useState(active[0]?.id || ''), [owner, setOwner] = useState(can('leads.assign') ? 'share' : me.id), [dup, setDup] = useState<'fill' | 'skip' | 'add'>('fill'), [stages, setStages] = useState<Record<string, Stage>>({})
  const [show, setShow] = useState<'all' | 'check'>('all'), [progress, setProgress] = useState<number | null>(null), [done, setDone] = useState<Done | null>(null)
  const past = useQuery({ queryKey: ['imports'], queryFn: () => api.get<Past[]>('/leads/imports') })
  const put = (t: Table[]) => { const s = t.map(makeSheet).filter((x) => !!x); if (!s.length) return toast('No rows were found below the column names.', 'bad'); setDone(null); setSheets((o) => [...o, ...s]) }
  const add = async (files: FileList | File[] | null) => {
    if (!files?.length) return
    setReading(true)
    for (const f of [...files]) { try { put(await readTables(f)) } catch (e) { oops(e) } }
    setReading(false)
  }
  const edit = (id: number, p: Partial<Sheet>) => setSheets((o) => o.map((s) => s.id === id ? { ...s, ...p } : s))

  const ready = useMemo(() => {
    const find = (n: string) => { const k = norm(n).replace(/^www /, ''); return k ? active.find((b) => [b.name, b.slug, b.domain].some((x) => norm(x).replace(/^www /, '') === k)) || active.find((b) => k.length > 4 && (norm(b.name).includes(k) || k.includes(norm(b.name)))) : undefined }
    const who = (n: string) => { const k = n.trim().toLowerCase(); return k ? team.find((u) => u.name.toLowerCase() === k) || team.find((u) => u.name.split(' ')[0].toLowerCase() === k) : undefined }
    const out: Ready[] = [], sites = new Map<string, number>(), people = new Map<string, number>(); let blank = 0
    for (const s of sheets) s.rows.forEach((cells, i) => {
      const r = readRow(cells, s.map, s.head, { travel: s.travel, created: s.created, stages, rate: (c) => rateFor(c, settings) }); if (r.empty) { blank++; return }
      const b = find(r.website), brand_id = b?.id || brand, u = can('leads.assign') ? who(r.owner) : undefined, ok = u && (u.all_brands || u.brand_ids.includes(brand_id))
      if (r.website && !b) sites.set(r.website, (sites.get(r.website) || 0) + 1)
      if (r.owner && !ok && can('leads.assign')) people.set(r.owner, (people.get(r.owner) || 0) + 1)
      out.push({ s, i, r, brand_id, owner_id: ok ? u.id : owner === 'share' || owner === '' ? null : owner })
    })
    return { rows: out, blank, sites: [...sites], people: [...people] }
  }, [sheets, brand, owner, stages]) // eslint-disable-line
  const found = useMemo(() => { const m = new Map<string, number>(); for (const s of sheets) { const k = s.map.indexOf('status'); if (k >= 0) for (const r of s.rows) { const v = text(r[k]).trim(); if (v) m.set(v, (m.get(v) || 0) + 1) } } return [...m].sort((a, b) => b[1] - a[1]).slice(0, 24) }, [sheets])
  const check = ready.rows.filter((x) => x.r.notes.length), list = (show === 'check' && check.length ? check : ready.rows).slice(0, 60), hasSite = sheets.some((s) => s.map.includes('website')), hasOwner = sheets.some((s) => s.map.includes('owner'))

  const go = async () => {
    const d: Done = { added: 0, filled: 0, skipped: [], id: '', failed: '' }, all = ready.rows
    setProgress(0)
    try {
      for (let i = 0; i < all.length; i += 250) {
        const part = all.slice(i, i + 250), names = [...new Set(sheets.map((s) => s.from || s.name))]
        const x = await api.post<{ import_id: string; results: { r: string; ref?: number; name?: string }[] }>('/leads/import', { import_id: d.id || undefined, name: names.slice(0, 3).join(', ') + (names.length > 3 ? ` and ${names.length - 3} more` : ''), share: owner === 'share', duplicates: dup, rows: part.map((p) => ({ ...p.r.lead, source: p.r.lead.source || srcOf(p.s.from), brand_id: p.brand_id, owner_id: p.owner_id })) })
        d.id = x.import_id
        x.results.forEach((r, k) => { if (r.r === 'added') d.added++; else if (r.r === 'filled') d.filled++; else d.skipped.push({ cells: part[k].s.rows[part[k].i], head: part[k].s.head, why: r.ref ? `Already saved as lead ${r.ref}, ${r.name}` : 'Already saved, or repeated in this file' }) })
        setProgress(Math.min(1, (i + 250) / all.length))
      }
    } catch (e) { d.failed = e instanceof Error ? e.message : 'The connection dropped.' }
    for (const k of ['leads', 'dashboard', 'imports']) qc.invalidateQueries({ queryKey: [k] })
    setProgress(null)
    if (d.failed && !d.id) return toast(d.failed, 'bad')
    setDone(d); setSheets([]); window.scrollTo(0, 0)
  }
  const undo = async (id: string, name: string) => {
    if (!await confirmBox('Take back this import?', `Leads added from ${name} are deleted. Leads someone has already called, messaged or quoted stay.`, 'Take back')) return
    try { const r = await api.del<{ removed: number; kept: number }>(`/leads/imports/${id}`); toast(`${plural(r.removed, 'lead')} removed${r.kept ? `, ${r.kept} already being worked on kept` : ''}`); setDone(null) } catch (e) { oops(e) }
    for (const k of ['leads', 'dashboard', 'imports']) qc.invalidateQueries({ queryKey: [k] })
  }
  const drop = { onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(true) }, onDragLeave: () => setOver(false), onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files) } }
  return (
    <Page back={['/leads', 'Leads']} title="Import leads" sub="Bring leads in from Excel, Meta, Google Ads, Zoho, HubSpot, LeadSquared, IndiaMART or any other tool">
      {done && <section className="card p-5 mb-5"><h2 className="flex items-center gap-2"><span className="w-7 h-7 rounded-full bg-leaf-t text-leaf grid place-items-center"><Check size={17} /></span>{done.added ? `${plural(done.added, 'lead')} added` : done.filled ? 'Existing leads updated' : 'Nothing new to add'}</h2>
        <p className="text-ink2 mt-1">{[done.filled && `${plural(done.filled, 'existing lead')} updated with missing details`, done.skipped.length && `${plural(done.skipped.length, 'row')} skipped as already saved`].filter(Boolean).join('. ') || 'Nothing was skipped.'}</p>
        {done.failed && <p className="text-chili mt-1">The import stopped part way: {done.failed} Import the same file again to add the rest. Leads already added are not repeated.</p>}
        <div className="flex flex-wrap gap-2 mt-4"><Link to="/leads?view=table" className="btn btn-p">See the leads<ArrowRight size={17} /></Link>{done.skipped.length > 0 && <Btn icon={<Download size={17} />} onClick={() => download(new Blob([toCsv(done.skipped.flatMap((s, i) => [...(i === 0 || done.skipped[i - 1].head !== s.head ? [['Why it was skipped', ...s.head]] : []), [s.why, ...s.cells.map(text)]]))], { type: 'text/csv;charset=utf-8' }), `skipped-rows-${todayIST()}.csv`)}>Download skipped rows</Btn>}<Btn kind="g" icon={<Undo2 size={17} />} onClick={() => undo(done.id, 'this file')}>Take back this import</Btn></div></section>}

      <section {...drop} className={`rounded-2xl border-2 border-dashed px-5 text-center transition-colors ${sheets.length ? 'py-4' : 'py-10'} ${over ? 'border-jamun bg-jamun-t' : 'border-line2 bg-card'}`}>
        {!sheets.length && <FileSpreadsheet size={30} className="mx-auto text-jamun mb-2" />}
        <div className="flex flex-wrap items-center justify-center gap-2"><Btn kind={sheets.length ? 's' : 'p'} busy={reading} onClick={() => input.current?.click()}>{sheets.length ? 'Add more files' : 'Choose files'}</Btn><Btn icon={<ClipboardPaste size={17} />} onClick={() => setPaste('')}>Paste rows</Btn></div>
        <p className="text-ink3 mt-2.5">{sheets.length ? 'Or drop them here.' : 'Or drop them here. Excel (.xlsx) and CSV, as many files as you like. Every sheet in a workbook is read.'}</p>
        <input ref={input} type="file" hidden multiple accept={SHEET_TYPES} onChange={(e) => { add([...(e.target.files || [])]); e.target.value = '' }} />
      </section>

      {sheets.length > 0 && <>
        <h2 className="mt-7 mb-3">Check the columns</h2>
        <div className="grid gap-3">{sheets.map((s) => { const used = s.map.filter((k) => k && k !== 'extra').length, kept = s.map.filter((k) => k === 'extra').length; return (
          <section key={s.id} className="card">
            <div className="flex items-center gap-3 p-3.5 pl-4"><div className="grow min-w-0"><b className="font-medium block truncate">{s.name}</b><span className="text-[14.5px] text-ink2">{s.from && `From ${s.from}. `}{num(s.rows.length)} rows, {plural(used, 'column')} matched{kept ? `, ${kept} kept in the message` : ''}</span></div><Btn sm aria-expanded={s.open} onClick={() => edit(s.id, { open: !s.open })}>Columns<ChevronDown size={16} className={`transition-transform ${s.open ? 'rotate-180' : ''}`} /></Btn><button type="button" className="btn btn-g btn-i" aria-label={`Remove ${s.name}`} onClick={() => setSheets((o) => o.filter((x) => x.id !== s.id))}><X size={18} /></button></div>
            {s.open && <div className="border-t border-line p-4"><div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-3">{s.head.map((h, i) => { const eg = s.rows.map((r) => text(r[i]).trim()).find(Boolean); return <Pick key={i} label={h || `Column ${i + 1}`} hint={eg ? eg.slice(0, 46) : 'Empty'} value={s.map[i]} onChange={(e) => { const k = e.target.value as Target; edit(s.id, { map: s.map.map((x, n) => n === i ? k : k && k !== 'extra' && x === k ? 'extra' : x) }) }}>{TARGETS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Pick> })}</div>
              {s.ambiguous && <div className="mt-4 flex flex-wrap items-center gap-3"><span>Dates like 04/05/2026 mean</span><Seg label="Date order" value={s.travel} onChange={(v) => edit(s.id, { travel: v, created: v })} items={[['dmy', '4 May'], ['mdy', '5 April']]} /></div>}</div>}
          </section>) })}</div>

        {found.length > 0 && <details className="card p-4 mt-3"><summary className="cursor-pointer font-medium">Stages in the file <span className="text-ink2 font-normal">{found.filter(([v]) => !stages[v] && !readStage(v).status).length ? 'Some are not recognised' : 'All recognised'}</span></summary><div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3">{found.map(([v, n]) => <Pick key={v} label={`${v} (${num(n)})`} value={stages[v] || readStage(v).status || 'new'} onChange={(e) => setStages({ ...stages, [v]: e.target.value as Stage })}>{STAGES.map((k) => <option key={k} value={k}>{STAGE_LABEL[k]}</option>)}</Pick>)}</div></details>}

        <h2 className="mt-7 mb-3">Where they go</h2>
        <div className="card p-4 grid sm:grid-cols-3 gap-4">
          <Pick label="Website" hint={hasSite ? 'For rows whose website is not set up here' : undefined} value={brand} onChange={(e) => setBrand(e.target.value)}>{active.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Pick>
          <Pick label="Assign to" hint={hasOwner && can('leads.assign') ? 'For rows whose owner is not on the team' : owner === 'share' ? 'The people ticked for each website in Admin, Websites take turns. If nobody is ticked, leads stay unassigned.' : undefined} value={owner} disabled={!can('leads.assign')} onChange={(e) => setOwner(e.target.value)}><option value="share">Share between the team</option><option value="">Leave unassigned</option>{team.filter((u) => u.all_brands || u.brand_ids.includes(brand)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Pick>
          <Pick label="If the phone or email is already saved" value={dup} onChange={(e) => setDup(e.target.value as 'fill')}><option value="fill">Fill in missing details</option><option value="skip">Skip the row</option><option value="add">Add it again</option></Pick>
          {(ready.sites.length > 0 || ready.people.length > 0) && <p className="sm:col-span-3 text-[15px] text-[#8a5a00] flex gap-2"><TriangleAlert size={16} className="shrink-0 mt-0.5" /><span>{[ready.sites.length && `Not set up here: ${names(ready.sites)}`, ready.people.length && `Not on the team for that website: ${names(ready.people)}`].filter(Boolean).join('. ')}. These rows use the choices above.</span></p>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 mt-7 mb-3"><h2>{plural(ready.rows.length, 'lead')} ready</h2>{check.length > 0 && <Seg label="Show" value={show} onChange={setShow} items={[['all', 'All'], ['check', `${num(check.length)} to check`]]} />}</div>
        <div className="card overflow-hidden"><div className="scroll-x"><table className="w-full"><thead className="bg-sand border-b border-line"><tr>{['Guest', 'Trip', 'Travel date', 'Stage', 'Source', 'Website', 'Received'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{list.map(({ s, i, r, brand_id }) => { const l = r.lead; return <tr key={`${s.id}-${i}`} className="[&>td]:align-top">
            <td className="td leading-snug min-w-56"><b className="font-medium block whitespace-nowrap">{l.name}</b><span className="text-[14px] text-ink3 num whitespace-nowrap">{l.phone || l.email}</span>{r.notes.map((n) => <span key={n} className="flex gap-1.5 text-[14px] text-[#8a5a00] mt-0.5 max-w-80"><TriangleAlert size={14} className="shrink-0 mt-0.5" />{n}</span>)}</td>
            <td className="td leading-snug"><span className="block max-w-56">{l.destination || '–'}</span><span className="text-[14px] text-ink3">{l.service && l.service !== 'package' ? KINDS[l.service].one : ''}</span></td><td className="td whitespace-nowrap">{fmtDate(l.travel_date) || '–'}</td><td className="td whitespace-nowrap">{STAGE_LABEL[l.status || 'new']}{l.priority && l.priority !== 'warm' && <span className="text-ink3">, {l.priority}</span>}</td><td className="td whitespace-nowrap">{l.source || srcOf(s.from)}</td><td className="td whitespace-nowrap">{active.find((b) => b.id === brand_id)?.name}</td><td className="td whitespace-nowrap text-ink2">{l.created_at ? fmtDate(new Date(+new Date(l.created_at) + 198e5).toISOString()) : 'Today'}</td></tr> })}</tbody></table></div>
          {(show === 'check' && check.length ? check : ready.rows).length > list.length && <p className="px-4 py-3 text-ink3 border-t border-line">Showing the first {list.length}.</p>}</div>
        <div className="sticky bottom-[calc(58px+env(safe-area-inset-bottom))] md:bottom-3 z-20 -mx-4 md:mx-0 mt-4 bg-card md:rounded-2xl border-t md:border border-line shadow-pop px-4 py-3 flex flex-wrap items-center gap-3"><span className="grow text-ink2">{progress !== null ? `Importing, ${Math.round(progress * 100)}%` : [`${plural(sheets.length, 'file')} read`, ready.blank && `${plural(ready.blank, 'blank row')} left out`].filter(Boolean).join(', ')}</span><Btn onClick={() => setSheets([])} disabled={progress !== null}>Cancel</Btn><Btn kind="p" busy={progress !== null} disabled={!ready.rows.length || !brand} onClick={go}>Import {plural(ready.rows.length, 'lead')}</Btn></div>
      </>}

      {!sheets.length && !!past.data?.length && <><h2 className="mt-8 mb-3">Past imports</h2><div className="card divide-y divide-line">{past.data.map((p) => <div key={p.id} className="flex items-center gap-3 px-4 py-3"><div className="grow min-w-0"><b className="font-medium block truncate">{p.name}</b><span className="text-[14.5px] text-ink2">{[`${num(p.added)} added`, p.updated && `${num(p.updated)} updated`, p.skipped && `${num(p.skipped)} skipped`].filter(Boolean).join(', ')}. {p.user_name ? `${p.user_name}, ` : ''}{ago(p.created_at)}</span></div>{p.undone_at ? <span className="text-ink3 text-[14.5px]">Taken back</span> : p.here > 0 && <Btn sm kind="g" icon={<Undo2 size={16} />} onClick={() => undo(p.id, p.name)}>Take back</Btn>}</div>)}</div></>}

      {paste !== null && <Modal open size="lg" title="Paste rows" onClose={() => setPaste(null)} foot={<><Btn onClick={() => setPaste(null)}>Cancel</Btn><Btn kind="p" disabled={!paste.trim()} onClick={() => { const rows = parseDelimited(paste); if (rows.length < 2) return toast('Include the row with the column names and at least one lead.', 'bad'); put([{ name: 'Pasted rows', rows }]); setPaste(null) }}>Read rows</Btn></>}>
        <Area label="Rows copied from Excel or Google Sheets, with the column names on top" rows={11} autoFocus value={paste} onChange={(e) => setPaste(e.target.value)} className="font-mono !text-[14px]" /></Modal>}
    </Page>
  )
}
const srcOf = (from: string) => from === 'Meta lead ads' ? 'Meta Ads' : from === 'Google Ads lead forms' ? 'Google Ads' : from === 'IndiaMART' ? 'IndiaMART' : 'Import'
