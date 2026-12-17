import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { useStore } from '@/state/store'

/** How far past the artboard a handle can be dragged, as a fraction of its size. */
const MIN = -0.25
const MAX = 1.25
const clampPos = (v: number) => Math.min(MAX, Math.max(MIN, v))
/** Pointer travel (px) under which a press still counts as a tap. */
const TAP_SLOP = 4

interface Options {
  /** On-screen size of the artboard in CSS pixels. */
  width: number
  height: number
  onStart?: () => void
  /** Called with the new position as a fraction of the artboard. */
  onDrag: (x: number, y: number) => void
  /** An arrow key: move by this fraction of the artboard along one axis (the other is 0, so it isn't keyframed too). */
  onNudge: (dx: number, dy: number) => void
  /** Pressed and released without moving. */
  onTap?: () => void
}

/**
 * Pointer and keyboard handling for a marker that sits on the artboard (a colour or a text anchor).
 * The marker's parent is a zero-size box positioned at the marker's point; the box's parent is the artboard.
 */
export function useHandleDrag({ width, height, onStart, onDrag, onNudge, onTap }: Options) {
  const setInteracting = useStore((s) => s.setInteracting)
  const drag = useRef<{ dx: number; dy: number; x0: number; y0: number; moved: boolean } | null>(null)

  const end = () => {
    drag.current = null
    setInteracting(false)
  }

  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      onStart?.()
      setInteracting(true)
      const rect = e.currentTarget.parentElement!.getBoundingClientRect()
      drag.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top, x0: e.clientX, y0: e.clientY, moved: false }
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const d = drag.current
      if (!d) return
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < TAP_SLOP) return
      d.moved = true
      const area = e.currentTarget.parentElement!.parentElement!.getBoundingClientRect()
      onDrag(clampPos((e.clientX - d.dx - area.left) / width), clampPos((e.clientY - d.dy - area.top) / height))
    },
    onPointerUp: () => {
      const tapped = drag.current && !drag.current.moved
      end()
      if (tapped) onTap?.()
    },
    onPointerCancel: end,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const step = e.shiftKey ? 0.05 : 0.01
      const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
      const m = moves[e.key]
      if (!m) return
      e.preventDefault()
      onNudge(m[0], m[1])
    },
  }
}
