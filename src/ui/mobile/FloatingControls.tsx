import { EllipsisIcon, EyeIcon, EyeOffIcon, RedoIcon, UndoIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useStore } from '@/state/store'
import { useMobileNav } from './mobileNav'

const pill = 'pointer-events-auto flex items-center rounded-full border border-white/10 bg-neutral-900/70 p-0.5 shadow-lg backdrop-blur-md'
const btn = 'size-10 rounded-full'

/** Floating icons over the canvas: undo, redo, show/hide the interface, and the menu. */
export function FloatingControls() {
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)
  const undo = useStore((s) => s.undo)
  const redo = useStore((s) => s.redo)
  const uiHidden = useMobileNav((s) => s.uiHidden)
  const dispatch = useMobileNav((s) => s.dispatch)

  if (uiHidden) {
    return (
      <div className="pointer-events-none absolute top-2 left-2 z-30" data-testid="floating-controls">
        <div className={pill}>
          <Button variant="ghost" size="icon" className={btn} aria-label="Show interface" onClick={() => dispatch({ type: 'toggleUi' })}>
            <EyeOffIcon />
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="pointer-events-none absolute inset-x-2 top-2 z-30 flex items-start justify-between" data-testid="floating-controls">
      <div className={pill}>
        <Button variant="ghost" size="icon" className={btn} aria-label="Undo" disabled={!canUndo} onClick={undo}>
          <UndoIcon />
        </Button>
        <Button variant="ghost" size="icon" className={btn} aria-label="Redo" disabled={!canRedo} onClick={redo}>
          <RedoIcon />
        </Button>
        <Button variant="ghost" size="icon" className={btn} aria-label="Hide interface" onClick={() => dispatch({ type: 'toggleUi' })}>
          <EyeIcon />
        </Button>
      </div>
      <div className={pill}>
        <Button variant="ghost" size="icon" className={btn} aria-label="More" onClick={() => dispatch({ type: 'setMenu', open: true })}>
          <EllipsisIcon />
        </Button>
      </div>
    </div>
  )
}
