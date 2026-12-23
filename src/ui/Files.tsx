import { useRef, useState } from 'react'
import { FileText, FileUp, Image as ImageIcon, X } from 'lucide-react'
import type { DocFile } from '../../shared/types'
import { plural } from '../../shared/format'
import { mediaUrl, uploadDoc } from '../lib/api'
import { oops } from '../lib/app'
import { Btn } from './kit'
import { SortList, SortRow } from './Sort'

export const FILE_TYPES = 'application/pdf,image/jpeg,image/png,image/webp'
/** Uploads files one by one and hands back those that worked. */
export function useDocUpload(onAdd: (f: DocFile[]) => void) {
  const [busy, setBusy] = useState('')
  const add = async (l: FileList | File[] | null) => { if (!l?.length) return; const got: DocFile[] = []; for (const f of Array.from(l).slice(0, 10)) { setBusy(f.name); try { got.push(await uploadDoc(f)) } catch (e) { oops(e) } } setBusy(''); if (got.length) onAdd(got) }
  return { busy, add }
}
export const FileIcon = ({ f }: { f: DocFile }) => f.kind === 'pdf' ? <FileText size={18} className="text-chili shrink-0" /> : <ImageIcon size={18} className="text-teal shrink-0" />
export const FileRow = ({ f, onRemove }: { f: DocFile; onRemove: () => void }) => <><FileIcon f={f} /><a href={mediaUrl(f.id)} target="_blank" rel="noreferrer" className="grow min-w-0 truncate link !text-ink font-medium">{f.name}</a><span className="text-[13.5px] text-ink3 whitespace-nowrap">{plural(f.pages, 'page')}</span><Btn kind="g" sm aria-label={`Remove ${f.name}`} icon={<X size={16} />} onClick={onRemove} /></>
export function FileDrop({ files, onChange }: { files: DocFile[]; onChange: (f: DocFile[]) => void }) {
  const input = useRef<HTMLInputElement>(null), [over, setOver] = useState(false), up = useDocUpload((n) => onChange([...files, ...n]))
  return (
    <div>
      {files.length > 0 && <div className="mb-3"><SortList items={files} idOf={(f) => f.id} onChange={onChange}>{(f) => <SortRow key={f.id} id={f.id} label={f.name} className="bg-sand rounded-xl pr-1.5 min-h-11"><FileRow f={f} onRemove={() => onChange(files.filter((x) => x.id !== f.id))} /></SortRow>}</SortList></div>}
      <button type="button" disabled={!!up.busy} onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); up.add(e.dataTransfer.files) }} className={`w-full rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${over ? 'border-jamun bg-jamun-t' : 'border-line2 hover:bg-sand'}`}><FileUp size={22} className="mx-auto text-jamun" /><b className="font-head font-[650] block mt-1.5">{up.busy ? `Adding ${up.busy}` : 'Drop files here, or choose them'}</b><span className="text-[14px] text-ink3">PDF, JPG or PNG, up to 4 MB each</span></button>
      <input ref={input} type="file" hidden multiple accept={FILE_TYPES} onChange={(e) => { up.add(e.target.files); e.target.value = '' }} />
    </div>
  )
}
