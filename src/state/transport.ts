import { roundTime, snapToFrame, snapToGrid } from './animation'
import { usePlayback } from './playback'
import { useStore } from './store'

const timeline = () => useStore.getState().settings.timeline

/** `grid`: the user's snapping preference. `frame`: the nearest frame. `free`: exactly where asked, to the millisecond. */
export type SeekSnap = 'grid' | 'frame' | 'free'

/** Moves the playhead, kept inside the timeline. */
export function seek(t: number, snap: SeekSnap = 'grid') {
  const { duration, fps } = timeline()
  const clamped = Math.min(duration, Math.max(0, Number.isFinite(t) ? t : 0))
  const snapped = snap === 'free' ? roundTime(clamped) : snap === 'frame' ? snapToFrame(clamped, fps) : snapToGrid(clamped, useStore.getState().prefs.snap)
  usePlayback.getState().setPlayhead(Math.min(duration, snapped))
}

export const pause = () => usePlayback.getState().setPlaying(false)

export function play() {
  const { duration, tracks } = timeline()
  if (tracks.length === 0) return
  const p = usePlayback.getState()
  // Pressing play at the end starts over.
  if (p.playhead >= duration) p.setPlayhead(0)
  p.setPlaying(true)
}

export function togglePlay() {
  if (usePlayback.getState().playing) pause()
  else play()
}

/** Steps by whole frames; the playhead lands on a frame whatever the snapping preference is. */
export function stepFrames(n: number) {
  pause()
  const { fps } = timeline()
  seek(usePlayback.getState().playhead + n / fps, 'frame')
}

export const stepSeconds = (n: number) => {
  pause()
  seek(usePlayback.getState().playhead + n, 'frame')
}

/**
 * Keeps playback consistent with the document: stops when nothing is animated any more (the last
 * clock turned off, undo, a preset, a reset) and keeps the playhead inside a shortened timeline.
 * Returns the unsubscribe function.
 */
export function connectTransport(): () => void {
  return useStore.subscribe((s, prev) => {
    const { duration, tracks } = s.settings.timeline
    const playback = usePlayback.getState()
    if (tracks.length === 0 && playback.playing) playback.setPlaying(false)
    if (duration !== prev.settings.timeline.duration && playback.playhead > duration) playback.setPlayhead(duration)
  })
}
