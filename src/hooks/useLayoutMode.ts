import { useSyncExternalStore } from 'react'

/**
 * desktop: two sidebars. bottom: phones and narrow windows, a sheet under the canvas.
 * side: landscape phones, where a bottom sheet would leave no canvas, so the sheet docks to the right.
 */
export type LayoutMode = 'desktop' | 'bottom' | 'side'

/** Below this width the two desktop sidebars would leave the canvas less than ~400px. */
export const DESKTOP_MIN_WIDTH = 1024
const PHONE_MAX_SHORT_SIDE = 520

export interface LayoutInput {
  /** Layout viewport width. */
  width: number
  /** The physical screen, which does not change when the on-screen keyboard opens (the viewport height does). */
  screenWidth: number
  screenHeight: number
  coarsePointer: boolean
}

export function layoutMode({ width, screenWidth, screenHeight, coarsePointer }: LayoutInput): LayoutMode {
  if (coarsePointer && screenHeight <= PHONE_MAX_SHORT_SIDE && screenWidth > screenHeight) return 'side'
  return width < DESKTOP_MIN_WIDTH ? 'bottom' : 'desktop'
}

const read = (): LayoutMode =>
  layoutMode({
    width: window.innerWidth,
    screenWidth: window.screen?.width || window.innerWidth,
    screenHeight: window.screen?.height || window.innerHeight,
    coarsePointer: window.matchMedia('(pointer: coarse)').matches,
  })

function subscribe(onChange: () => void) {
  const coarse = window.matchMedia('(pointer: coarse)')
  window.addEventListener('resize', onChange)
  window.addEventListener('orientationchange', onChange)
  coarse.addEventListener('change', onChange)
  return () => {
    window.removeEventListener('resize', onChange)
    window.removeEventListener('orientationchange', onChange)
    coarse.removeEventListener('change', onChange)
  }
}

export const useLayoutMode = (): LayoutMode => useSyncExternalStore(subscribe, read, () => 'desktop')
