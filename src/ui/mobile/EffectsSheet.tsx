import { ChevronRightIcon, CopyIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { EFFECT_LABELS, effectNames } from '@/state/effects'
import { useStore } from '@/state/store'
import { EFFECT_TYPES, type Effect } from '@/state/types'
import { EffectBody } from '../EffectsPanel'
import { EFFECT_ICONS } from '../effectIcons'
import { EffectsHiddenNotice, EffectsVisibilityToggle } from '../EffectsVisibility'
import { useMobileNav } from './mobileNav'
import { PaneBody, PaneHeader, SheetTitle } from './panes'
import { Grip, SortableList } from './SortableList'

/** Effects tab: the stack, applied top to bottom. Drag the grip to reorder, tap a row to edit it. */
export function EffectsSheet() {
  const effects = useStore((s) => s.settings.effects)
  const hidden = useStore((s) => s.settings.effectsHidden)
  const patchEffect = useStore((s) => s.patchEffect)
  const moveEffect = useStore((s) => s.moveEffect)
  const dispatch = useMobileNav((s) => s.dispatch)
  const names = effectNames(effects)
  const nameOf = new Map(effects.map((e, i) => [e.id, names[i]]))

  const open = (id: string) => dispatch({ type: 'push', route: { type: 'effect', id } })

  return (
    <div className="pb-4">
      <SheetTitle title="Effects" hint="Applied from top to bottom. Add the same one twice if you like." action={<EffectsVisibilityToggle className="size-10" />} />
      <div className="px-3">
        <EffectsHiddenNotice className="mb-2" />
        <SortableList
          items={effects}
          className={cn('transition-opacity', hidden && 'opacity-60')}
          onMove={moveEffect}
          renderRow={(effect, row) => {
            const Icon = EFFECT_ICONS[effect.kind]
            const name = nameOf.get(effect.id) ?? EFFECT_LABELS[effect.kind]
            return (
              <div data-testid="m-effect-row" data-effect-kind={effect.kind} className={cn('flex items-center rounded-xl border border-border bg-card/60 pr-2', !effect.enabled && 'opacity-60')}>
                <Grip grip={row.grip} label={name} />
                <button type="button" data-testid="row-open" className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => open(effect.id)}>
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate text-sm font-medium">{name}</span>
                </button>
                <Switch aria-label={`Enable ${name}`} checked={effect.enabled} onCheckedChange={(v) => patchEffect(effect.id, { enabled: v === true } as never)} />
                <button type="button" tabIndex={-1} aria-hidden className="grid size-8 place-items-center text-muted-foreground" onClick={() => open(effect.id)}>
                  <ChevronRightIcon className="size-4" />
                </button>
              </div>
            )
          }}
        />
        {effects.length === 0 && <p className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">No effects yet. Add one to get started.</p>}
        <Button variant="outline" className="mt-3 h-11 w-full" data-testid="add-effect" onClick={() => dispatch({ type: 'push', route: { type: 'addEffect' } })}>
          <PlusIcon data-icon="inline-start" /> Add effect
        </Button>
      </div>
    </div>
  )
}

/** Detail pane for one effect. */
export function EffectDetail({ id }: { id: string }) {
  const effects = useStore((s) => s.settings.effects)
  const patchEffect = useStore((s) => s.patchEffect)
  const duplicate = useStore((s) => s.duplicateEffect)
  const remove = useStore((s) => s.removeEffect)
  const dispatch = useMobileNav((s) => s.dispatch)
  const index = effects.findIndex((e) => e.id === id)
  const effect: Effect | undefined = effects[index]
  if (!effect) return null
  const name = effectNames(effects)[index]
  const Icon = EFFECT_ICONS[effect.kind]

  return (
    <>
      <PaneHeader
        title={name}
        icon={<Icon className="size-4 shrink-0 text-muted-foreground" />}
        actions={
          <>
            <Switch className="mx-1" aria-label={`Enable ${name}`} checked={effect.enabled} onCheckedChange={(v) => patchEffect(id, { enabled: v === true } as never)} />
            <Button variant="ghost" size="icon" className="size-10" aria-label={`Duplicate ${name}`} onClick={() => duplicate(id)}>
              <CopyIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-10"
              aria-label={`Delete ${name}`}
              onClick={() => {
                dispatch({ type: 'back' })
                remove(id)
              }}
            >
              <Trash2Icon />
            </Button>
          </>
        }
      />
      <PaneBody className={cn(!effect.enabled && 'opacity-60')}>
        <EffectsHiddenNotice className="mb-3" />
        <div className={cn(!effect.enabled && 'pointer-events-none')}>
          <EffectBody effect={effect} />
        </div>
      </PaneBody>
    </>
  )
}

/** Pane listing the effect kinds. Picking one adds it and opens its controls. */
export function AddEffectPane() {
  const addEffect = useStore((s) => s.addEffect)
  const dispatch = useMobileNav((s) => s.dispatch)
  return (
    <>
      <PaneHeader title="Add effect" />
      <PaneBody>
        <div className="grid grid-cols-2 gap-2" data-testid="effect-kinds">
          {EFFECT_TYPES.map((type) => {
            const Icon = EFFECT_ICONS[type]
            return (
              <button
                key={type}
                type="button"
                data-effect-kind={type}
                className="flex min-h-14 items-center gap-3 rounded-xl border bg-card/60 px-3 text-left text-sm font-medium outline-none active:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => {
                  const id = addEffect(type)
                  dispatch({ type: 'replace', route: { type: 'effect', id } })
                }}
              >
                <Icon className="size-5 shrink-0 text-muted-foreground" />
                {EFFECT_LABELS[type]}
              </button>
            )
          })}
        </div>
      </PaneBody>
    </>
  )
}
