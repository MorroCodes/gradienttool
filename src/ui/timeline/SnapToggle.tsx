import { MagnetIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useStore } from '@/state/store'

/** Turns snapping on and off: scrubbing, moving keyframes and adding them by double-click land on the grid, or exactly where you put them. */
export function SnapToggle({ className, size = 'icon-sm' }: { className?: string; size?: 'icon-sm' | 'icon' }) {
  const snap = useStore((s) => s.prefs.snap)
  const setSnap = useStore((s) => s.setSnap)
  const title = snap.enabled
    ? `Snapping to ${snap.perSecond} per second. Hold Shift to bypass it, or click to turn it off and place keyframes exactly.`
    : 'Snapping is off: keyframes and the playhead land exactly where you put them. Click to snap again.'
  return (
    <Button variant={snap.enabled ? 'secondary' : 'ghost'} size={size} className={cn(className)} aria-label="Snap" aria-pressed={snap.enabled} title={title} data-testid="snap-toggle" onClick={() => setSnap({ enabled: !snap.enabled })}>
      <MagnetIcon />
    </Button>
  )
}
