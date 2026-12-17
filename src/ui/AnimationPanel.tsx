import { useStore } from '@/state/store'
import { MAX_DURATION, MIN_DURATION, SNAP_RATES } from '@/state/types'
import { CheckboxField, FieldGroup, SelectField, SliderField } from './bound'

const FPS_CHOICES = [24, 25, 30, 50, 60]

/** Length and frame rate of the animation. Reached from the right-hand panel, under Canvas. */
export function AnimationPanel() {
  const duration = useStore((s) => s.settings.timeline.duration)
  const fps = useStore((s) => s.settings.timeline.fps)
  const setDuration = useStore((s) => s.setDuration)
  const setFps = useStore((s) => s.setFps)
  const snap = useStore((s) => s.prefs.snap)
  const setSnap = useStore((s) => s.setSnap)
  // A document may carry a rate that isn't in the list; keep it selectable.
  const choices = [...new Set([...FPS_CHOICES, fps])].sort((a, b) => a - b)

  return (
    <FieldGroup>
      <SliderField label="Duration" value={duration} min={MIN_DURATION} max={MAX_DURATION} step={0.5} unit="s" onChange={setDuration} />
      <SelectField label="Frame rate" value={String(fps)} options={choices.map((f) => ({ value: String(f), label: `${f} fps` }))} onChange={(v) => setFps(Number(v))} />
      <p className="-mt-1.5 text-[11px] text-muted-foreground">Keyframes past a shorter end are kept, just not reached. Arrow keys and the step buttons move by one frame.</p>
      <CheckboxField label="Snap the playhead and keyframes" checked={snap.enabled} onChange={(enabled) => setSnap({ enabled })} />
      <SelectField label="Snap to" value={String(snap.perSecond)} options={SNAP_RATES.map((n) => ({ value: String(n), label: `${n} per second` }))} onChange={(v) => setSnap({ perSecond: Number(v) })} />
      <p className="-mt-1.5 text-[11px] text-muted-foreground">Scrubbing, moving keyframes and adding them by double-click land on the grid. Hold Shift to bypass it, or turn it off to place keyframes exactly.</p>
    </FieldGroup>
  )
}
