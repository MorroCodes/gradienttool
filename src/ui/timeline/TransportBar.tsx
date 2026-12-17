import { ChevronDownIcon, ChevronUpIcon, PauseIcon, PlayIcon, RepeatIcon, SkipBackIcon, StepBackIcon, StepForwardIcon, ZoomInIcon, ZoomOutIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePlayback } from '@/state/playback'
import { useStore } from '@/state/store'
import { seek, stepFrames, togglePlay } from '@/state/transport'
import { SnapToggle } from './SnapToggle'
import { clampZoom, formatTime } from './timelineLayout'

function TimeReadout() {
  const playhead = usePlayback((s) => s.playhead)
  const duration = useStore((s) => s.settings.timeline.duration)
  return (
    <span className="flex items-baseline gap-1 font-mono text-xs whitespace-nowrap tabular-nums" data-testid="time-readout" aria-label="Playhead time">
      {formatTime(playhead)}
      <span className="text-muted-foreground">/ {formatTime(duration)}</span>
    </span>
  )
}

/** Play, step, loop, the time, and the timeline's zoom and collapse buttons. */
export function TransportBar() {
  const playing = usePlayback((s) => s.playing)
  const loop = usePlayback((s) => s.loop)
  const setLoop = usePlayback((s) => s.setLoop)
  const collapsed = usePlayback((s) => s.timelineCollapsed)
  const setCollapsed = usePlayback((s) => s.setTimelineCollapsed)
  const zoom = usePlayback((s) => s.timelineZoom)
  const setZoom = usePlayback((s) => s.setTimelineZoom)
  const hasTracks = useStore((s) => s.settings.timeline.tracks.length > 0)

  return (
    <div className="flex h-11 shrink-0 items-center gap-1 px-2" data-testid="transport">
      <Button variant="ghost" size="icon-sm" aria-label="Go to start" title="Go to start (Home)" onClick={() => seek(0, 'free')}>
        <SkipBackIcon />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Previous frame" title="Previous frame (Left)" onClick={() => stepFrames(-1)}>
        <StepBackIcon />
      </Button>
      <Button
        variant="secondary"
        size="icon-sm"
        aria-label={playing ? 'Pause' : 'Play'}
        title={hasTracks ? (playing ? 'Pause (Space)' : 'Play (Space)') : 'Nothing to play yet: click a clock next to a slider to animate it'}
        disabled={!hasTracks && !playing}
        data-testid="play-toggle"
        onClick={togglePlay}
      >
        {playing ? <PauseIcon /> : <PlayIcon />}
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Next frame" title="Next frame (Right)" onClick={() => stepFrames(1)}>
        <StepForwardIcon />
      </Button>
      <Button variant={loop ? 'secondary' : 'ghost'} size="icon-sm" aria-label="Loop" aria-pressed={loop} title="Loop playback" data-testid="loop-toggle" onClick={() => setLoop(!loop)}>
        <RepeatIcon />
      </Button>
      <SnapToggle />
      <div className="mx-2 shrink-0">
        <TimeReadout />
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1">
        {!collapsed && (
          // A narrow centre column (two sidebars open on a small window) has no room for the zoom controls.
          <div className="hidden items-center gap-1 @md:flex">
            <Button variant="ghost" size="icon-sm" aria-label="Zoom timeline out" title="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(clampZoom(zoom / 1.5))}>
              <ZoomOutIcon />
            </Button>
            <button type="button" className="w-10 rounded text-center font-mono text-[11px] text-muted-foreground tabular-nums hover:bg-muted" aria-label="Fit the whole timeline" title="Fit the whole timeline" onClick={() => setZoom(1)}>
              {Math.round(zoom * 100)}%
            </button>
            <Button variant="ghost" size="icon-sm" aria-label="Zoom timeline in" title="Zoom in" disabled={zoom >= 16} onClick={() => setZoom(clampZoom(zoom * 1.5))}>
              <ZoomInIcon />
            </Button>
          </div>
        )}
        <Button variant="ghost" size="icon-sm" aria-label={collapsed ? 'Expand timeline' : 'Collapse timeline'} aria-expanded={!collapsed} title={collapsed ? 'Expand the timeline' : 'Collapse the timeline'} data-testid="timeline-collapse" onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <ChevronUpIcon /> : <ChevronDownIcon />}
        </Button>
      </div>
    </div>
  )
}
