import { useEffect } from 'react'
import { useStore } from '@/state/store'
import { pause, seek, stepFrames, stepSeconds, togglePlay } from '@/state/transport'
import { transportCommand, type TransportCommand } from '@/ui/timeline/transportKeys'

const isTextTarget = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable)

function runTransport(command: TransportCommand) {
  switch (command) {
    case 'toggle':
      return togglePlay()
    case 'back':
      return stepFrames(-1)
    case 'forward':
      return stepFrames(1)
    case 'back-second':
      return stepSeconds(-1)
    case 'forward-second':
      return stepSeconds(1)
    case 'start':
      pause()
      return seek(0, 'free')
    case 'end':
      pause()
      return seek(useStore.getState().settings.timeline.duration, 'free')
  }
}

/** Undo/redo and timeline shortcuts, plus clearing the "interacting" flag when any pointer is released. */
export function useAppShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const command = transportCommand(e)
      if (command) {
        e.preventDefault()
        // Holding Space would flip play/pause on every repeat.
        if (!(e.repeat && command === 'toggle')) runTransport(command)
        return
      }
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
