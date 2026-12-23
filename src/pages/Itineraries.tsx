import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Combine, MapPlus, Search } from 'lucide-react'
import { KIND_KEYS, KINDS } from '../../shared/kinds'
import { api, qs } from '../lib/api'
import { useApp, useDebounced } from '../lib/app'
import { Btn, Empty, ErrorCard, Page, Seg, Skel } from '../ui/kit'
import { NewItinerary } from '../ui/NewItinerary'
import { PhotoBrowser } from '../ui/Photos'
import { IT_STATUS, Ticket, type ItinRow } from '../ui/Ticket'

export default function Itineraries() {
  const { can, brandId } = useApp(), [tab, setTab] = useState<'quotes' | 'templates' | 'photos'>('quotes'), [status, setStatus] = useState(''), [kind, setKind] = useState(''), [text, setText] = useState(''), q = useDebounced(text.trim()), [mk, setMk] = useState(false)
  const r = useQuery({ queryKey: ['itineraries', tab, brandId, status, kind, q], enabled: tab !== 'photos', queryFn: () => api.get<{ itineraries: ItinRow[] }>(`/itineraries${qs({ templates: tab === 'templates' && 1, brand: brandId, status: tab === 'quotes' && status, ...(kind === 'group' ? { tour: 'group' } : { kind }), q })}`), placeholderData: (p) => p })
  const add = can('itineraries.create') ? <><Link to="/itineraries/combine" className="btn btn-s"><Combine size={17} />Combine</Link><Btn kind="p" icon={<MapPlus size={17} />} onClick={() => setMk(true)}>New itinerary</Btn></> : undefined, l = r.data?.itineraries || []
  return (
    <Page title="Itineraries" actions={<><Seg label="Show" value={tab} onChange={setTab} items={[['quotes', 'Quotes'], ['templates', 'Templates'], ['photos', 'Photos']]} />{add}</>}>
      {tab === 'photos' ? <div className="card p-5"><PhotoBrowser manage /></div> : <>
        <div className="flex flex-wrap gap-2 mb-5"><div className="relative w-full sm:w-72"><Search size={16} className="absolute left-2.5 top-2 text-ink3" /><input aria-label="Search itineraries" className="field field-sm pl-8" placeholder="Guest, title or destination" value={text} onChange={(e) => setText(e.target.value)} /></div>
          <select aria-label="Type" className="field field-sm !w-auto" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Any type</option>{KIND_KEYS.map((k) => <option key={k} value={k}>{KINDS[k].name}</option>)}<option value="group">Group tours</option></select>
          {tab === 'quotes' && <select aria-label="Status" className="field field-sm !w-auto" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Any status</option>{Object.entries(IT_STATUS).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select>}</div>
        {r.isError ? <ErrorCard e={r.error} retry={() => r.refetch()} /> : r.isPending ? <Skel n={3} h={200} /> : l.length ? <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">{l.map((i) => <Ticket key={i.id} i={i} />)}</div>
          : tab === 'templates' ? <Empty art="alps" title="No templates yet" text="Open any itinerary you are proud of and choose “Save as template” from its menu. Your team can then start from it." /> : <Empty art="dubai" title={q || status || kind ? 'Nothing matches' : 'No itineraries yet'} text={q || status || kind ? 'Try another search, type or status.' : 'Pick a destination and the number of nights. You get a full day plan you can price and send.'} action={!q && !status && !kind && add} />}</>}
      {mk && <NewItinerary onClose={() => setMk(false)} />}
    </Page>
  )
}
