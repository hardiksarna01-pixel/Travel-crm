import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CalendarSync } from 'lucide-react'
import type { ItineraryDoc } from '../../shared/types'
import { CURRENCIES, curName, isForeign, rateFor, reprice } from '../../shared/currency'
import { fmtDate } from '../../shared/format'
import { api } from '../lib/api'
import { oops, toast, useApp } from '../lib/app'
import { Btn, In, Modal, Pick, Switch } from './kit'

export const CurOptions = () => <>{CURRENCIES.map((c) => <option key={c} value={c}>{c}, {curName(c)}</option>)}</>
/** Rupees for one unit of a foreign currency. */
export const RateIn = ({ cur, value, onChange, wrap, hint }: { cur: string; value: number; onChange: (n: number) => void; wrap?: string; hint?: string }) => <In wrap={wrap} label={`Rupees for 1 ${cur}`} hint={hint} type="number" min={0} step="any" inputMode="decimal" value={value || ''} onChange={(e) => onChange(+e.target.value || 0)} />

type Row = { fx: string; fx_in: string }
const USUAL = ['USD', 'EUR', 'GBP', 'AED', 'SGD', 'THB']
/** Two rates for each currency: what a vendor's bill costs us, and what a guest's payment brings in. */
export function RatesForm({ markup, onSaved }: { /** Also asks for the usual markup. */ markup?: boolean; onSaved?: () => void }) {
  const { settings, reload } = useApp(), qc = useQueryClient(), [busy, setBusy] = useState(''), [mk, setMk] = useState(String(settings.markup ?? 15)), [spread, setSpread] = useState('2'), [today, setToday] = useState<{ on: string; rates: Record<string, number> } | null>(null)
  const [rows, setRows] = useState<Record<string, Row>>(() => { const have = CURRENCIES.filter((c) => isForeign(c) && (settings.fx?.[c] || settings.fx_in?.[c])); return Object.fromEntries((have.length ? have : USUAL).map((c) => [c, { fx: String(settings.fx?.[c] || ''), fx_in: String(settings.fx_in?.[c] || '') }])) })
  const set = (c: string, p: Partial<Row>) => setRows((r) => ({ ...r, [c]: { ...r[c], ...p } })), rest = CURRENCIES.filter((c) => isForeign(c) && !rows[c])
  const run = async (k: string, f: () => Promise<unknown>) => { setBusy(k); try { await f() } catch (e) { oops(e) } finally { setBusy('') } }
  const fill = () => { const p = (+spread || 0) / 100, r = (n: number) => String(+n.toPrecision(5)); setRows((all) => Object.fromEntries(Object.entries(all).map(([c, x]) => { const n = today!.rates[c]; return [c, n ? { fx: r(n * (1 + p)), fx_in: r(n * (1 - p)) } : x] }))) }
  const save = () => run('save', async () => { const col = (k: keyof Row) => Object.fromEntries(Object.entries(rows).map(([c, x]) => [c, +x[k] || 0])); await api.put('/vendors/rates', { fx: col('fx'), fx_in: col('fx_in'), ...(markup ? { markup: +mk || 0 } : {}) }); await reload(); qc.invalidateQueries({ queryKey: ['have'] }); toast('Saved'); onSaved?.() })
  return <div>
    {markup && <><In wrap="max-w-40" label="Usual markup %" type="number" min={0} step="0.5" value={mk} onChange={(e) => setMk(e.target.value)} /><p className="text-ink2 mt-1.5 mb-6">Added to a vendor’s net rate when a quote is made from it. You can change it on every quote.</p></>}
    <div className="flex flex-wrap items-center justify-between gap-2 mb-1"><h3>Rupees for one unit</h3>{!today && <Btn sm busy={busy === 'get'} icon={<CalendarSync size={15} />} onClick={() => run('get', async () => setToday(await api.get('/vendors/rates/today')))}>Get today’s rates</Btn>}</div>
    <p className="text-ink2 mb-3">Vendor bills use the first rate. Quotes and payments from guests abroad use the second, or the first when it is empty.{settings.fx_on ? ` Last changed ${fmtDate(settings.fx_on)}.` : ''}</p>
    {today && <div className="bg-sand rounded-xl p-3 mb-4 flex flex-wrap items-end gap-3"><In wrap="w-40" label="Allow for bank charges %" type="number" min={0} max={20} step="0.5" value={spread} onChange={(e) => setSpread(e.target.value)} /><Btn onClick={fill}>Fill both from today’s rates</Btn><p className="basis-full text-[14px] text-ink2">Bank rates of {fmtDate(today.on)}. You pay a little more than this and receive a little less. Check the figures before you save.</p></div>}
    <table className="w-full"><thead><tr><th className="th !px-0 !pt-0">Currency</th>{today && <th className="th !pt-0 !text-right">Today</th>}<th className="th !pt-0 !pl-3 !pr-0">We pay vendors at</th><th className="th !pt-0 !pl-3 !pr-0">Guests pay us at</th></tr></thead>
      <tbody>{Object.entries(rows).map(([c, x]) => <tr key={c}><th scope="row" className="text-left font-medium py-1.5">{c}<span className="block text-[13.5px] text-ink3 font-normal leading-tight max-sm:hidden">{curName(c)}</span></th>{today && <td className="num text-right px-3 text-ink2">{today.rates[c] || '–'}</td>}{(['fx', 'fx_in'] as const).map((k) => <td key={k} className="pl-3 py-1.5"><input aria-label={`${k === 'fx' ? 'We pay vendors' : 'Guests pay us'}, rupees for 1 ${c}`} type="number" min={0} step="any" inputMode="decimal" className="field num" value={x[k]} onChange={(e) => set(c, { [k]: e.target.value })} /></td>)}</tr>)}</tbody></table>
    {rest.length > 0 && <select aria-label="Add a currency" className="field field-sm !w-auto mt-3" value="" onChange={(e) => e.target.value && set(e.target.value, { fx: '', fx_in: '' })}><option value="">Add a currency</option>{rest.map((c) => <option key={c} value={c}>{c}, {curName(c)}</option>)}</select>}
    <div className="flex flex-wrap items-center justify-between gap-3 mt-5"><a className="link text-[13.5px]" href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">Rates By Exchange Rate API</a><Btn kind="p" busy={busy === 'save'} onClick={save}>Save rates</Btn></div>
  </div>
}

/** Changes the currency of a quote, or only its exchange rate. */
export function CurrencyBox({ doc, onClose, onSet }: { doc: ItineraryDoc; onClose: () => void; onSet: (d: ItineraryDoc) => void }) {
  const { settings } = useApp(), [cur, setCur] = useState(doc.currency), [rate, setRate] = useState(doc.rate), [convert, setConvert] = useState(true)
  const priced = doc.discount > 0 || doc.options.some((o) => o.adult || o.child || o.total || o.lines?.some((l) => l.amount)) || !!doc.group?.rates.some((r) => r.amount) || !!doc.group?.departures.some((d) => d.price), change = cur !== doc.currency, now = isForeign(cur) ? rate : 1, saved = rateFor(cur, settings)
  return <Modal open onClose={onClose} title="Currency of this quote" foot={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="p" disabled={!now || (cur === doc.currency && now === doc.rate)} onClick={() => { onSet(reprice(doc, cur, now, convert)); onClose() }}>{change ? `Quote in ${cur}` : 'Use this rate'}</Btn></>}>
    <div className="grid sm:grid-cols-2 gap-3"><Pick label="Currency" value={cur} onChange={(e) => { const c = e.target.value; setCur(c); setRate(c === doc.currency ? doc.rate : rateFor(c, settings)) }}><CurOptions /></Pick>
      {isForeign(cur) && <RateIn cur={cur} value={rate} onChange={setRate} hint={saved ? `Your saved rate is ${saved}` : 'No rate saved yet. This one is for this quote only'} />}</div>
    {change && priced && <div className="mt-4"><Switch label="Convert the prices already entered" sub={convert ? 'Rounded up to whole amounts. Look them over before you send.' : 'The same figures stay, now in the new currency.'} on={convert} onChange={setConvert} /></div>}
    <p className="text-ink2 mt-4">{isForeign(cur) ? `The guest sees every price in ${cur}. Your costs stay in rupees, and reports count this quote at the rate above.` : 'The guest sees every price in rupees.'}</p>
  </Modal>
}
/** "In US dollars, 1 USD = ₹84" with a way to change it. */
export function CurrencyLine({ doc, set }: { doc: ItineraryDoc; set: (p: Partial<ItineraryDoc>) => void }) {
  const [open, setOpen] = useState(false)
  return <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><span><span className="text-ink2">Currency:</span> <b className="font-medium">{curName(doc.currency)}</b>{isForeign(doc.currency) && <span className="num text-ink2">, 1 {doc.currency} = ₹{doc.rate}</span>}</span><button type="button" className="link" onClick={() => setOpen(true)}>Change</button>{open && <CurrencyBox doc={doc} onClose={() => setOpen(false)} onSet={set} />}</p>
}
