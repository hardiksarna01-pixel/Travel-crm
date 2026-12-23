import { BedDouble, CarFront, Luggage, Plane, Stamp, Ticket as TicketIcon, Users, UserRound } from 'lucide-react'
import { KIND_KEYS, KINDS } from '../../shared/kinds'
import type { Kind } from '../../shared/types'

export const KIND_ICON: Record<Kind, typeof Plane> = { package: Luggage, flights: Plane, hotels: BedDouble, cabs: CarFront, activities: TicketIcon, visa: Stamp }
export const KindTag = ({ k = 'package', group, className = '' }: { k?: Kind | null; group?: boolean; className?: string }) => { const I = KIND_ICON[k || 'package']; return <span className={`inline-flex items-center gap-1 whitespace-nowrap ${className}`}><I size={14} className="shrink-0" />{group ? 'Group tour' : KINDS[k || 'package'].one}</span> }
/** Six ways to start a quote, as a row of labelled buttons. */
export function KindPicker({ value, onChange }: { value: Kind; onChange: (k: Kind) => void }) {
  return <div role="group" aria-label="What is this quote for?" className="grid grid-cols-3 lg:grid-cols-6 gap-2">{KIND_KEYS.map((k) => { const I = KIND_ICON[k], on = value === k; return <button key={k} type="button" aria-pressed={on} onClick={() => onChange(k)} className={`flex flex-col items-start text-left rounded-xl border-2 px-3 py-2.5 transition-colors ${on ? 'border-jamun bg-jamun-t' : 'border-line hover:border-line2'}`}><I size={19} className={on ? 'text-jamun' : 'text-ink3'} /><b className="font-head font-[650] block mt-1 leading-tight">{KINDS[k].one}</b><span className="text-[13px] text-ink3 leading-snug max-lg:hidden">{KINDS[k].blurb}</span></button> })}</div>
}
export const TOUR_ITEMS: ['private' | 'group', React.ReactNode][] = [['private', <><UserRound size={15} />Private tour</>], ['group', <><Users size={15} />Group tour</>]]
