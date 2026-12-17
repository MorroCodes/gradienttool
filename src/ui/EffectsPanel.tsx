import { ChevronDownIcon, ChevronRightIcon, CopyIcon, GripVerticalIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useRef, useState, type ReactElement } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { dropIndex, EFFECT_LABELS, effectNames } from '@/state/effects'
import { useStore } from '@/state/store'
import { EFFECT_TYPES, type Effect } from '@/state/types'
import {
  ChromaticPanel,
  DitherPanel,
  FlutedPanel,
  GlitchPanel,
  GlowPanel,
  GrainPanel,
  HalftonePanel,
  LensPanel,
  VignettePanel,
  Warp2DPanel,
  Warp3DPanel,
} from './EffectPanels'
import { EffectsHiddenNotice, EffectsVisibilityToggle } from './EffectsVisibility'

const DRAG_TYPE = 'application/x-gradient-effect'

export function EffectBody({ effect }: { effect: Effect }): ReactElement {
  switch (effect.kind) {
    case 'warp2d':
      return <Warp2DPanel effect={effect} />
    case 'warp3d':
      return <Warp3DPanel effect={effect} />
    case 'lens':
      return <LensPanel effect={effect} />
    case 'fluted':
      return <FlutedPanel effect={effect} />
    case 'glitch':
      return <GlitchPanel effect={effect} />
    case 'chromatic':
      return <ChromaticPanel effect={effect} />
    case 'glow':
      return <GlowPanel effect={effect} />
    case 'vignette':
      return <VignettePanel effect={effect} />
    case 'halftone':
      return <HalftonePanel effect={effect} />
    case 'dither':
      return <DitherPanel effect={effect} />
    case 'grain':
      return <GrainPanel effect={effect} />
  }
}

type DropSide = 'before' | 'after'

function EffectCard({ effect, index, name, count }: { effect: Effect; index: number; name: string; count: number }) {
  const expanded = useStore((s) => !!s.expandedEffects[effect.id])
  const toggleExpanded = useStore((s) => s.toggleEffectExpanded)
  const patchEffect = useStore((s) => s.patchEffect)
  const duplicate = useStore((s) => s.duplicateEffect)
  const remove = useStore((s) => s.removeEffect)
  const move = useStore((s) => s.moveEffect)
  const [dropSide, setDropSide] = useState<DropSide | null>(null)
  const grip = useRef<HTMLButtonElement>(null)

  const keepFocus = () => requestAnimationFrame(() => grip.current?.focus())

  return (
    <div
      data-testid="effect-card"
      data-effect-kind={effect.kind}
      className={cn(
        'relative rounded-lg border bg-card/40 transition-colors',
        expanded ? 'border-ring/40 bg-card' : 'border-border',
        !effect.enabled && 'opacity-70',
        dropSide === 'before' && 'before:absolute before:-top-[5px] before:right-0 before:left-0 before:h-0.5 before:rounded before:bg-primary',
        dropSide === 'after' && 'after:absolute after:right-0 after:-bottom-[5px] after:left-0 after:h-0.5 after:rounded after:bg-primary',
      )}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return
        e.preventDefault()
        const rect = e.currentTarget.getBoundingClientRect()
        setDropSide(e.clientY < rect.top + rect.height / 2 ? 'before' : 'after')
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropSide(null)
      }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(DRAG_TYPE)
        const side = dropSide
        setDropSide(null)
        if (!id || !side) return
        e.preventDefault()
        const from = useStore.getState().settings.effects.findIndex((x) => x.id === id)
        if (from >= 0) move(id, dropIndex(from, index, side))
      }}
    >
      <div className="flex items-center gap-1.5 p-1.5">
        <button
          ref={grip}
          type="button"
          draggable
          data-testid="effect-grip"
          aria-label={`Reorder ${name}. Drag, or use the up and down arrow keys.`}
          className="cursor-grab rounded p-0.5 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
          onDragStart={(e) => {
            e.dataTransfer.setData(DRAG_TYPE, effect.id)
            e.dataTransfer.effectAllowed = 'move'
          }}
          onDragEnd={() => setDropSide(null)}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
            e.preventDefault()
            move(effect.id, index + (e.key === 'ArrowUp' ? -1 : 1))
            keepFocus()
          }}
        >
          <GripVerticalIcon className="size-4" />
        </button>
        <Checkbox
          aria-label={`Enable ${name}`}
          checked={effect.enabled}
          onCheckedChange={(v) => patchEffect(effect.id, { enabled: v === true } as never)}
        />
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1 rounded text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-expanded={expanded}
          onClick={() => toggleExpanded(effect.id)}
        >
          <span className="truncate">{name}</span>
          {expanded ? <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" /> : <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />}
        </button>
        <Button variant="ghost" size="icon-xs" aria-label={`Duplicate ${name}`} onClick={() => duplicate(effect.id)}>
          <CopyIcon />
        </Button>
        <Button variant="ghost" size="icon-xs" aria-label={`Delete ${name}`} onClick={() => remove(effect.id)}>
          <Trash2Icon />
        </Button>
      </div>
      {expanded && (
        <div className={cn('border-t px-3 pt-3 pb-3.5', !effect.enabled && 'pointer-events-none opacity-60')}>
          <EffectBody effect={effect} />
        </div>
      )}
      <span className="sr-only">{`Position ${index + 1} of ${count}`}</span>
    </div>
  )
}

export function EffectsPanel() {
  const effects = useStore((s) => s.settings.effects)
  const hidden = useStore((s) => s.settings.effectsHidden)
  const addEffect = useStore((s) => s.addEffect)
  const names = effectNames(effects)

  return (
    <section className="border-b px-4 py-3" data-testid="effects-panel" aria-label="Effects">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium">Effects</h2>
        <div className="flex items-center gap-1.5">
          <EffectsVisibilityToggle />
          <DropdownMenu>
            <DropdownMenuTrigger className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))} data-testid="add-effect">
              <PlusIcon /> Add effect
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {EFFECT_TYPES.map((type) => (
                <DropdownMenuItem key={type} onClick={() => addEffect(type)}>
                  {EFFECT_LABELS[type]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {hidden ? (
        <EffectsHiddenNotice className="mt-2 mb-3" />
      ) : (
        <p className="mt-1 mb-3 text-[11px] text-muted-foreground">Applied from top to bottom. Drag to reorder; add an effect more than once if you like.</p>
      )}
      <div className={cn('grid gap-2 transition-opacity', hidden && 'opacity-60')} data-testid="effect-list">
        {effects.map((effect, i) => (
          <EffectCard key={effect.id} effect={effect} index={i} name={names[i]} count={effects.length} />
        ))}
        {effects.length === 0 && <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">No effects yet. Add one to get started.</p>}
      </div>
    </section>
  )
}
