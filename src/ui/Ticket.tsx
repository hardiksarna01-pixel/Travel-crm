import { coverRef } from '../../shared/photos'
import { Link } from 'react-router'
import { Eye } from 'lucide-react'
import type { ItineraryStatus, Kind, SceneKey, ThemeKey } from '../../shared/types'
import { THEMES } from '../../shared/types'
import { fmtDate, money, plural } from '../../shared/format'
import { ago, useApp } from '../lib/app'
import { Cover, Tag } from './kit'
import { KindTag } from './kinds'

export interface ItinRow { id: string; ref: number; brand_id: string; title: string; destination: string; status: ItineraryStatus; theme: ThemeKey; total: number; currency: string; view_count: number; last_viewed_at: string | null; updated_at: string; share_token?: string | null; pictures?: 'photo' | 'art' | null; nights?: number | string | null; kind?: Kind | null; tour?: 'private' | 'group' | null; start_date?: string | null; customer?: string | null; lead_name?: string | null; lead_id?: string | null; scene?: SceneKey; cover_media_id?: string | null; is_template?: boolean; owner_id?: string | null }
export const IT_STATUS: Record<ItineraryStatus, [string, string]> = { draft: ['Draft', 'bg-[#f1ebe6] text-ink2'], sent: ['Sent', 'bg-[#f1e9fa] text-[#65408f]'], viewed: ['Opened by guest', 'bg-teal-t text-teal'], accepted: ['Accepted', 'bg-leaf-t text-leaf'] }
export const ItStatus = ({ s }: { s: ItineraryStatus }) => <span className={`chip ${IT_STATUS[s][1]}`}>{IT_STATUS[s][0]}</span>
export const themeName = (k: ThemeKey) => THEMES.find((t) => t.key === k)?.name || k

/** Quote card shaped like a travel ticket: cover on top, tear line, then the numbers. */
/** Photo for a card: the chosen cover, or the destination's own photo. */
export const rowCover = (i: ItinRow) => coverRef({ cover_media_id: i.cover_media_id || null, pictures: i.pictures || 'photo', destination: i.destination, title: i.title })
export function Ticket({ i }: { i: ItinRow }) {
  const { brand } = useApp(), n = Number(i.nights) || 0
  return (
    <Link to={`/itineraries/${i.id}`} className="ticket card block group transition-shadow hover:shadow-pop" style={{ '--cut': '150px' } as React.CSSProperties}>
      <div className="relative h-[158px] overflow-hidden rounded-t-[13px]"><Cover k={i.scene || 'voyage'} media={rowCover(i)} className="w-full h-full transition-transform duration-500 group-hover:scale-[1.03]" /><span className="absolute top-2.5 right-2.5">{!i.is_template && <ItStatus s={i.status} />}</span>{(i.tour === 'group' || (i.kind && i.kind !== 'package')) && <span className="absolute top-2.5 left-2.5 chip bg-white text-ink2"><KindTag k={i.kind} group={i.tour === 'group'} /></span>}</div>
      <div className="mx-4 border-t-2 border-dashed border-line" />
      <div className="px-4 pt-3 pb-4"><div className="flex items-center gap-2"><Tag sm b={brand(i.brand_id)} /><h3 className="truncate group-hover:text-jamun">{i.title || 'Untitled'}</h3></div>
        <p className="text-[14px] text-ink2 truncate mt-0.5">{i.is_template ? [n ? plural(n, 'night') : '', i.destination].filter(Boolean).join(', ') : [i.customer || i.lead_name || (i.tour === 'group' ? 'Open to all' : 'No guest yet'), i.start_date ? fmtDate(i.start_date) : n ? plural(n, 'night') : ''].filter(Boolean).join(', ')}</p>
        <div className="flex items-end justify-between mt-2"><span className="fig text-[19px]">{i.total ? money(i.total, i.currency) : <span className="text-ink3 text-[15px]">No price yet</span>}</span><span className="text-[13px] text-ink3 inline-flex items-center gap-1">{i.view_count > 0 && <span className="inline-flex items-center gap-1 mr-1.5 text-teal" title={`Last opened ${ago(i.last_viewed_at)}`}><Eye size={14} />{i.view_count}</span>}{themeName(i.theme)}</span></div>
      </div>
    </Link>
  )
}
