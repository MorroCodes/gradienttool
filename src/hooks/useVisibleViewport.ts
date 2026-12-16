import { useEffect, useState } from 'react'

const KEYBOARD_MIN_SHRINK = 120

const isEditable = (el: Element | null) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable)

export interface VisibleViewport {
  /** The height the user can actually see (the visual viewport, which the on-screen keyboard shrinks on iOS too). */
  height: number
  /** A text field has focus and the visible area shrank a lot: the on-screen keyboard is up. */
  keyboardOpen: boolean
}

/** Tracks the visual viewport so the app can size itself to what is on screen when the keyboard is open. */
export function useVisibleViewport(): VisibleViewport {
  const [state, setState] = useState<VisibleViewport>(() => ({ height: window.visualViewport?.height ?? window.innerHeight, keyboardOpen: false }))

  useEffect(() => {
    const vv = window.visualViewport
    let baseline = vv?.height ?? window.innerHeight
    let lastWidth = window.innerWidth
    const update = () => {
      const height = vv?.height ?? window.innerHeight
      // A rotation changes what "full height" means; pinch-zooming the page also changes the visual viewport.
      if (window.innerWidth !== lastWidth) {
        lastWidth = window.innerWidth
        baseline = height
      }
      if (vv && vv.scale > 1.01) return
      baseline = Math.max(baseline, height)
      const keyboardOpen = isEditable(document.activeElement) && height < baseline - KEYBOARD_MIN_SHRINK
      setState((s) => (s.height === height && s.keyboardOpen === keyboardOpen ? s : { height, keyboardOpen }))
    }
    update()
    const target: EventTarget = vv ?? window
    target.addEventListener('resize', update)
    window.addEventListener('resize', update)
    document.addEventListener('focusin', update)
    document.addEventListener('focusout', update)
    return () => {
      target.removeEventListener('resize', update)
      window.removeEventListener('resize', update)
      document.removeEventListener('focusin', update)
      document.removeEventListener('focusout', update)
    }
  }, [])

  return state
}
