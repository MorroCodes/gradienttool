import { useEffect } from 'react'
import { usePlayback } from '@/state/playback'
import { useStore } from '@/state/store'

const SAMPLE_FRAMES = 10
const SLOW_FRAME_MS = 34
const REDUCED_SCALE = 0.6

/**
 * Safety net on top of the benchmark: while the user drags something, watch the real frame
 * cadence and temporarily lower the render scale if the preview can't keep up.
 * The full scale returns as soon as the interaction ends.
 */
export function useAdaptiveInteraction() {
  const dragging = useStore((s) => s.interacting)
  const playing = usePlayback((s) => s.playing)
  // Playing an animation is as demanding as a drag: drop the render scale if frames can't keep up.
  const interacting = dragging || playing

  useEffect(() => {
    const { setInteractionScale } = useStore.getState()
    if (!interacting) {
      setInteractionScale(1)
      return
    }
    let raf = 0
    let last = performance.now()
    const deltas: number[] = []
    const tick = (now: number) => {
      deltas.push(now - last)
      last = now
      if (deltas.length >= SAMPLE_FRAMES) {
        const sorted = [...deltas].sort((a, b) => a - b)
        const median = sorted[Math.floor(sorted.length / 2)]
        const current = useStore.getState().interactionScale
        // Hysteresis: only go back up when frames are comfortably fast again.
        if (median > SLOW_FRAME_MS && current === 1) setInteractionScale(REDUCED_SCALE)
        else if (median < SLOW_FRAME_MS * 0.6 && current < 1) setInteractionScale(1)
        deltas.length = 0
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [interacting])
}
