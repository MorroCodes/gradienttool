import { MinusIcon, PlusIcon, ScanIcon } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Button } from '@/components/ui/button'
import { previewPixelRatio } from '@/gl/quality'
import { cn } from '@/lib/utils'
import { clampSize } from '@/state/normalize'
import { selectQuality, useStore } from '@/state/store'
import { ColorHandles } from './ColorHandles'
import { Toolbar } from './Toolbar'

// three.js is large; load the renderer after the interface has painted.
const GradientCanvas = lazy(() => import('@/gl/Scene').then((m) => ({ default: m.GradientCanvas })))

const PAD = 64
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
  { id: 'n', dir: { x: 0, y: -1 }, className: 'left-3 right-3 -top-1.5 h-3', cursor: 'ns-resize' },
  { id: 's', dir: { x: 0, y: 1 }, className: 'left-3 right-3 -bottom-1.5 h-3', cursor: 'ns-resize' },
  { id: 'w', dir: { x: -1, y: 0 }, className: 'top-3 bottom-3 -left-1.5 w-3', cursor: 'ew-resize' },
  { id: 'e', dir: { x: 1, y: 0 }, className: 'top-3 bottom-3 -right-1.5 w-3', cursor: 'ew-resize' },
  { id: 'nw', dir: { x: -1, y: -1 }, className: '-left-2 -top-2 size-4', cursor: 'nwse-resize' },
  { id: 'ne', dir: { x: 1, y: -1 }, className: '-right-2 -top-2 size-4', cursor: 'nesw-resize' },
  { id: 'sw', dir: { x: -1, y: 1 }, className: '-left-2 -bottom-2 size-4', cursor: 'nesw-resize' },
  { id: 'se', dir: { x: 1, y: 1 }, className: '-right-2 -bottom-2 size-4', cursor: 'nwse-resize' },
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

export function Workspace() {
  const width = useStore((s) => s.settings.width)
  const height = useStore((s) => s.settings.height)
  const transparent = useStore((s) => s.settings.background.transparent)
  const quality = useStore(selectQuality)
  const interacting = useStore((s) => s.interacting)
  const interactionScale = useStore((s) => s.interactionScale)
  const showHandles = useStore((s) => s.showHandles)
  const setSize = useStore((s) => s.setSize)
  const setInteracting = useStore((s) => s.setInteracting)

  const viewport = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [zoom, setZoom] = useState<number | null>(null)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [resizing, setResizing] = useState(false)
  const resizeRef = useRef<ResizeDrag | null>(null)
  const panRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null)

  useEffect(() => {
    const el = viewport.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setBox({ w: entry.contentRect.width, h: entry.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const fit = clampScale(Math.min((box.w - PAD * 2) / width, (box.h - PAD * 2) / height, 1))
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
        zoomAt((zoom ?? fit) * Math.exp(-e.deltaY * 0.01), e.clientX - rect.left - rect.width / 2, e.clientY - rect.top - rect.height / 2)
      } else {
        setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }))
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoom, fit, zoomAt])

  const resetView = () => {
    setZoom(null)
    setPan({ x: 0, y: 0 })
  }

  const onViewportPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    if (e.button !== 0 && e.button !== 1) return
    e.currentTarget.setPointerCapture(e.pointerId)
    panRef.current = { x: pan.x, y: pan.y, px: e.clientX, py: e.clientY }
  }
  const onViewportPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = panRef.current
    if (p) setPan({ x: p.x + e.clientX - p.px, y: p.y + e.clientY - p.py })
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
    <section className="relative flex min-w-0 flex-1 flex-col bg-neutral-950" data-testid="workspace">
      <Toolbar />
      <div
        ref={viewport}
        data-testid="viewport"
        className="relative min-h-0 flex-1 touch-none overflow-hidden bg-[radial-gradient(circle_at_center,oklch(0.22_0_0),oklch(0.14_0_0))]"
        onPointerDown={onViewportPointerDown}
        onPointerMove={onViewportPointerMove}
        onPointerUp={() => (panRef.current = null)}
        onPointerCancel={() => (panRef.current = null)}
        onDoubleClick={(e) => e.target === e.currentTarget && resetView()}
      >
        <div
          data-testid="artboard"
          className="absolute"
          style={{ width: cssW, height: cssH, left: box.w / 2 + pan.x - cssW / 2, top: box.h / 2 + pan.y - cssH / 2 }}
        >
          <div className={cn('absolute inset-0 overflow-hidden shadow-2xl ring-1 ring-white/10', transparent && 'bg-[conic-gradient(#2c2c2c_25%,#1e1e1e_0_50%,#2c2c2c_0_75%,#1e1e1e_0)] bg-[length:16px_16px]')}>
            {box.w > 0 && (
              <Suspense fallback={<div className="grid size-full place-items-center text-xs text-muted-foreground">Loading renderer…</div>}>
                <GradientCanvas dpr={dpr} />
              </Suspense>
            )}
          </div>
          {showHandles && !resizing && <ColorHandles width={cssW} height={cssH} />}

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
      </div>
    </section>
  )
}
