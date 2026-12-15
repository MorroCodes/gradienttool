import type { Settings } from '@/state/types'

export interface FrameInfo {
  width: number
  height: number
  aspect: number
  time: number
}

export type Updater = (settings: Settings, frame: FrameInfo) => void
