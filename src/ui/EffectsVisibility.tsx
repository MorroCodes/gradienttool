import { EyeIcon, EyeOffIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useStore } from '@/state/store'

/** Master switch for the whole effect stack: an eye, like the one on each colour. */
export function EffectsVisibilityToggle({ className }: { className?: string }) {
  const hidden = useStore((s) => s.settings.effectsHidden)
  const empty = useStore((s) => s.settings.effects.length === 0)
  const setHidden = useStore((s) => s.setEffectsHidden)
  const label = hidden ? 'Show all effects' : 'Hide all effects'

  return (
    <Button
      variant={hidden ? 'secondary' : 'ghost'}
      size="icon-sm"
      className={cn('shrink-0', className)}
      aria-label={label}
      aria-pressed={hidden}
      title={`${label}. Keeps each effect's own on/off setting; hidden effects are left out of exports too.`}
      data-testid="toggle-effects"
      disabled={empty}
      onClick={() => setHidden(!hidden)}
    >
      {hidden ? <EyeOffIcon /> : <EyeIcon />}
    </Button>
  )
}

/** Explains why nothing changes on the canvas while the stack is hidden. Renders nothing otherwise. */
export function EffectsHiddenNotice({ className }: { className?: string }) {
  const hidden = useStore((s) => s.settings.effectsHidden)
  const setHidden = useStore((s) => s.setEffectsHidden)
  if (!hidden) return null
  return (
    <p className={cn('flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-300', className)} role="status" data-testid="effects-hidden-notice">
      <span>Effects are hidden, so the canvas and exports show the plain gradient.</span>
      <button type="button" className="shrink-0 rounded px-1.5 py-1 font-medium underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => setHidden(false)}>
        Show
      </button>
    </p>
  )
}
