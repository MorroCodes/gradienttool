import { useRef } from 'react'
import { usePlayback } from '@/state/playback'
import { useStore } from '@/state/store'
import { KeyframeInspector } from './KeyframeInspector'
import { TrackArea } from './TrackArea'
import { clampPanelHeight, panelHeight } from './timelineLayout'
import { TransportBar } from './TransportBar'

/** Drag the top edge to resize; arrow keys work too. */
function ResizeHandle({ height, available }: { height: number; available: number }) {
  const setHeight = usePlayback((s) => s.setTimelineHeight)
  const drag = useRef<{ y: number; h: number } | null>(null)
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize timeline"
      aria-valuenow={height}
      tabIndex={0}
      data-testid="timeline-resize"
      className="absolute inset-x-0 -top-1 z-50 h-2 cursor-row-resize touch-none outline-none hover:bg-primary/30 focus-visible:bg-primary/40"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { y: e.clientY, h: height }
        useStore.getState().setInteracting(true)
      }}
      onPointerMove={(e) => {
        if (drag.current) setHeight(clampPanelHeight(drag.current.h + drag.current.y - e.clientY, available))
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
        e.preventDefault()
        setHeight(clampPanelHeight(height + (e.key === 'ArrowUp' ? 24 : -24), available))
      }}
    />
  )
}

/**
 * The timeline under the canvas. It is a layout item of the centre column, never an overlay, and
 * its height is capped so the canvas keeps at least 40% of the column (see panelHeight).
 */
export function TimelinePanel({ available }: { available: number }) {
  const collapsed = usePlayback((s) => s.timelineCollapsed)
  const preferred = usePlayback((s) => s.timelineHeight)
  const hasTracks = useStore((s) => s.settings.timeline.tracks.length > 0)
  const height = panelHeight({ collapsed, hasTracks, preferred }, available)

  return (
    <section aria-label="Timeline" data-testid="timeline" className="@container relative flex shrink-0 flex-col border-t bg-neutral-900/90" style={{ height }}>
      {!collapsed && hasTracks && <ResizeHandle height={height} available={available} />}
      <TransportBar />
      {!collapsed && hasTracks && <KeyframeInspector />}
      {!collapsed && <TrackArea />}
    </section>
  )
}
