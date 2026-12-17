import { PauseIcon, PlayIcon, RepeatIcon } from 'lucide-react'
import { useMemo, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { roundTime } from '@/state/animation'
import { usePlayback } from '@/state/playback'
import { useStore } from '@/state/store'
import { pause, seek, stepFrames, stepSeconds, togglePlay } from '@/state/transport'
import { formatTime } from '../timeline/timelineLayout'
import { STRIP_HEIGHT } from './sheetLayout'

const PAD = 12

function StripTime() {
  const t = usePlayback((s) => s.playhead)
  return (
    <span className="w-[3.4rem] shrink-0 text-center font-mono text-[11px] tabular-nums" data-testid="m-time" aria-label="Playhead time">
      {formatTime(t).slice(0, -1)}
    </span>
  )
}

/** A bar to drag along: the playhead is the thumb, and every keyframe of every property leaves a tick. */
function Scrubber() {
  const playhead = usePlayback((s) => s.playhead)
  const tracks = useStore((s) => s.settings.timeline.tracks)
  const duration = useStore((s) => s.settings.timeline.duration)
  const ticks = useMemo(() => [...new Set(tracks.flatMap((t) => t.keys.map((k) => roundTime(k.t))))].filter((t) => t <= duration), [tracks, duration])
  const bar = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)

  const timeAt = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect()
    return ((clientX - r.left - PAD) / Math.max(1, r.width - 2 * PAD)) * duration
  }
  const pct = (t: number) => `calc(${PAD}px + (100% - ${2 * PAD}px) * ${duration > 0 ? t / duration : 0})`

  return (
    <div
      ref={bar}
      role="slider"
      tabIndex={0}
      aria-label="Playhead"
      aria-valuemin={0}
      aria-valuemax={duration}
      aria-valuenow={playhead}
      aria-valuetext={formatTime(playhead)}
      data-testid="m-scrubber"
      className="relative h-full min-w-0 flex-1 touch-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        dragging.current = true
        useStore.getState().setInteracting(true)
        pause()
        seek(timeAt(e.clientX))
      }}
      onPointerMove={(e) => {
        if (dragging.current) seek(timeAt(e.clientX))
      }}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
      onKeyDown={(e) => {
        const keys: Record<string, () => void> = {
          ArrowLeft: () => (e.shiftKey ? stepSeconds(-1) : stepFrames(-1)),
          ArrowRight: () => (e.shiftKey ? stepSeconds(1) : stepFrames(1)),
          Home: () => (pause(), seek(0, 'free')),
          End: () => (pause(), seek(duration, 'free')),
        }
        if (!keys[e.key]) return
        e.preventDefault()
        keys[e.key]()
      }}
    >
      <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-muted" style={{ marginInline: PAD }} />
      <div className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-primary/50" style={{ left: PAD, width: `calc((100% - ${2 * PAD}px) * ${duration > 0 ? Math.min(1, playhead / duration) : 0})` }} />
      {ticks.map((t) => (
        <span key={t} className="pointer-events-none absolute top-1/2 h-3.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-300/80" style={{ left: pct(t) }} data-testid="m-tick" />
      ))}
      <span className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-primary shadow" style={{ left: pct(playhead) }} />
    </div>
  )
}

/**
 * Play and scrub, always at hand while something is animated. It sits between the canvas and the
 * sheet and counts as shared space (see sheetHeights), so the canvas keeps its 40%.
 */
export function ScrubStrip() {
  const playing = usePlayback((s) => s.playing)
  const loop = usePlayback((s) => s.loop)
  const setLoop = usePlayback((s) => s.setLoop)

  return (
    <div className="flex shrink-0 items-center gap-1 border-t bg-sidebar px-1.5 text-sidebar-foreground" style={{ height: STRIP_HEIGHT }} data-testid="scrub-strip">
      <Button variant="secondary" size="icon" className="size-10 shrink-0" aria-label={playing ? 'Pause' : 'Play'} data-testid="m-play" onClick={togglePlay}>
        {playing ? <PauseIcon /> : <PlayIcon />}
      </Button>
      <StripTime />
      <Scrubber />
      <Button variant={loop ? 'secondary' : 'ghost'} size="icon" className="size-10 shrink-0" aria-label="Loop" aria-pressed={loop} onClick={() => setLoop(!loop)}>
        <RepeatIcon />
      </Button>
    </div>
  )
}
