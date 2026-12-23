import type { ReactNode } from 'react'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'

export const useDragSensors = () => useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
export function SortRow({ id, label, className = '', children }: { id: string; label: string; className?: string; children: ReactNode }) {
  const s = useSortable({ id })
  return <li ref={s.setNodeRef} style={{ transform: CSS.Translate.toString(s.transform), transition: s.transition }} className={`flex items-center gap-1 ${s.isDragging ? 'relative z-10 shadow-pop' : ''} ${className}`}><button type="button" className="p-2 text-ink3 cursor-grab touch-none shrink-0" aria-label={`Move ${label}`} {...s.attributes} {...s.listeners}><GripVertical size={17} /></button>{children}</li>
}
/** A list the user can put in order by dragging, or with the arrow keys. */
export function SortList<T>({ items, idOf, onChange, children, className = 'grid gap-2' }: { items: T[]; idOf: (t: T) => string; onChange: (l: T[]) => void; children: (t: T, i: number) => ReactNode; className?: string }) {
  const sensors = useDragSensors(), ids = items.map(idOf)
  return <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => { if (e.over && e.active.id !== e.over.id) onChange(arrayMove(items, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id)))) }}><SortableContext items={ids} strategy={verticalListSortingStrategy}><ul className={className}>{items.map(children)}</ul></SortableContext></DndContext>
}
