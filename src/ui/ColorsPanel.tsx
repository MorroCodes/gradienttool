import { CopyIcon, EyeIcon, EyeOffIcon, GripVerticalIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useStore } from '@/state/store'
import type { ColorLayer } from '@/state/types'
import { ColorField, FieldGroup, SelectField, SliderField } from './bound'
import { BLEND_OPTIONS, SHAPE_OPTIONS } from './options'
import { useResolvedLayer } from './useAnimated'

export function LayerEditor({ layer }: { layer: ColorLayer }) {
  const patchLayer = useStore((s) => s.patchLayer)
  const set = (partial: Partial<ColorLayer>) => patchLayer(layer.id, partial)
  const { shape } = layer
  const anim = (field: keyof ColorLayer) => ({ owner: 'layer' as const, id: layer.id, field })

  return (
    <FieldGroup className="gap-3 pt-3" >
      <SelectField label="Shape" value={layer.shape} options={SHAPE_OPTIONS} onChange={(v) => set({ shape: v })} />
      <ColorField label="Colour" value={layer.hex} animation={anim('hex')} onChange={(hex) => set({ hex })} />
      <SelectField label="Blend" value={layer.blend} options={BLEND_OPTIONS} onChange={(v) => set({ blend: v })} />
      <SliderField label="Position X" value={layer.x} min={-0.25} max={1.25} step={0.005} displayScale={100} unit="%" animation={anim('x')} onChange={(x) => set({ x })} />
      <SliderField label="Position Y" value={layer.y} min={-0.25} max={1.25} step={0.005} displayScale={100} unit="%" animation={anim('y')} onChange={(y) => set({ y })} />
      {shape !== 'conic' && (
        <SliderField label={shape === 'linear' || shape === 'reflected' ? 'Length' : 'Size'} value={layer.size} min={0.02} max={1.5} step={0.005} displayScale={100} unit="%" animation={anim('size')} onChange={(size) => set({ size })} />
      )}
      <SliderField label="Feather" value={layer.feather} min={0} max={1} step={0.005} displayScale={100} unit="%" animation={anim('feather')} onChange={(feather) => set({ feather })} />
      <SliderField label="Opacity" value={layer.opacity} min={0} max={1} step={0.005} displayScale={100} unit="%" animation={anim('opacity')} onChange={(opacity) => set({ opacity })} />
      {(shape === 'radial' || shape === 'diamond') && (
        <SliderField label="Stretch" value={layer.aspect} min={0.2} max={5} step={0.05} unit="×" animation={anim('aspect')} onChange={(aspect) => set({ aspect })} />
      )}
      <SliderField
        label={shape === 'radial' || shape === 'diamond' ? 'Rotation' : 'Direction'}
        value={layer.angle}
        min={-180}
        max={180}
        step={1}
        unit="°"
        animation={anim('angle')}
        onChange={(angle) => set({ angle })}
      />
      {shape === 'conic' && <SliderField label="Sweep" value={layer.sweep} min={10} max={360} step={1} unit="°" animation={anim('sweep')} onChange={(sweep) => set({ sweep })} />}
    </FieldGroup>
  )
}

function LayerRow({ layer, displayIndex, count }: { layer: ColorLayer; displayIndex: number; count: number }) {
  const selected = useStore((s) => s.selectedLayerId === layer.id)
  const select = useStore((s) => s.selectLayer)
  const patchLayer = useStore((s) => s.patchLayer)
  const duplicate = useStore((s) => s.duplicateLayer)
  const remove = useStore((s) => s.removeLayer)
  const move = useStore((s) => s.moveLayer)
  const [over, setOver] = useState(false)
  const layerCount = useStore((s) => s.settings.layers.length)
  const label = SHAPE_OPTIONS.find((o) => o.value === layer.shape)?.label
  const live = useResolvedLayer(layer)

  // The list is shown top layer first, so display order is the reverse of the stored order.
  const storedIndex = count - 1 - displayIndex

  return (
    <div
      data-testid="layer-row"
      className={cn('rounded-lg border bg-card/40 transition-colors', selected ? 'border-ring/70 bg-card' : 'border-border', over && 'border-primary')}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const id = e.dataTransfer.getData('text/plain')
        if (id && id !== layer.id) move(id, storedIndex)
      }}
    >
      <div className="flex items-center gap-1.5 p-1.5">
        <span
          draggable
          role="button"
          tabIndex={-1}
          aria-label="Drag to reorder"
          className="cursor-grab p-0.5 text-muted-foreground active:cursor-grabbing"
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', layer.id)
            e.dataTransfer.effectAllowed = 'move'
          }}
        >
          <GripVerticalIcon className="size-4" />
        </span>
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => select(selected ? null : layer.id)}
        >
          <span className="size-5 shrink-0 rounded-full border border-white/25" style={{ backgroundColor: live.hex, opacity: layer.visible ? 1 : 0.35 }} />
          <span className={cn('truncate font-mono text-xs uppercase', !layer.visible && 'text-muted-foreground line-through')}>{live.hex}</span>
          <span className="truncate font-mono text-[11px] text-muted-foreground">{label}</span>
        </button>
        <Button variant="ghost" size="icon-xs" aria-label={layer.visible ? 'Hide colour' : 'Show colour'} onClick={() => patchLayer(layer.id, { visible: !layer.visible })}>
          {layer.visible ? <EyeIcon /> : <EyeOffIcon />}
        </Button>
        <Button variant="ghost" size="icon-xs" aria-label="Duplicate colour" onClick={() => duplicate(layer.id)}>
          <CopyIcon />
        </Button>
        <Button variant="ghost" size="icon-xs" aria-label="Delete colour" disabled={layerCount <= 1} onClick={() => remove(layer.id)}>
          <Trash2Icon />
        </Button>
      </div>
      {selected && (
        <div className="border-t px-3 pb-3">
          <LayerEditor layer={layer} />
        </div>
      )}
    </div>
  )
}

export function ColorsPanel() {
  const layers = useStore((s) => s.settings.layers)
  const addLayer = useStore((s) => s.addLayer)
  const display = [...layers].reverse()

  return (
    <div className="grid gap-2">
      {display.map((layer, i) => (
        <LayerRow key={layer.id} layer={layer} displayIndex={i} count={layers.length} />
      ))}
      <Button variant="outline" size="sm" className="mt-1" onClick={() => addLayer()}>
        <PlusIcon data-icon="inline-start" /> Add colour
      </Button>
    </div>
  )
}
