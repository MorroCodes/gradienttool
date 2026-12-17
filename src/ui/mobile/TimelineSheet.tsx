import { ChevronDownIcon, ClockIcon, MinusIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { clampTime, snapToFrame } from '@/state/animation'
import { EASING_LABELS } from '@/state/easing'
import { usePlayback } from '@/state/playback'
import { useStore } from '@/state/store'
import { EASINGS, type Track } from '@/state/types'
import { ColorField } from '../bound'
import { EasingGlyph } from '../timeline/EasingGlyph'
import { GroupKeys } from '../timeline/GroupKeys'
import { KeyDiamond } from '../timeline/KeyDiamond'
import { NumberBox } from '../timeline/NumberBox'
import { buildRows, fallbackLabel, visibleRows, type Row } from '../timeline/rows'
import { SnapToggle } from '../timeline/SnapToggle'
import { formatTime, pixelsPerSecond, timelineSpan, timeToX } from '../timeline/timelineLayout'
import { useScrub } from '../timeline/useScrub'
import { useMobileNav } from './mobileNav'
import { PaneBody, PaneHeader, SheetTitle } from './panes'

function LanePlayhead({ pps }: { pps: number }) {
  const t = usePlayback((s) => s.playhead)
  return <div className="pointer-events-none absolute inset-y-0 z-0 w-px bg-primary" style={{ left: timeToX(t, pps) }} />
}

/** One property's keyframes across the whole timeline. Drag on it to scrub, tap a diamond to edit it, drag a diamond to move it. */
function Lane({ track, duration, fps, span }: { track: Track; duration: number; fps: number; span: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const dispatch = useMobileNav((s) => s.dispatch)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const pps = pixelsPerSecond(width, span, 1)
  const scrub = useScrub(pps)
  const first = track.keys[0]?.t ?? 0
  const last = track.keys[track.keys.length - 1]?.t ?? 0

  return (
    <div ref={ref} className="relative isolate h-10 touch-pan-y rounded-lg bg-muted/40" data-testid="m-lane" {...scrub}>
      {span > duration && <div className="pointer-events-none absolute inset-y-0 right-0 rounded-r-lg bg-black/30" style={{ left: timeToX(duration, pps) }} />}
      {last > first && <div className="pointer-events-none absolute top-1/2 h-px bg-amber-300/35" style={{ left: timeToX(first, pps), width: (last - first) * pps }} />}
      <LanePlayhead pps={pps} />
      {width > 0 &&
        track.keys.map((_, i) => (
          <KeyDiamond
            key={i}
            track={track}
            index={i}
            pps={pps}
            duration={duration}
            fps={fps}
            hit={36}
            onTap={(t) => dispatch({ type: 'push', route: { type: 'keyframe', trackId: track.id, t } })}
          />
        ))}
    </div>
  )
}

/** A group's title (tap to fold it away) with grey copies of its keyframes beside it. */
function GroupHeader({ row, duration, span }: { row: Extract<Row, { type: 'group' }>; duration: number; span: number }) {
  const collapsed = usePlayback((s) => !!s.collapsedGroups[row.key])
  const setCollapsed = usePlayback((s) => s.setGroupCollapsed)
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const pps = pixelsPerSecond(width, span, 1)

  return (
    <div className="mt-1 flex items-center gap-2" data-testid="m-track-group" data-collapsed={collapsed}>
      <button
        type="button"
        aria-expanded={!collapsed}
        aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${row.label}`}
        data-testid="m-group-toggle"
        className="flex min-h-10 w-1/2 min-w-0 shrink-0 items-center gap-2 rounded-lg px-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted/40"
        onClick={() => setCollapsed(row.key, !collapsed)}
      >
        <ChevronDownIcon className={cn('size-4 shrink-0 text-muted-foreground transition-transform', collapsed && '-rotate-90')} />
        {row.swatch && <span className="size-3.5 shrink-0 rounded-full border border-white/25" style={{ backgroundColor: row.swatch }} />}
        <span className="truncate font-mono text-[11px] font-medium">{row.label}</span>
      </button>
      {/* The title has a fixed width so every group's lane covers the same stretch and a time sits at the same x in all of them. */}
      <div ref={ref} className="relative h-6 min-w-16 flex-1 rounded-md bg-muted/30">
        {width > 0 && <GroupKeys times={row.times} pps={pps} duration={duration} />}
      </div>
    </div>
  )
}

function TrackCard({ row, duration, fps, span }: { row: Extract<Row, { type: 'track' }>; duration: number; fps: number; span: number }) {
  const { track, label } = row
  const addKeyAt = useStore((s) => s.addKeyAt)
  const disarm = useStore((s) => s.disarmProperty)
  return (
    <div className="rounded-xl border bg-card/60 p-1.5 pt-0.5" data-testid="m-track" data-field={track.target.field}>
      <div className="flex items-center gap-1 pl-1.5">
        <span className="min-w-0 flex-1 truncate text-xs font-medium">{label}</span>
        <Button variant="ghost" size="icon" className="size-10" aria-label={`Add a keyframe for ${label} at the playhead`} title="Add a keyframe here, holding the current value" onClick={() => addKeyAt(track.id, usePlayback.getState().playhead)}>
          <PlusIcon />
        </Button>
        <Button variant="ghost" size="icon" className="size-10 text-amber-300" aria-label={`Stop animating ${label}`} title="Stop animating: keeps the value at the playhead" onClick={() => disarm(track.id)}>
          <ClockIcon />
        </Button>
      </div>
      <Lane track={track} duration={duration} fps={fps} span={span} />
    </div>
  )
}

/** Timeline tab: every animated property with its keyframes. The play and scrub strip above the sheet moves the playhead. */
export function TimelineSheet() {
  const layers = useStore((s) => s.settings.layers)
  const effects = useStore((s) => s.settings.effects)
  const timeline = useStore((s) => s.settings.timeline)
  const collapsed = usePlayback((s) => s.collapsedGroups)
  const rows = useMemo(() => visibleRows(buildRows({ layers, effects, timeline }), collapsed), [layers, effects, timeline, collapsed])
  const span = timelineSpan(timeline)

  return (
    <div className="pb-4">
      <SheetTitle title="Timeline" hint={rows.length ? 'Drag a lane to scrub. Tap a diamond to edit it.' : 'Animate a property with its clock.'} action={<SnapToggle size="icon" className="size-10" />} />
      <div className="grid gap-2 px-3">
        {rows.length === 0 ? (
          <p className="flex items-start gap-2 rounded-xl border border-dashed p-3 text-xs text-muted-foreground" data-testid="m-timeline-hint">
            <ClockIcon className="mt-0.5 size-4 shrink-0" />
            <span>Nothing is animated yet. Tap the clock next to a slider or a colour in Colors or Effects, move the playhead, then change the value to add a keyframe.</span>
          </p>
        ) : (
          rows.map((row) =>
            row.type === 'group' ? (
              <GroupHeader key={row.key} row={row} duration={timeline.duration} span={span} />
            ) : (
              <TrackCard key={row.key} row={row} duration={timeline.duration} fps={timeline.fps} span={span} />
            ),
          )
        )}
      </div>
    </div>
  )
}

const EASING_CHOICES = EASINGS.map((value) => ({ value, label: EASING_LABELS[value] }))

/** Detail pane for one keyframe: its easing, time and value. */
export function KeyframeDetail({ trackId, t }: { trackId: string; t: number }) {
  const track = useStore((s) => s.settings.timeline.tracks.find((x) => x.id === trackId))
  const duration = useStore((s) => s.settings.timeline.duration)
  const fps = useStore((s) => s.settings.timeline.fps)
  const dispatch = useMobileNav((s) => s.dispatch)
  const { setKeyEase, setKeyValue, moveKey, deleteKey } = useStore.getState()
  const key = track?.keys.find((k) => k.t === t)
  if (!track || !key) return null

  const label = track.label ?? fallbackLabel(track.target.field)
  const isColor = typeof key.value === 'string'
  const retime = (to: number) => {
    const next = Math.min(duration, clampTime(to))
    if (next === key.t) return
    // Point the pane at the new time first, so it isn't closed as "gone" when the key moves.
    dispatch({ type: 'replace', route: { type: 'keyframe', trackId, t: next } })
    moveKey(trackId, key.t, next)
    usePlayback.getState().selectKey({ trackId, t: next })
  }

  return (
    <>
      <PaneHeader
        title={
          <span className="truncate">
            {label} <span className="font-mono text-xs text-muted-foreground">{formatTime(key.t)}</span>
          </span>
        }
        actions={
          <Button
            variant="ghost"
            size="icon"
            className="size-10"
            aria-label="Delete keyframe"
            data-testid="m-key-delete"
            onClick={() => {
              dispatch({ type: 'back' })
              deleteKey(trackId, key.t)
            }}
          >
            <Trash2Icon />
          </Button>
        }
      />
      <PaneBody>
        <div className="grid gap-4 pt-1">
          <section className="grid gap-2" aria-label="Easing">
            <h3 className="text-xs text-muted-foreground">Easing: how the value travels from this keyframe to the next</h3>
            <div className="grid grid-cols-2 gap-2" data-testid="ease-options">
              {EASING_CHOICES.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={key.ease === o.value}
                  data-ease={o.value}
                  className={cn(
                    'flex h-11 items-center gap-2 rounded-xl border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    key.ease === o.value ? 'border-primary bg-primary/15 text-foreground' : 'border-border bg-card/60 text-muted-foreground active:bg-muted/50',
                  )}
                  onClick={() => setKeyEase(trackId, key.t, o.value)}
                >
                  <EasingGlyph name={o.value} className={key.ease === o.value ? 'text-primary' : undefined} />
                  {o.label}
                </button>
              ))}
            </div>
          </section>

          <section className="flex items-center justify-between gap-2 text-xs" aria-label="Time">
            <span className="text-muted-foreground">Time</span>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" className="size-10" aria-label="One frame earlier" onClick={() => retime(snapToFrame(key.t - 1 / fps, fps))}>
                <MinusIcon />
              </Button>
              <NumberBox label="Keyframe time" value={key.t} decimals={3} onCommit={retime} className="h-10 w-20 px-2 text-right font-mono text-sm tabular-nums" />
              <span className="font-mono text-muted-foreground">s</span>
              <Button variant="outline" size="icon" className="size-10" aria-label="One frame later" onClick={() => retime(snapToFrame(key.t + 1 / fps, fps))}>
                <PlusIcon />
              </Button>
            </div>
          </section>

          <section className="flex items-center justify-between gap-2 text-xs" aria-label="Value">
            <span className="text-muted-foreground">Value</span>
            {isColor ? (
              <div className="min-w-0 flex-1">
                <ColorField label="Keyframe value" compact value={key.value as string} onChange={(hex) => setKeyValue(trackId, key.t, hex)} />
              </div>
            ) : (
              <NumberBox label="Keyframe value" value={key.value as number} decimals={4} onCommit={(n) => setKeyValue(trackId, key.t, n)} className="h-10 w-28 px-2 text-right font-mono text-sm tabular-nums" />
            )}
          </section>
        </div>
      </PaneBody>
    </>
  )
}
