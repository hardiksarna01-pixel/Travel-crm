import { useState } from 'react'
import { Check, Download } from 'lucide-react'
import { LAYOUTS, table, toVcf, type OutLead } from '../../shared/exchange'
import { toCsv, toXlsx } from '../../shared/xlsx'
import { num, plural, todayIST } from '../../shared/format'
import { useQuery } from '@tanstack/react-query'
import { api, download, qs } from '../lib/api'
import { oops, toast } from '../lib/app'
import { Btn, Modal, Seg } from './kit'

const FORMAT = { xlsx: 'Excel', csv: 'CSV', vcf: 'Contacts file' }
export function ExportLeads({ filters, ids, onClose }: { filters: Record<string, string>; ids?: string[]; onClose: () => void }) {
  const [scope, setScope] = useState<'these' | 'all'>('these'), [key, setKey] = useState('full'), [fmt, setFmt] = useState<'xlsx' | 'csv' | 'vcf'>('xlsx'), [busy, setBusy] = useState(false)
  const filtered = Object.entries(filters).some(([k, v]) => v && k !== 'brand'), use = scope === 'all' ? { brand: filters.brand } : filters
  const count = useQuery({ queryKey: ['leads', 'export', use], enabled: !ids, queryFn: () => api.get<{ total: number }>(`/leads${qs({ ...use, view: 'table' })}`) }).data?.total, n = ids ? ids.length : count
  const layout = LAYOUTS.find((l) => l.key === key)!, format = layout.formats.includes(fmt) ? fmt : layout.formats[0]
  const go = async () => {
    setBusy(true)
    try {
      const rows: OutLead[] = []; let more = true
      while (more) { const r = await api.post<{ rows: OutLead[]; more: boolean }>('/leads/export', { filters: ids ? {} : use, ids, layout: layout.name, after: rows.length ? rows[rows.length - 1].ref : 0 }); rows.push(...r.rows); more = r.more }
      const t = format === 'vcf' ? [] : table(layout, rows), name = `leads-${layout.key}-${todayIST()}.${format}`, kept = rows.filter(layout.keep || (() => true)).length
      if (!kept) return toast('None of these leads have the phone or email this file needs.', 'bad')
      download(new Blob([format === 'vcf' ? toVcf(rows) : format === 'csv' ? toCsv(t) : toXlsx(t) as Uint8Array<ArrayBuffer>], { type: format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : format === 'vcf' ? 'text/vcard' : 'text/csv;charset=utf-8' }), name)
      toast(`${plural(kept, 'lead')} exported${kept < rows.length ? `. ${rows.length - kept} had no phone or email and were left out` : ''}`); onClose()
    } catch (e) { oops(e) } finally { setBusy(false) }
  }
  return (
    <Modal open size="lg" onClose={onClose} title={ids ? `Export ${plural(ids.length, 'selected lead')}` : 'Export leads'} foot={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="p" icon={<Download size={17} />} busy={busy} disabled={!n} onClick={go}>{n === undefined ? 'Export' : n ? `Export ${num(n)} ${n === 1 ? 'lead' : 'leads'}` : 'No leads to export'}</Btn></>}>
      {!ids && filtered && <div className="mb-4"><Seg label="Which leads" value={scope} onChange={setScope} items={[['these', 'Leads matching the filters'], ['all', 'All leads']]} /></div>}
      <div role="radiogroup" aria-label="Where the leads are going" className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">{LAYOUTS.map((l) => <button key={l.key} type="button" role="radio" aria-checked={key === l.key} onClick={() => setKey(l.key)} className={`text-left rounded-xl border p-3 flex flex-col gap-0.5 ${key === l.key ? 'border-jamun bg-jamun-t' : 'border-line2 hover:border-jamun'}`}><span className="font-medium flex items-center justify-between gap-2">{l.name}{key === l.key && <Check size={17} className="text-jamun shrink-0" />}</span><span className="text-[14px] text-ink2 leading-snug">{l.sub}</span></button>)}</div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-4 min-h-10">{layout.formats.length > 1 ? <Seg label="File type" value={format} onChange={setFmt} items={layout.formats.map((f) => [f, FORMAT[f]])} /> : <span className="text-ink2">Saves a {layout.formats[0] === 'vcf' ? 'contacts file (.vcf)' : 'CSV file'}.</span>}{layout.note && <p className="text-[14.5px] text-ink2 grow basis-60">{layout.note}</p>}</div>
    </Modal>
  )
}
