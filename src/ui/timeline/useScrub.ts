import { useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { useStore } from '@/state/store'
import { pause, seek } from '@/state/transport'
import { xToTime } from './timelineLayout'

/** Click or drag on a lane or the ruler to move the playhead. It snaps as the user's preference says; Shift bypasses that. */
export function useScrub(pps: number) {
  const dragging = useRef(false)
  const timeAt = (e: ReactPointerEvent<HTMLElement>) => xToTime(e.clientX - e.currentTarget.getBoundingClientRect().left, pps)
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return
      e.currentTarget.setPointerCapture(e.pointerId)
      dragging.current = true
      useStore.getState().setInteracting(true)
      pause()
      seek(timeAt(e), e.shiftKey ? 'free' : 'grid')
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      if (dragging.current) seek(timeAt(e), e.shiftKey ? 'free' : 'grid')
    },
    onPointerUp: () => {
      dragging.current = false
    },
    onPointerCancel: () => {
      dragging.current = false
    },
  }
}

