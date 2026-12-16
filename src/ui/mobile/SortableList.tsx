import { GripVerticalIcon } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { scrollParent } from '@/lib/scroll'
import { cn } from '@/lib/utils'
import { autoScrollSpeed, shiftFor, targetIndex } from './reorder'

export interface RowState {
  index: number
  dragging: boolean
  /** Props for the drag handle; render them with <Grip>. */
  grip: GripProps
}

export interface GripProps {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void
  onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void
  onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void
  onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void
}

/** The drag handle. `touch-action: none` is what lets a finger drag it instead of scrolling the sheet. */
export function Grip({ grip, label, className }: { grip: GripProps; label: string; className?: string }) {
  return (
    <button
      type="button"
      data-testid="row-grip"
      aria-label={`Reorder ${label}. Drag, or use the up and down arrow keys.`}
      className={cn('grid size-10 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing', className)}
      {...grip}
    >
      <GripVerticalIcon className="size-4" />
    </button>
  )
}

interface DragInfo {
  id: string
  from: number
  pointerId: number
  startY: number
  clientY: number
  centres: number[]
  scroller: HTMLElement
  scroll0: number
  step: number
}

interface DragView {
  id: string
  from: number
  to: number
  dy: number
  step: number
}

interface SortableListProps<T extends { id: string }> {
  items: T[]
  /** `toIndex` is the item's index in `items` order after the move. */
  onMove: (id: string, toIndex: number) => void
  renderRow: (item: T, row: RowState) => ReactNode
  /** Space between rows in px; must match the gap the rows are laid out with. */
  gap?: number
  className?: string
}

/**
 * A list reordered by dragging a handle with a finger, pen or mouse. The browser's HTML5
 * drag-and-drop does not fire for touch, so this uses pointer events: the dragged row follows the
 * pointer, the rows in between slide to open a gap, and the list scrolls near its edges.
 */
export function SortableList<T extends { id: string }>({ items, onMove, renderRow, gap = 8, className }: SortableListProps<T>) {
  const rows = useRef(new Map<string, HTMLElement>())
  const info = useRef<DragInfo | null>(null)
  const view = useRef<DragView | null>(null)
  const raf = useRef(0)
  const [drag, setDrag] = useState<DragView | null>(null)

  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  const update = () => {
    const d = info.current
    if (!d) return
    const dy = d.clientY - d.startY + (d.scroller.scrollTop - d.scroll0)
    const to = targetIndex(d.centres, d.from, d.centres[d.from] + dy)
    const prev = view.current
    if (prev && prev.to === to && prev.dy === dy) return
    if (prev && prev.to !== to) navigator.vibrate?.(6)
    view.current = { id: d.id, from: d.from, to, dy, step: d.step }
    setDrag(view.current)
  }

  const autoScroll = () => {
    const d = info.current
    if (!d) return
    const rect = d.scroller.getBoundingClientRect()
    const speed = autoScrollSpeed(d.clientY, rect.top, rect.bottom)
    if (speed !== 0) {
      d.scroller.scrollTop += speed
      update()
    }
    raf.current = requestAnimationFrame(autoScroll)
  }

  const end = (commit: boolean) => {
    const d = info.current
    const v = view.current
    info.current = null
    view.current = null
    cancelAnimationFrame(raf.current)
    setDrag(null)
    if (commit && d && v && v.to !== v.from) onMove(d.id, v.to)
  }

  const gripFor = (item: T, index: number): GripProps => ({
    onPointerDown: (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const el = rows.current.get(item.id)
      if (!el) return
      e.currentTarget.setPointerCapture(e.pointerId)
      const rects = items.map((it) => rows.current.get(it.id)?.getBoundingClientRect())
      if (rects.some((r) => !r)) return
      const rs = rects as DOMRect[]
      info.current = {
        id: item.id,
        from: index,
        pointerId: e.pointerId,
        startY: e.clientY,
        clientY: e.clientY,
        centres: rs.map((r) => r.top + r.height / 2),
        scroller: scrollParent(el),
        scroll0: scrollParent(el).scrollTop,
        step: rs[index].height + gap,
      }
      navigator.vibrate?.(8)
      update()
      raf.current = requestAnimationFrame(autoScroll)
    },
    onPointerMove: (e) => {
      const d = info.current
      if (!d || d.pointerId !== e.pointerId) return
      d.clientY = e.clientY
      update()
    },
    onPointerUp: (e) => {
      if (info.current?.pointerId === e.pointerId) end(true)
    },
    onPointerCancel: (e) => {
      if (info.current?.pointerId === e.pointerId) end(false)
    },
    onKeyDown: (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
      e.preventDefault()
      const to = index + (e.key === 'ArrowUp' ? -1 : 1)
      if (to < 0 || to >= items.length) return
      onMove(item.id, to)
      // React moves the row in the DOM, which drops focus.
      const grip = e.currentTarget
      requestAnimationFrame(() => grip.focus())
    },
  })

  const styleFor = (id: string, i: number): CSSProperties | undefined => {
    if (!drag) return undefined
    if (id === drag.id) return { transform: `translateY(${drag.dy}px)`, position: 'relative', zIndex: 30, transition: 'none' }
    return { transform: `translateY(${shiftFor(i, drag.from, drag.to, drag.step)}px)`, transition: 'transform 150ms ease' }
  }

  // The grip handlers only read refs when an event fires, never during render.
  // oxlint-disable-next-line react/refs
  const rowViews = items.map((item, i) => (
    <div
      key={item.id}
      ref={(el) => {
        if (el) rows.current.set(item.id, el)
        else rows.current.delete(item.id)
      }}
      data-dragging={drag?.id === item.id}
      className="data-[dragging=true]:*:bg-card data-[dragging=true]:*:shadow-2xl data-[dragging=true]:*:ring-2 data-[dragging=true]:*:ring-primary/60"
      style={styleFor(item.id, i)}
    >
      {renderRow(item, { index: i, dragging: drag?.id === item.id, grip: gripFor(item, i) })}
    </div>
  ))

  return (
    <div className={cn('grid', className)} style={{ gap }}>
      {rowViews}
    </div>
  )
}
