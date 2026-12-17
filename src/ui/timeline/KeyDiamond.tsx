import { useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { clampTime, roundTime, snapToFrame, snapToGrid } from '@/state/animation'
import { usePlayback } from '@/state/playback'
import { useStore } from '@/state/store'
import { pause, seek } from '@/state/transport'
import type { Track } from '@/state/types'
import { formatTime, timeToX } from './timelineLayout'

/**
 * One keyframe on a lane: press to select it and move the playhead there, drag to retime it
 * (snapped as the preference says, Shift for free), Delete to remove it, arrows to nudge it. `hit` is the size of the touch target and `onTap` runs after a plain press.
 */
export function KeyDiamond({ track, index, pps, duration, fps, hit = 18, onTap }: { track: Track; index: number; pps: number; duration: number; fps: number; hit?: number; onTap?: (t: number) => void }) {
  const key = track.keys[index]
  const selected = usePlayback((s) => s.selectedKey?.trackId === track.id && s.selectedKey.t === key.t)
  // The preview is state (to draw it) and a ref (so a fast release never reads a render that hasn't happened yet).
  const [preview, setPreviewState] = useState<number | null>(null)
  const previewRef = useRef<number | null>(null)
  const setPreview = (value: number | null) => {
    previewRef.current = value
    setPreviewState(value)
  }
  const drag = useRef<{ x: number; moved: boolean } | null>(null)
  const t = preview ?? key.t
  const snap = useStore((s) => s.prefs.snap)
  const { moveKey, deleteKey } = useStore.getState()
  const prev = track.keys[index - 1]
  const next = track.keys[index + 1]

  const retime = (to: number) => {
    // A key left past the end by a shorter timeline can still be moved, just not further out.
    const target = Math.min(Math.max(duration, key.t), clampTime(to))
    if (target === key.t) return
    const crosses = (prev && target <= prev.t) || (next && target >= next.t)
    moveKey(track.id, key.t, target)
    usePlayback.getState().selectKey({ trackId: track.id, t: target })
    // The moved key now sits at another index, so this button would show a neighbour: drop focus
    // rather than let a following Delete hit the wrong key.
    if (crosses) (document.activeElement as HTMLElement | null)?.blur()
  }

  /** Keyboard nudge: stays between the neighbours, so it never jumps past or replaces another key. */
  const nudge = (seconds: number) => {
    const frame = 1 / fps
    const lo = prev ? roundTime(prev.t + frame) : 0
    const hi = next ? roundTime(next.t - frame) : Math.max(duration, key.t)
    if (lo > hi) return
    retime(Math.min(hi, Math.max(lo, snapToFrame(key.t + seconds, fps))))
  }

  return (
    <button
      type="button"
      data-testid="keyframe"
      data-t={key.t}
      data-ease={key.ease}
      aria-label={`Keyframe at ${formatTime(key.t)}, ${key.ease}`}
      aria-pressed={selected}
      className="group absolute top-1/2 z-10 grid -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none place-items-center outline-none active:cursor-grabbing"
      style={{ left: timeToX(t, pps), width: hit, height: hit }}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.stopPropagation()
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { x: e.clientX, moved: false }
        pause()
        usePlayback.getState().selectKey({ trackId: track.id, t: key.t })
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        const dx = e.clientX - d.x
        if (!d.moved && Math.abs(dx) < 3) return
        d.moved = true
        const raw = key.t + dx / pps
        setPreview(Math.min(duration, Math.max(0, e.shiftKey ? roundTime(raw) : snapToGrid(raw, snap))))
      }}
      onPointerUp={() => {
        const d = drag.current
        drag.current = null
        // A release whose press was ignored (a right click) is not a tap.
        if (!d) return
        const moved = previewRef.current
        if (d.moved && moved !== null) retime(moved)
        else {
          seek(key.t, 'free')
          onTap?.(key.t)
        }
        setPreview(null)
      }}
      // A double-click on a key must not reach the lane, which would add another key beside it.
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerCancel={() => {
        drag.current = null
        setPreview(null)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault()
          deleteKey(track.id, key.t)
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          nudge((e.shiftKey ? 1 : 1 / fps) * (e.key === 'ArrowLeft' ? -1 : 1))
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          usePlayback.getState().selectKey({ trackId: track.id, t: key.t })
          seek(key.t, 'free')
        }
      }}
    >
      <span
        className={cn(
          'block size-2.5 rotate-45 rounded-[2px] border transition-transform group-hover:scale-125 group-focus-visible:ring-2 group-focus-visible:ring-ring',
          selected ? 'border-white bg-primary' : 'border-black/50 bg-amber-300',
          key.t > duration && 'opacity-40',
        )}
      />
    </button>
  )
}
