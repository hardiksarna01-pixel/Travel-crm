import { useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, ImageOff, ImagePlus, Search, Trash2 } from 'lucide-react'
import type { SceneKey } from '../../shared/types'
import { PHOTOS } from '../../shared/photos'
import { SCENE_NAMES } from '../art/scenes'
import { api, mediaUrl, qs, uploadImage } from '../lib/api'
import { oops, toast, useApp } from '../lib/app'
import { Art, Btn, confirmBox, Modal, Seg, Skel } from './kit'

export interface PickedPhoto { ref: string; credit?: string }
interface Media { id: string; name: string; credit: string }
interface Found { title: string; name: string; thumb: string; by: string; lic: string }
type Tab = 'built' | 'mine' | 'find'
const Tile = ({ src, name, sub, onClick, busy }: { src: string; name: string; sub?: string; onClick?: () => void; busy?: boolean }) => <button type="button" disabled={!onClick || busy} onClick={onClick} className="block w-full text-left rounded-xl overflow-hidden border border-line bg-card enabled:hover:border-jamun enabled:hover:shadow-pop transition-shadow"><img src={src} alt="" loading="lazy" className={`w-full aspect-[3/2] object-cover ${busy ? 'opacity-40' : ''}`} /><span className="block px-2 py-1.5 text-[13.5px] leading-tight line-clamp-2">{name}{sub && <span className="block text-[12px] text-ink3 truncate">{sub}</span>}</span></button>
const grid = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3'

/** Built-in photos, the team's own uploads, and a search across millions of freely licensed ones. */
export function PhotoBrowser({ onPick, manage, start = '' }: { onPick?: (p: PickedPhoto) => void; manage?: boolean; start?: string }) {
  const { can } = useApp(), qc = useQueryClient(), file = useRef<HTMLInputElement>(null), [tab, setTab] = useState<Tab>(PHOTOS.length ? 'built' : 'mine'), [q, setQ] = useState(''), [web, setWeb] = useState(start), [asked, setAsked] = useState(''), [busy, setBusy] = useState('')
  const mine = useQuery({ queryKey: ['library'], queryFn: () => api.get<{ media: Media[] }>('/library') }), found = useQuery({ queryKey: ['find-photos', asked], enabled: tab === 'find' && asked.length > 1, staleTime: Infinity, retry: false, queryFn: () => api.get<{ photos: Found[] }>(`/library/find${qs({ q: asked })}`) })
  const built = useMemo(() => { const w = q.toLowerCase().split(/\s+/).filter(Boolean); return PHOTOS.filter((p) => w.every((x) => `${p.name} ${p.at} ${p.m.join(' ')}`.toLowerCase().includes(x))) }, [q]), [show, setShow] = useState(40)
  const add = async (l: FileList | null) => { if (!l?.length) return; setBusy('up'); try { let last = ''; for (const f of l) last = await uploadImage(f); await qc.invalidateQueries({ queryKey: ['library'] }); toast(l.length > 1 ? `${l.length} photos added` : 'Photo added'); setTab('mine'); if (onPick && l.length === 1) onPick({ ref: last }) } catch (e) { oops(e) } finally { setBusy(''); if (file.current) file.current.value = '' } }
  const take = async (f: Found) => { setBusy(f.title); try { const r = await api.post<Media>('/library/import', { title: f.title }); qc.invalidateQueries({ queryKey: ['library'] }); if (onPick) onPick({ ref: r.id, credit: r.credit }); else toast('Saved to your photos') } catch (e) { oops(e) } finally { setBusy('') } }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-4"><Seg label="Photo source" value={tab} onChange={(t) => { setTab(t); if (t === 'find' && web && !asked) setAsked(web) }} items={[['built', 'Sights and activities'], ['mine', 'Your photos'], ['find', 'Find more']]} />{can('itineraries.create') && <Btn className="ml-auto" busy={busy === 'up'} icon={<ImagePlus size={17} />} onClick={() => file.current?.click()}>Upload</Btn>}<input ref={file} type="file" hidden multiple accept="image/jpeg,image/png,image/webp" onChange={(e) => add(e.target.files)} /></div>
      {tab === 'built' && <><div className="relative mb-3 sm:w-80"><Search size={16} className="absolute left-2.5 top-2 text-ink3" /><input aria-label="Filter photos" className="field field-sm pl-8" placeholder="Hawa Mahal, safari, houseboat" value={q} onChange={(e) => { setQ(e.target.value); setShow(40) }} /></div>
        {built.length ? <div className={grid}>{built.slice(0, show).map((p) => <Tile key={p.id} src={mediaUrl(`p:${p.id}`, true)} name={p.name} sub={`${p.by}, ${p.lic}`} onClick={onPick && (() => onPick({ ref: `p:${p.id}` }))} />)}</div> : <p className="text-ink2 py-8 text-center">Nothing here matches. <button type="button" className="link" onClick={() => { setTab('find'); setWeb(q); setAsked(q.trim()) }}>Search for more photos</button></p>}{built.length > show && <div className="text-center mt-4"><Btn onClick={() => setShow(show + 60)}>Show more</Btn></div>}</>}
      {tab === 'mine' && (mine.isPending ? <Skel n={2} h={110} /> : mine.data?.media.length ? <div className={grid}>{mine.data.media.map((m) => <div key={m.id} className="relative"><Tile src={mediaUrl(m.id)} name={m.name || 'Photo'} sub={m.credit} onClick={onPick && (() => onPick({ ref: m.id, credit: m.credit }))} />{manage && can('templates.manage') && <Btn sm aria-label={`Delete ${m.name}`} className="absolute top-2 right-2" icon={<Trash2 size={15} />} onClick={async () => { if (await confirmBox('Delete this photo?', 'Itineraries that use it will lose the picture.')) try { await api.del(`/library/${m.id}`); qc.invalidateQueries({ queryKey: ['library'] }) } catch (e) { oops(e) } }} />}</div>)}</div> : <p className="text-ink2 text-center py-10">Upload your own shots of hotels, cars and guests. JPG or PNG, and large files are shrunk for you.</p>)}
      {tab === 'find' && <><form className="flex gap-2 mb-1.5" onSubmit={(e) => { e.preventDefault(); setAsked(web.trim()) }}><input aria-label="Search for photos" autoFocus className="field sm:max-w-md" placeholder="Rann of Kutch, Hampi, Phi Phi Islands" value={web} onChange={(e) => setWeb(e.target.value)} /><Btn kind="p" type="submit" busy={found.isFetching}>Search</Btn></form><p className="text-[14px] text-ink3 mb-4">Real photographs from Wikimedia Commons that you may use commercially. The photographer is credited on the itinerary for you.</p>
        {found.isError ? <p className="text-chili py-6">{found.error.message}</p> : found.isFetching ? <Skel n={2} h={120} /> : found.data && (found.data.photos.length ? <div className={grid}>{found.data.photos.map((f) => <Tile key={f.title} src={f.thumb} name={f.name} sub={`${f.by}, ${f.lic}`} busy={busy === f.title} onClick={() => take(f)} />)}</div> : <p className="text-ink2 py-8 text-center">No usable photo for “{asked}”. Try the name of the place on its own.</p>)}</>}
      {!onPick && tab === 'find' && !!found.data?.photos.length && <p className="text-[14px] text-ink3 mt-3 inline-flex items-center gap-1.5"><Download size={14} />Choose a photo to save it to your library.</p>}
    </div>
  )
}
export function PicPicker({ title, onClose, onPhoto, onScene, onNone, scene, start }: { title: string; onClose: () => void; onPhoto: (p: PickedPhoto) => void; onScene?: (k: SceneKey) => void; onNone?: () => void; scene?: SceneKey; start?: string }) {
  return (
    <Modal open size="lg" title={title} onClose={onClose} foot={onNone && <Btn icon={<ImageOff size={16} />} onClick={() => { onNone(); onClose() }}>No picture</Btn>}>
      <PhotoBrowser start={start} onPick={(p) => { onPhoto(p); onClose() }} />
      {onScene && <><h3 className="mt-7 mb-2">Or use an illustration</h3><div className="grid grid-cols-3 sm:grid-cols-6 gap-2">{(Object.keys(SCENE_NAMES) as SceneKey[]).map((k) => <button key={k} type="button" aria-pressed={scene === k} onClick={() => { onScene(k); onClose() }} className={`rounded-lg overflow-hidden border-2 text-left ${scene === k ? 'border-jamun' : 'border-line hover:border-line2'}`}><Art k={k} className="w-full h-16" /><span className="block text-[13px] px-1.5 py-1 truncate">{SCENE_NAMES[k]}</span></button>)}</div></>}
    </Modal>
  )
}
