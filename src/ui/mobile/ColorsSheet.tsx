import { ChevronRightIcon, CopyIcon, EyeIcon, EyeOffIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { revealInScroller } from '@/lib/scroll'
import { cn } from '@/lib/utils'
import { useStore } from '@/state/store'
import type { ColorLayer } from '@/state/types'
import { LayerEditor } from '../ColorsPanel'
import { SHAPE_OPTIONS } from '../options'
import { useResolvedLayer } from '../useAnimated'
import { useMobileNav } from './mobileNav'
import { PaneBody, PaneHeader, SheetTitle } from './panes'
import { Grip, SortableList } from './SortableList'

const shapeLabel = (layer: ColorLayer) => SHAPE_OPTIONS.find((o) => o.value === layer.shape)?.label ?? layer.shape

function Swatch({ layer, className }: { layer: ColorLayer; className?: string }) {
  const live = useResolvedLayer(layer)
  return <span className={cn('size-7 shrink-0 rounded-full border border-white/25', className)} style={{ backgroundColor: live.hex, opacity: layer.visible ? 1 : 0.35 }} />
}

function HexLabel({ layer }: { layer: ColorLayer }) {
  const live = useResolvedLayer(layer)
  return <span className={cn('font-mono text-xs uppercase', !layer.visible && 'text-muted-foreground line-through')}>{live.hex}</span>
}

/** Colors tab: the layers, top one first. Drag the grip to reorder, tap a row to edit it. */
export function ColorsSheet() {
  const layers = useStore((s) => s.settings.layers)
  const selectedId = useStore((s) => s.selectedLayerId)
  const select = useStore((s) => s.selectLayer)
  const patchLayer = useStore((s) => s.patchLayer)
  const moveLayer = useStore((s) => s.moveLayer)
  const addLayer = useStore((s) => s.addLayer)
  const dispatch = useMobileNav((s) => s.dispatch)
  const list = useRef<HTMLDivElement>(null)
  const display = [...layers].reverse()

  // Tapping a handle on the canvas selects a colour: bring its row into view.
  useEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('[data-selected="true"]')
    if (row) revealInScroller(row)
  }, [selectedId])

  const open = (id: string) => {
    select(id)
    dispatch({ type: 'push', route: { type: 'layer', id } })
  }

  const add = () => {
    addLayer()
    const id = useStore.getState().selectedLayerId
    if (id) dispatch({ type: 'push', route: { type: 'layer', id } })
  }

  return (
    <div className="pb-4" ref={list}>
      <SheetTitle title="Colors" hint="Top layer first. Drag to reorder." />
      <div className="px-3">
        <SortableList
          items={display}
          // The list is shown top layer first, so display order is the reverse of the stored order.
          onMove={(id, toDisplay) => moveLayer(id, layers.length - 1 - toDisplay)}
          renderRow={(layer, row) => (
            <div
              data-testid="m-layer-row"
              data-selected={selectedId === layer.id}
              className={cn('flex items-center rounded-xl border bg-card/60 pr-1', selectedId === layer.id ? 'border-ring/70 bg-card' : 'border-border')}
            >
              <Grip grip={row.grip} label={`colour ${layer.hex}`} />
              <button type="button" data-testid="row-open" className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => open(layer.id)}>
                <Swatch layer={layer} />
                <HexLabel layer={layer} />
                <span className="truncate font-mono text-[11px] text-muted-foreground">{shapeLabel(layer)}</span>
              </button>
              <Button variant="ghost" size="icon" className="size-10" aria-label={layer.visible ? `Hide colour ${layer.hex}` : `Show colour ${layer.hex}`} onClick={() => patchLayer(layer.id, { visible: !layer.visible })}>
                {layer.visible ? <EyeIcon /> : <EyeOffIcon />}
              </Button>
              <button type="button" tabIndex={-1} aria-hidden className="grid size-8 place-items-center text-muted-foreground" onClick={() => open(layer.id)}>
                <ChevronRightIcon className="size-4" />
              </button>
            </div>
          )}
        />
        <Button variant="outline" className="mt-3 h-11 w-full" onClick={add} data-testid="add-colour">
          <PlusIcon data-icon="inline-start" /> Add colour
        </Button>
      </div>
    </div>
  )
}

/** Detail pane for one colour. */
export function ColorDetail({ id }: { id: string }) {
  const layer = useStore((s) => s.settings.layers.find((l) => l.id === id))
  const layerCount = useStore((s) => s.settings.layers.length)
  const patchLayer = useStore((s) => s.patchLayer)
  const duplicate = useStore((s) => s.duplicateLayer)
  const remove = useStore((s) => s.removeLayer)
  const dispatch = useMobileNav((s) => s.dispatch)
  if (!layer) return null

  return (
    <>
      <PaneHeader
        title={<span className="font-mono text-xs uppercase">{layer.hex}</span>}
        icon={<Swatch layer={layer} className="size-6" />}
        actions={
          <>
            <Button variant="ghost" size="icon" className="size-10" aria-label={layer.visible ? 'Hide colour' : 'Show colour'} onClick={() => patchLayer(id, { visible: !layer.visible })}>
              {layer.visible ? <EyeIcon /> : <EyeOffIcon />}
            </Button>
            <Button variant="ghost" size="icon" className="size-10" aria-label="Duplicate colour" onClick={() => duplicate(id)}>
              <CopyIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-10"
              aria-label="Delete colour"
              disabled={layerCount <= 1}
              onClick={() => {
                // Leave the pane first so it never renders a layer that no longer exists.
                dispatch({ type: 'back' })
                remove(id)
              }}
            >
              <Trash2Icon />
            </Button>
          </>
        }
      />
      <PaneBody>
        <LayerEditor layer={layer} />
      </PaneBody>
    </>
  )
}
