import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { oops, toast, useApp } from '../lib/app'
import { Btn, Modal, Pick } from './kit'

export function parseCsv(t: string): string[][] {
  const out: string[][] = [[]]; let cell = '', q = false
  t = t.replace(/^\ufeff/, ''); const sep = (t.split('\n')[0].match(/\t/g)?.length || 0) > (t.split('\n')[0].match(/,/g)?.length || 0) ? '\t' : ','
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c }
    else if (c === '"') q = true; else if (c === sep) { out[out.length - 1].push(cell); cell = '' } else if (c === '\n') { out[out.length - 1].push(cell); cell = ''; out.push([]) } else if (c !== '\r') cell += c
  }
  out[out.length - 1].push(cell); return out.filter((r) => r.some((x) => x.trim()))
}
const FIELDS: [string, string, RegExp][] = [['name', 'Guest name', /name|customer|guest/i], ['phone', 'Phone', /phone|mobile|whatsapp|contact/i], ['email', 'Email', /mail/i], ['city', 'City', /city|location/i], ['destination', 'Destination', /dest|package|tour|place/i], ['travel_date', 'Travel date', /travel|date|depart/i], ['adults', 'Adults', /adult|pax/i], ['children', 'Children', /child|kid/i], ['budget', 'Budget', /budget/i], ['source', 'Source', /source|platform/i], ['message', 'Notes', /note|message|remark|comment|requirement/i]]
export function ImportLeads({ onClose }: { onClose: () => void }) {
  const { brands, brandId, users } = useApp(), qc = useQueryClient(), [rows, setRows] = useState<string[][]>([]), [map, setMap] = useState<Record<string, number>>({}), [brand, setBrand] = useState(brandId || brands.find((b) => b.active)?.id || ''), [owner, setOwner] = useState(''), [busy, setBusy] = useState(false)
  const load = async (f?: File) => { if (!f) return; const r = parseCsv(await f.text()); if (r.length < 2) return toast('This file has no rows to import.', 'bad'); const used = new Set<number>(), m: Record<string, number> = {}; for (const [k, , re] of FIELDS) { const i = r[0].findIndex((h, j) => !used.has(j) && re.test(h)); if (i >= 0) { m[k] = i; used.add(i) } } setRows(r); setMap(m) }
  const go = async () => {
    setBusy(true)
    try {
      const date = (s: string) => { const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/), i = s.match(/^\d{4}-\d{2}-\d{2}/); return i ? i[0] : m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null }, n = (s: string) => +s.replace(/[^\d.]/g, '') || 0
      const data = rows.slice(1).map((r) => { const g = (k: string) => (map[k] >= 0 ? (r[map[k]] || '').trim() : ''); return { name: g('name').slice(0, 120), phone: g('phone').slice(0, 30), email: g('email').slice(0, 160), city: g('city').slice(0, 80), destination: g('destination').slice(0, 120), travel_date: date(g('travel_date')), adults: Math.min(500, Math.round(n(g('adults')))) || 2, children: Math.min(200, Math.round(n(g('children')))), budget: n(g('budget')) || null, message: g('message').slice(0, 4000), ...(g('source') ? { source: g('source').slice(0, 40) } : {}) } }).filter((r) => r.name)
      let added = 0, skipped = rows.length - 1 - data.length
      for (let i = 0; i < data.length; i += 1000) { const x = await api.post<{ added: number; skipped: number }>('/leads/import', { brand_id: brand, owner_id: owner || null, rows: data.slice(i, i + 1000) }); added += x.added; skipped += x.skipped }
      qc.invalidateQueries({ queryKey: ['leads'] }); toast(`${added} leads added${skipped ? `, ${skipped} skipped` : ''}`); onClose()
    } catch (e) { oops(e) } finally { setBusy(false) }
  }
  return (
    <Modal open size="lg" onClose={onClose} title="Import leads" foot={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="p" busy={busy} disabled={!rows.length || !(map.name >= 0)} onClick={go}>{rows.length ? `Import ${rows.length - 1} rows` : 'Import'}</Btn></>}>
      <p className="text-ink2 mb-3">Save your Excel sheet as CSV, then choose it here. Rows without a name, and numbers already saved for the same website, are skipped.</p>
      <input type="file" accept=".csv,text/csv,.tsv,.txt" aria-label="CSV file" className="block w-full border border-dashed border-line2 rounded-xl p-4 bg-sand file:btn file:btn-s file:btn-sm file:mr-3" onChange={(e) => load(e.target.files?.[0])} />
      {rows.length > 0 && <><div className="grid sm:grid-cols-2 gap-3 my-4"><Pick label="Add to website" value={brand} onChange={(e) => setBrand(e.target.value)}>{brands.filter((b) => b.active).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Pick><Pick label="Assign to" value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">Unassigned</option>{users.filter((u) => u.active && (u.all_brands || u.brand_ids.includes(brand))).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Pick></div>
        <h3 className="mb-2">Match your columns</h3><div className="grid sm:grid-cols-3 gap-3">{FIELDS.map(([k, n]) => <Pick key={k} label={n + (k === 'name' ? ' (needed)' : '')} value={map[k] ?? -1} onChange={(e) => setMap({ ...map, [k]: +e.target.value })}><option value={-1}>Not in file</option>{rows[0].map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}{rows[1][i] ? `: ${rows[1][i].slice(0, 24)}` : ''}</option>)}</Pick>)}</div></>}
    </Modal>
  )
}
