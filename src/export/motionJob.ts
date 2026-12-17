import { create } from 'zustand'
import type { MotionFormat } from '@/state/types'

export type MotionPhase = 'preparing' | 'rendering' | 'finishing'

interface MotionJobState {
  running: boolean
  phase: MotionPhase
  /** Frames done, and in all. */
  frame: number
  frames: number
  format: MotionFormat | null
  /** Set while a cancel is waiting for the frame in progress to finish. */
  cancelling: boolean
  controller: AbortController | null
}

/**
 * The animated export in progress, if any. It lives outside the export panel because a phone
 * unmounts that panel when you switch tabs, and the export has to carry on (and be cancellable
 * when you come back).
 */
export const useMotionJob = create<MotionJobState>(() => ({ running: false, phase: 'preparing', frame: 0, frames: 0, format: null, cancelling: false, controller: null }))

export const startMotionJob = (format: MotionFormat, frames: number): AbortController => {
  const controller = new AbortController()
  useMotionJob.setState({ running: true, phase: 'preparing', frame: 0, frames, format, cancelling: false, controller })
  return controller
}

export const updateMotionJob = (patch: Partial<Pick<MotionJobState, 'phase' | 'frame'>>) => useMotionJob.setState(patch)

export const endMotionJob = () => useMotionJob.setState({ running: false, controller: null, cancelling: false, format: null })

/** Stops the export after the frame in progress. */
export function cancelMotionJob() {
  const { controller, running } = useMotionJob.getState()
  if (!running || !controller) return
  useMotionJob.setState({ cancelling: true })
  controller.abort()
}
