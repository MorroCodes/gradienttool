import { useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { useStore } from '@/state/store'
import { clampSheetHeight, snapTo, type SheetSnap } from './sheetLayout'

const TAP_SLOP = 4
export const HANDLE_HEIGHT = 28

interface SheetProps {
  mode: 'bottom' | 'side'
  heights: Record<SheetSnap, number>
  /** Width of the side-docked sheet. */
  dock: number
  snap: SheetSnap
  onSnap: (snap: SheetSnap) => void
  children: ReactNode
}

/**
 * The editing sheet. In the bottom layout it is a normal flex item under the canvas, so it takes
 * space from the canvas instead of covering it, and its height is capped by `heights` (see
 * sheetLayout.ts). In the side layout (landscape phones) it is a fixed-width panel next to the canvas.
 */
export function Sheet({ mode, heights, dock, snap, onSnap, children }: SheetProps) {
  const setInteracting = useStore((s) => s.setInteracting)
  const [dragHeight, setDragHeight] = useState<number | null>(null)
  const drag = useRef<{ startY: number; startH: number; moved: boolean; lastY: number; lastT: number; v: number } | null>(null)

  if (mode === 'side') {
    const open = snap !== 'closed'
    return (
      <aside
        data-testid="sheet"
        data-snap={snap}
        aria-hidden={!open}
        inert={!open}
        className={cn('relative h-full shrink-0 overflow-hidden bg-sidebar text-sidebar-foreground transition-[width] duration-200 ease-out motion-reduce:transition-none', open && 'border-l')}
        style={{ width: open ? dock : 0 }}
      >
        <div className="absolute inset-y-0 left-0" style={{ width: dock }}>
          {children}
        </div>
      </aside>
    )
  }

  const height = dragHeight ?? heights[snap]
  const cycle = () => onSnap(snap === 'tall' ? 'half' : 'tall')

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { startY: e.clientY, startH: height, moved: false, lastY: e.clientY, lastT: e.timeStamp, v: 0 }
  }
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const dy = e.clientY - d.startY
    if (!d.moved && Math.abs(dy) > TAP_SLOP) {
      d.moved = true
      setInteracting(true)
    }
    if (!d.moved) return
    const dt = e.timeStamp - d.lastT
    // Smoothed height velocity (px/ms, positive while growing) for the flick on release.
    if (dt > 0) d.v = 0.6 * d.v + 0.4 * (-(e.clientY - d.lastY) / dt)
    d.lastY = e.clientY
    d.lastT = e.timeStamp
    setDragHeight(clampSheetHeight(d.startH - dy, heights))
  }
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    drag.current = null
    if (!d) return
    setInteracting(false)
    if (!d.moved) {
      if (e.type === 'pointerup') cycle()
      return
    }
    const finalHeight = clampSheetHeight(d.startH - (e.clientY - d.startY), heights)
    setDragHeight(null)
    onSnap(snapTo(finalHeight, d.v, heights))
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      cycle()
    } else if (e.key === 'ArrowUp') onSnap(snap === 'closed' ? 'half' : 'tall')
    else if (e.key === 'ArrowDown') onSnap(snap === 'tall' ? 'half' : 'closed')
  }

  return (
    <section
      data-testid="sheet"
      data-snap={snap}
      aria-hidden={height === 0}
      inert={height === 0}
      className={cn(
        'relative shrink-0 overflow-hidden rounded-t-2xl bg-sidebar text-sidebar-foreground',
        // A closed sheet must be exactly 0px: no border or shadow left behind.
        height > 0 && 'border-t shadow-[0_-8px_24px_rgba(0,0,0,0.35)]',
        dragHeight === null && 'transition-[height] duration-200 ease-out motion-reduce:transition-none',
      )}
      style={{ height }}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label="Resize panel"
        data-testid="sheet-handle"
        className="absolute inset-x-0 top-0 z-10 grid cursor-grab touch-none place-items-center outline-none focus-visible:bg-muted/50"
        style={{ height: HANDLE_HEIGHT }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
      >
        <span className="h-1 w-10 rounded-full bg-muted-foreground/40" />
      </div>
      <div className="absolute inset-x-0 bottom-0" style={{ top: HANDLE_HEIGHT }}>
        {children}
      </div>
    </section>
  )
}

/** A tab's overview with detail panes stacked over it. Every pane fills the same footprint and scrolls inside it. */
export function PaneStack({ root, panes }: { root: ReactNode; panes: { key: string; node: ReactNode }[] }) {
  return (
    <div className="relative size-full">
      <div className="absolute inset-0 overflow-y-auto overscroll-contain" inert={panes.length > 0} data-testid="pane-root">
        {root}
      </div>
      {panes.map((p, i) => (
        <div
          key={p.key}
          data-testid="pane"
          inert={i < panes.length - 1}
          className="absolute inset-0 flex flex-col bg-sidebar duration-200 animate-in fade-in slide-in-from-bottom-6 motion-reduce:animate-none"
        >
          {p.node}
        </div>
      ))}
    </div>
  )
}
