import { useEffect } from 'react'
import { useStore } from '@/state/store'

const isTextTarget = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable)

/** Undo/redo shortcuts, plus clearing the "interacting" flag when any pointer is released. */
export function useAppShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || isTextTarget(e.target)) return
      const key = e.key.toLowerCase()
      const s = useStore.getState()
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault()
        s.undo()
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault()
        s.redo()
      }
    }
    const release = () => useStore.getState().setInteracting(false)
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
  }, [])
}
