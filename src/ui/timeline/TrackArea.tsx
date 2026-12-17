import { ChevronDownIcon, ClockIcon } from 'lucide-react'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'
import { roundTime, snapToGrid } from '@/state/animation'
import { usePlayback } from '@/state/playback'
import { useStore } from '@/state/store'
import type { Track } from '@/state/types'
import { KeyDiamond } from './KeyDiamond'
import { GroupKeys } from './GroupKeys'
import { buildRows, visibleRows, type Row } from './rows'
import { clampZoom, LABEL_WIDTH, LANE_PAD, laneWidthFor, pixelsPerSecond, ROW_HEIGHT, RULER_HEIGHT, rulerTicks, timelineSpan, timeToX, xToTime } from './timelineLayout'
import { useScrub } from './useScrub'

const GROUP_HEIGHT = 26

function RulerHead({ pps }: { pps: number }) {
  const t = usePlayback((s) => s.playhead)
  return <div className="pointer-events-none absolute top-0 h-full w-px bg-primary" style={{ left: timeToX(t, pps) }}><div className="absolute -top-px left-1/2 size-2.5 -translate-x-1/2 rotate-45 rounded-[2px] bg-primary" /></div>
}

function Ruler({ span, duration, pps, width }: { span: number; duration: number; pps: number; width: number }) {
  const ticks = useMemo(() => rulerTicks(span, pps), [span, pps])
  const scrub = useScrub(pps)
  return (
    <div className="relative cursor-col-resize border-b bg-card" style={{ width, height: RULER_HEIGHT }} data-testid="ruler" {...scrub}>
      <svg className="pointer-events-none absolute inset-0" width={width} height={RULER_HEIGHT} aria-hidden>
        {ticks.map((tick) => (
          <line key={tick.t} x1={timeToX(tick.t, pps) + 0.5} x2={timeToX(tick.t, pps) + 0.5} y1={tick.major ? 14 : 19} y2={RULER_HEIGHT} className={tick.major ? 'stroke-muted-foreground' : 'stroke-border'} />
        ))}
        {ticks.map((tick) =>
          tick.label ? (
            <text key={`l${tick.t}`} x={timeToX(tick.t, pps) + 4} y={11} className="fill-muted-foreground font-mono" fontSize="9.5">
              {tick.label}
            </text>
          ) : null,
        )}
      </svg>
      {span > duration && <div className="pointer-events-none absolute inset-y-0 right-0 bg-black/40" style={{ left: timeToX(duration, pps) }} />}
      <RulerHead pps={pps} />
    </div>
  )
}

function Playhead({ pps }: { pps: number }) {
  const t = usePlayback((s) => s.playhead)
  return <div className="pointer-events-none absolute top-0 bottom-0 z-20 w-px bg-primary/80" style={{ left: LABEL_WIDTH + timeToX(t, pps) }} data-testid="playhead" />
}

const labelCell = 'sticky left-0 z-40 flex shrink-0 items-center gap-1.5 border-r border-b bg-card'

function GroupRow({ row, width, laneWidth, pps, duration }: { row: Extract<Row, { type: 'group' }>; width: number; laneWidth: number; pps: number; duration: number }) {
  const collapsed = usePlayback((s) => !!s.collapsedGroups[row.key])
  const setCollapsed = usePlayback((s) => s.setGroupCollapsed)
  const scrub = useScrub(pps)
  return (
    <div className="flex" style={{ height: GROUP_HEIGHT, width }} data-testid="track-group" data-collapsed={collapsed}>
      <div className={cn(labelCell, 'bg-muted/60')} style={{ width: LABEL_WIDTH }}>
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${row.label}`}
          data-testid="track-group-toggle"
          className="flex h-full min-w-0 flex-1 items-center gap-1.5 px-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          onClick={() => setCollapsed(row.key, !collapsed)}
        >
          <ChevronDownIcon className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', collapsed && '-rotate-90')} />
          {row.swatch && <span className="size-3 shrink-0 rounded-full border border-white/25" style={{ backgroundColor: row.swatch }} />}
          <span className="truncate font-mono text-[11px] font-medium">{row.label}</span>
        </button>
      </div>
      <div className="relative border-b bg-muted/30" style={{ width: laneWidth }} data-testid="group-lane" {...scrub}>
        <GroupKeys times={row.times} pps={pps} duration={duration} />
      </div>
    </div>
  )
}

const TrackRow = memo(function TrackRow({ track, label, pps, laneWidth, width, duration, fps }: { track: Track; label: string; pps: number; laneWidth: number; width: number; duration: number; fps: number }) {
  const scrub = useScrub(pps)
  const snap = useStore((s) => s.prefs.snap)
  const first = track.keys[0]?.t ?? 0
  const last = track.keys[track.keys.length - 1]?.t ?? 0
  return (
    <div className="flex" style={{ height: ROW_HEIGHT, width }} data-testid="track-row" data-field={track.target.field} data-track-id={track.id}>
      <div className={cn(labelCell, 'pr-2 pl-7')} style={{ width: LABEL_WIDTH }}>
        <span className="min-w-0 flex-1 truncate text-xs">{label}</span>
        <Button variant="ghost" size="icon-xs" className="text-amber-300" aria-label={`Stop animating ${label}`} title="Stop animating: keeps the value at the playhead" data-testid="track-remove" onClick={() => useStore.getState().disarmProperty(track.id)}>
          <ClockIcon />
        </Button>
      </div>
      <div
        className="relative border-b"
        style={{ width: laneWidth }}
        data-testid="lane"
        {...scrub}
        onDoubleClick={(e) => {
          // Only on empty lane: a double-click on a keyframe is about that keyframe.
          if (e.target !== e.currentTarget) return
          const at = xToTime(e.clientX - e.currentTarget.getBoundingClientRect().left, pps)
          useStore.getState().addKeyAt(track.id, e.shiftKey ? roundTime(at) : snapToGrid(at, snap))
        }}
      >
        {laneWidth > timeToX(duration, pps) + LANE_PAD && <div className="pointer-events-none absolute inset-y-0 right-0 bg-black/30" style={{ left: timeToX(duration, pps) }} />}
        {last > first && <div className="pointer-events-none absolute top-1/2 h-px bg-amber-300/35" style={{ left: timeToX(first, pps), width: (last - first) * pps }} />}
        {track.keys.map((_, i) => (
          <KeyDiamond key={i} track={track} index={i} pps={pps} duration={duration} fps={fps} />
        ))}
      </div>
    </div>
  )
})

/** Ruler, playhead and one row per animated property, scrolling together; the label column stays put. */
export function TrackArea() {
  const layers = useStore((s) => s.settings.layers)
  const effects = useStore((s) => s.settings.effects)
  const timeline = useStore((s) => s.settings.timeline)
  const zoom = usePlayback((s) => s.timelineZoom)
  const setZoom = usePlayback((s) => s.setTimelineZoom)
  const collapsed = usePlayback((s) => s.collapsedGroups)
  const rows = useMemo(() => visibleRows(buildRows({ layers, effects, timeline }), collapsed), [layers, effects, timeline, collapsed])

  const scroller = useRef<HTMLDivElement>(null)
  const [viewWidth, setViewWidth] = useState(0)
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setViewWidth(entry.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const span = timelineSpan(timeline)
  const fitWidth = Math.max(160, viewWidth - LABEL_WIDTH)
  const pps = pixelsPerSecond(fitWidth, span, zoom)
  const laneWidth = laneWidthFor(span, pps)
  const width = LABEL_WIDTH + laneWidth

  // Zooming keeps the playhead in view; ctrl + wheel zooms like on the canvas.
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const x = LABEL_WIDTH + timeToX(usePlayback.getState().playhead, pps)
    if (x < el.scrollLeft + LABEL_WIDTH || x > el.scrollLeft + el.clientWidth) el.scrollLeft = Math.max(0, x - el.clientWidth / 2)
  }, [zoom, pps])
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      setZoom(clampZoom(usePlayback.getState().timelineZoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [setZoom])

  // While playing, the view follows the playhead.
  useEffect(
    () =>
      usePlayback.subscribe((s, prev) => {
        const el = scroller.current
        if (!el || !s.playing || s.playhead === prev.playhead) return
        const x = LABEL_WIDTH + timeToX(s.playhead, pps)
        if (x > el.scrollLeft + el.clientWidth - 24 || x < el.scrollLeft + LABEL_WIDTH) el.scrollLeft = Math.max(0, x - el.clientWidth * 0.25)
      }),
    [pps],
  )

  return (
    <ScrollArea
      horizontal
      prominent
      className="min-h-0 flex-1"
      contentClassName="flex min-h-full flex-col"
      viewportProps={{
        ref: scroller,
        tabIndex: 0,
        'aria-label': 'Timeline tracks',
        'data-testid': 'timeline-scroller',
        className: 'relative isolate focus-visible:ring-1 focus-visible:ring-ring/60 focus-visible:ring-inset focus-visible:outline-0',
      }}
    >
      <div className="relative flex-1" style={{ width }}>
        <div className="sticky top-0 z-50 flex" style={{ width, height: RULER_HEIGHT }}>
          <div className="sticky left-0 z-50 shrink-0 border-r border-b bg-card" style={{ width: LABEL_WIDTH }} />
          <Ruler span={span} duration={timeline.duration} pps={pps} width={laneWidth} />
        </div>
        {rows.map((row) =>
          row.type === 'group' ? (
            <GroupRow key={row.key} row={row} width={width} laneWidth={laneWidth} pps={pps} duration={timeline.duration} />
          ) : (
            <TrackRow key={row.key} track={row.track} label={row.label} pps={pps} laneWidth={laneWidth} width={width} duration={timeline.duration} fps={timeline.fps} />
          ),
        )}
        {rows.length === 0 && (
          <p className="sticky left-0 flex h-11 items-center px-4 text-xs text-muted-foreground" style={{ width: viewWidth || undefined }} data-testid="timeline-hint">
            <ClockIcon className="mr-2 size-3.5 shrink-0" /> Click the clock next to a slider or colour to animate it. Scrub, then change the value to add keyframes.
          </p>
        )}
        <Playhead pps={pps} />
      </div>
    </ScrollArea>
  )
}
