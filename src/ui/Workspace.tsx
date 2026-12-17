import { MinusIcon, PlusIcon, ScanIcon } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { previewPixelRatio } from '@/gl/quality'
import { cn } from '@/lib/utils'
import { clampSize } from '@/state/normalize'
import { selectQuality, useStore } from '@/state/store'
import { ColorHandles } from './ColorHandles'
import { TextHandles } from './TextHandles'

// three.js is large; load the renderer after the interface has painted.
const GradientCanvas = lazy(() => import('@/gl/Scene').then((m) => ({ default: m.GradientCanvas })))

const PAD = 64
const DEFAULT_PADDING = { top: PAD, right: PAD, bottom: PAD, left: PAD }
const ZERO_PAN = { x: 0, y: 0 }
const TAP_MAX_MOVE = 10
const TAP_MAX_MS = 280
const DOUBLE_TAP_MS = 320

export interface Padding {
  top: number
  right: number
  bottom: number
  left: number
}
const MIN_SCALE = 0.05
const MAX_SCALE = 8

type Dir = { x: -1 | 0 | 1; y: -1 | 0 | 1 }

interface HandleSpec {
  id: string
  dir: Dir
  className: string
  cursor: string
}

const HANDLES: HandleSpec[] = [
  { id: 'n', dir: { x: 0, y: -1 }, className: 'left-3 right-3 -top-1.5 h-3 pointer-coarse:before:absolute pointer-coarse:before:-inset-y-3.5 pointer-coarse:before:inset-x-0 pointer-coarse:before:content-[""]', cursor: 'ns-resize' },
  { id: 's', dir: { x: 0, y: 1 }, className: 'left-3 right-3 -bottom-1.5 h-3 pointer-coarse:before:absolute pointer-coarse:before:-inset-y-3.5 pointer-coarse:before:inset-x-0 pointer-coarse:before:content-[""]', cursor: 'ns-resize' },
  { id: 'w', dir: { x: -1, y: 0 }, className: 'top-3 bottom-3 -left-1.5 w-3 pointer-coarse:before:absolute pointer-coarse:before:-inset-x-3.5 pointer-coarse:before:inset-y-0 pointer-coarse:before:content-[""]', cursor: 'ew-resize' },
  { id: 'e', dir: { x: 1, y: 0 }, className: 'top-3 bottom-3 -right-1.5 w-3 pointer-coarse:before:absolute pointer-coarse:before:-inset-x-3.5 pointer-coarse:before:inset-y-0 pointer-coarse:before:content-[""]', cursor: 'ew-resize' },
  { id: 'nw', dir: { x: -1, y: -1 }, className: '-left-2 -top-2 size-4 pointer-coarse:before:absolute pointer-coarse:before:-inset-3.5 pointer-coarse:before:content-[""]', cursor: 'nwse-resize' },
  { id: 'ne', dir: { x: 1, y: -1 }, className: '-right-2 -top-2 size-4 pointer-coarse:before:absolute pointer-coarse:before:-inset-3.5 pointer-coarse:before:content-[""]', cursor: 'nesw-resize' },
  { id: 'sw', dir: { x: -1, y: 1 }, className: '-left-2 -bottom-2 size-4 pointer-coarse:before:absolute pointer-coarse:before:-inset-3.5 pointer-coarse:before:content-[""]', cursor: 'nesw-resize' },
  { id: 'se', dir: { x: 1, y: 1 }, className: '-right-2 -bottom-2 size-4 pointer-coarse:before:absolute pointer-coarse:before:-inset-3.5 pointer-coarse:before:content-[""]', cursor: 'nwse-resize' },
]

const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s))

/** Rounds to whole pixels, snapping to multiples of 8 when close (tolerance shrinks as you zoom in). */
const snap = (v: number, scale: number) => {
  const eight = Math.round(v / 8) * 8
  return Math.abs(v - eight) <= 4 / scale ? eight : Math.round(v)
}

interface ResizeDrag {
  startX: number
  startY: number
  w0: number
  h0: number
  scale: number
  pan: { x: number; y: number }
  dir: Dir
  restoreFit: boolean
}

interface WorkspaceProps {
  /** Rendered above the viewport (the desktop toolbar). */
  header?: ReactNode
  /** Floating controls drawn over the viewport. */
  overlay?: ReactNode
  /** Space kept free around the artboard when it is fitted. */
  padding?: Padding
  /** Show colour handles, resize handles and the zoom controls. Off gives a clean view. */
  chrome?: boolean
  /** Touch behaviour: one finger pans anywhere, two fingers pinch, double tap refits, no zoom buttons. */
  touch?: boolean
}

export function Workspace({ header, overlay, padding = DEFAULT_PADDING, chrome = true, touch = false }: WorkspaceProps) {
  const width = useStore((s) => s.settings.width)
  const height = useStore((s) => s.settings.height)
  const transparent = useStore((s) => s.settings.background.transparent)
  const quality = useStore(selectQuality)
  const interacting = useStore((s) => s.interacting)
  const interactionScale = useStore((s) => s.interactionScale)
  const showHandles = useStore((s) => s.showHandles) && chrome
  const setSize = useStore((s) => s.setSize)
  const setInteracting = useStore((s) => s.setInteracting)

  const viewport = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [zoom, setZoom] = useState<number | null>(null)
  const [panState, setPan] = useState({ x: 0, y: 0 })
  // On touch, a view that is still fitted stays centred as the sheet changes size, so there is nothing to pan.
  const pan = touch && zoom === null ? ZERO_PAN : panState
  const [resizing, setResizing] = useState(false)
  const resizeRef = useRef<ResizeDrag | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<
    | { kind: 'pan'; x: number; y: number; px: number; py: number }
    | { kind: 'pinch'; dist0: number; scale0: number; qx: number; qy: number }
    | null
  >(null)
  const tap = useRef<{ t: number; x: number; y: number; moved: boolean } | null>(null)
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null)

  useEffect(() => {
    const el = viewport.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setBox({ w: entry.contentRect.width, h: entry.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const availW = Math.max(1, box.w - padding.left - padding.right)
  const availH = Math.max(1, box.h - padding.top - padding.bottom)
  // The artboard is centred in the padded area, and zoom/pan coordinates are relative to that centre.
  const originX = padding.left + availW / 2
  const originY = padding.top + availH / 2
  const fit = clampScale(Math.min(availW / width, availH / height, 1))
  const scale = zoom ?? (box.w ? fit : 0.5)
  const cssW = width * scale
  const cssH = height * scale
  const dpr = previewPixelRatio(quality, cssW, cssH, window.devicePixelRatio || 1, interacting ? interactionScale : 1)

  const zoomAt = useCallback(
    (next: number, cx: number, cy: number) => {
      const s = clampScale(next)
      const current = zoom ?? fit
      const qx = (cx - pan.x) / current
      const qy = (cy - pan.y) / current
      setZoom(s)
      setPan({ x: cx - qx * s, y: cy - qy * s })
    },
    [zoom, fit, pan],
  )

  // Wheel: pinch / ctrl+wheel zooms around the cursor, plain wheel pans. Needs a non-passive listener.
  useEffect(() => {
    const el = viewport.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect()
        zoomAt((zoom ?? fit) * Math.exp(-e.deltaY * 0.01), e.clientX - rect.left - originX, e.clientY - rect.top - originY)
      } else {
        setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }))
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoom, fit, zoomAt, originX, originY])

  const resetView = () => {
    setZoom(null)
    setPan({ x: 0, y: 0 })
  }

  const beginGesture = () => {
    const pts = [...pointers.current.values()]
    if (pts.length === 1) {
      gesture.current = touch && zoom === null ? null : { kind: 'pan', px: pts[0].x, py: pts[0].y, x: pan.x, y: pan.y }
    } else if (pts.length >= 2 && touch && viewport.current) {
      const [a, b] = pts
      const rect = viewport.current.getBoundingClientRect()
      const scale0 = zoom ?? fit
      const mx = (a.x + b.x) / 2 - rect.left - originX
      const my = (a.y + b.y) / 2 - rect.top - originY
      gesture.current = { kind: 'pinch', dist0: Math.hypot(a.x - b.x, a.y - b.y) || 1, scale0, qx: (mx - pan.x) / scale0, qy: (my - pan.y) / scale0 }
    } else gesture.current = null
  }

  const onViewportPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Without touch support only the empty background pans; handles stop their own events from reaching here.
    if (!touch && e.target !== e.currentTarget) return
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    tap.current = pointers.current.size === 1 ? { t: performance.now(), x: e.clientX, y: e.clientY, moved: false } : null
    beginGesture()
  }

  const onViewportPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    if (tap.current && Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) > TAP_MAX_MOVE) tap.current.moved = true
    if (g?.kind === 'pan') setPan({ x: g.x + e.clientX - g.px, y: g.y + e.clientY - g.py })
    else if (g?.kind === 'pinch' && viewport.current) {
      const [a, b] = [...pointers.current.values()]
      const rect = viewport.current.getBoundingClientRect()
      const s = clampScale(g.scale0 * (Math.hypot(a.x - b.x, a.y - b.y) / g.dist0))
      const mx = (a.x + b.x) / 2 - rect.left - originX
      const my = (a.y + b.y) / 2 - rect.top - originY
      setZoom(s)
      setPan({ x: mx - g.qx * s, y: my - g.qy * s })
    }
  }

  const onViewportPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return
    const t = tap.current
    tap.current = null
    if (touch && e.type === 'pointerup' && t && !t.moved && performance.now() - t.t < TAP_MAX_MS) {
      const last = lastTap.current
      if (last && t.t - last.t < DOUBLE_TAP_MS && Math.hypot(t.x - last.x, t.y - last.y) < 40) {
        lastTap.current = null
        resetView()
      } else lastTap.current = { t: t.t, x: t.x, y: t.y }
    }
    beginGesture()
  }

  const startResize = (e: ReactPointerEvent<HTMLDivElement>, dir: Dir) => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    resizeRef.current = { startX: e.clientX, startY: e.clientY, w0: width, h0: height, scale, pan: { ...pan }, dir, restoreFit: zoom === null }
    // Freeze the view so the artboard doesn't rescale under the cursor while dragging.
    setZoom(scale)
    setResizing(true)
    setInteracting(true)
  }

  const moveResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = resizeRef.current
    if (!r) return
    const fromCentre = e.altKey ? 2 : 1
    let w = r.w0 + r.dir.x * ((e.clientX - r.startX) / r.scale) * fromCentre
    let h = r.h0 + r.dir.y * ((e.clientY - r.startY) / r.scale) * fromCentre
    if (e.shiftKey) {
      const ratio = r.w0 / r.h0
      if (r.dir.x !== 0 && r.dir.y !== 0) {
        // Corner: follow whichever axis moved further relative to its start size.
        if (Math.abs(w / r.w0 - 1) >= Math.abs(h / r.h0 - 1)) h = w / ratio
        else w = h * ratio
      } else if (r.dir.x !== 0) h = w / ratio
      else w = h * ratio
    }
    const next = clampSize(snap(w, r.scale), snap(h, r.scale))
    setSize(next.width, next.height)
    if (!e.altKey) {
      setPan({ x: r.pan.x + (r.dir.x * (next.width - r.w0) * r.scale) / 2, y: r.pan.y + (r.dir.y * (next.height - r.h0) * r.scale) / 2 })
    } else setPan(r.pan)
  }

  const endResize = () => {
    const r = resizeRef.current
    if (!r) return
    resizeRef.current = null
    setResizing(false)
    setInteracting(false)
    if (r.restoreFit) resetView()
  }

  return (
    <section className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-neutral-950" data-testid="workspace">
      {header}
      <div
        ref={viewport}
        data-testid="viewport"
        className="relative min-h-0 flex-1 touch-none overflow-hidden bg-[radial-gradient(circle_at_center,oklch(0.22_0_0),oklch(0.14_0_0))]"
        onPointerDown={onViewportPointerDown}
        onPointerMove={onViewportPointerMove}
        onPointerUp={onViewportPointerUp}
        onPointerCancel={onViewportPointerUp}
        onDoubleClick={(e) => e.target === e.currentTarget && resetView()}
      >
        <div
          data-testid="artboard"
          className="absolute"
          style={{ width: cssW, height: cssH, left: originX + pan.x - cssW / 2, top: originY + pan.y - cssH / 2 }}
        >
          <div className={cn('absolute inset-0 overflow-hidden shadow-2xl ring-1 ring-white/10', transparent && 'bg-[conic-gradient(#2c2c2c_25%,#1e1e1e_0_50%,#2c2c2c_0_75%,#1e1e1e_0)] bg-[length:16px_16px]')}>
            {box.w > 0 && (
              <Suspense fallback={<div className="grid size-full place-items-center text-xs text-muted-foreground">Loading renderer…</div>}>
                <GradientCanvas dpr={dpr} />
              </Suspense>
            )}
          </div>
          {showHandles && !resizing && (
            <>
              <ColorHandles width={cssW} height={cssH} />
              <TextHandles width={cssW} height={cssH} />
            </>
          )}

          {/* Hidden with the colour handles for a clean view; kept mounted during a drag so pointer capture survives. */}
          {(showHandles || resizing) &&
            HANDLES.map((h) => (
              <div
                key={h.id}
                data-testid={`resize-${h.id}`}
                className={cn('absolute z-20 touch-none', h.className, h.id.length === 2 && 'rounded-sm border border-white/80 bg-neutral-900 shadow')}
                style={{ cursor: h.cursor }}
                onPointerDown={(e) => startResize(e, h.dir)}
                onPointerMove={moveResize}
                onPointerUp={endResize}
                onPointerCancel={endResize}
              />
            ))}

          {resizing && (
            <div className="pointer-events-none absolute -bottom-9 left-1/2 -translate-x-1/2 rounded-md bg-black/80 px-2 py-1 font-mono text-xs text-white" data-testid="size-badge">
              {width} × {height}
            </div>
          )}
        </div>

        {!touch && chrome && (
        <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-lg border bg-card/80 p-1 backdrop-blur">
          <Button variant="ghost" size="icon-xs" aria-label="Zoom out" onClick={() => zoomAt(scale / 1.25, 0, 0)}>
            <MinusIcon />
          </Button>
          <button type="button" className="w-12 text-center font-mono text-xs tabular-nums" aria-label="Reset zoom to 100%" onClick={() => zoomAt(1, 0, 0)} data-testid="zoom-level">
            {Math.round(scale * 100)}%
          </button>
          <Button variant="ghost" size="icon-xs" aria-label="Zoom in" onClick={() => zoomAt(scale * 1.25, 0, 0)}>
            <PlusIcon />
          </Button>
          <Button variant="ghost" size="icon-xs" aria-label="Fit to window" onClick={resetView}>
            <ScanIcon />
          </Button>
        </div>
        )}
      </div>
      {overlay}
    </section>
  )
}
