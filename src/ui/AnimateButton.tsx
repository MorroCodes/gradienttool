import { ClockIcon } from 'lucide-react'
import { findTrack, keyNear } from '@/state/animation'
import { usePlayback } from '@/state/playback'
import { useStore } from '@/state/store'
import type { TrackRange, TrackTarget } from '@/state/types'
import { cn } from '@/lib/utils'

/**
 * The clock next to a control. Clicking it puts the property on the timeline (one keyframe at the
 * playhead, holding the current value); clicking it again takes it off and keeps the value the
 * animation has at the playhead. A dot means there is a keyframe right at the playhead.
 */
export function AnimateButton({ target, label, range }: { target: TrackTarget; label: string; range?: TrackRange }) {
  const track = useStore((s) => findTrack(s.settings.timeline, target))
  const fps = useStore((s) => s.settings.timeline.fps)
  const keyHere = usePlayback((s) => (track ? keyNear(track.keys, s.playhead, 0.5 / fps) !== undefined : false))
  const armed = track !== undefined

  return (
    <button
      type="button"
      aria-label={`Animate ${label}`}
      aria-pressed={armed}
      title={armed ? `Stop animating ${label}: keeps the value at the playhead` : `Animate ${label}: adds it to the timeline`}
      data-testid="animate"
      data-armed={armed}
      className={cn(
        'relative grid size-5 shrink-0 place-items-center rounded text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
        // A full touch target on phones; the negative margins keep the row as tall as it was.
        'pointer-coarse:-my-2.5 pointer-coarse:size-10',
        armed && 'text-amber-300 hover:text-amber-300',
      )}
      onClick={() => {
        const store = useStore.getState()
        if (track) store.disarmProperty(track.id)
        else store.armProperty(target, { range, label })
      }}
    >
      <span className="relative grid place-items-center">
        <ClockIcon className="size-3.5" />
        {keyHere && <span className="absolute -right-1 -bottom-1 size-1.5 rounded-full bg-amber-300 ring-1 ring-background" data-testid="animate-key-here" />}
      </span>
    </button>
  )
}
