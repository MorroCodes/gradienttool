import { ArrowLeftRightIcon, DicesIcon, LockIcon, UnlockIcon } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { clampSize } from '@/state/normalize'
import { randomizeComposition } from '@/state/randomize'
import { useStore } from '@/state/store'
import { MAX_SIZE, MIN_SIZE } from '@/state/types'
import { CheckboxField, ColorField, FieldGroup, SelectField, SliderField } from './bound'
import { BLEND_SPACE_OPTIONS, SIZE_PRESETS } from './options'

function DimensionInput({ label, value, onCommit }: { label: string; value: number; onCommit: (v: number) => void }) {
  // null means "show the committed value"; a string is an in-progress edit.
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft === null) return
    const n = Math.round(Number(draft))
    if (Number.isFinite(n) && n > 0) onCommit(n)
    setDraft(null)
  }
  return (
    <label className="flex flex-1 items-center gap-1.5 text-xs text-muted-foreground">
      {label}
      <Input
        aria-label={label === 'W' ? 'Width' : 'Height'}
        className="h-7 px-2 font-mono text-xs text-foreground"
        inputMode="numeric"
        min={MIN_SIZE}
        max={MAX_SIZE}
        value={draft ?? String(value)}
        onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ''))}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
    </label>
  )
}

const CUSTOM = 'custom'

export function CanvasPanel() {
  const width = useStore((s) => s.settings.width)
  const height = useStore((s) => s.settings.height)
  const bg = useStore((s) => s.settings.background)
  const blendSpace = useStore((s) => s.settings.blendSpace)
  const seed = useStore((s) => s.settings.seed)
  const setSize = useStore((s) => s.setSize)
  const patchBackground = useStore((s) => s.patchBackground)
  const patchRoot = useStore((s) => s.patchRoot)
  const [locked, setLocked] = useState(false)

  const apply = (w: number, h: number) => {
    const c = clampSize(w, h)
    setSize(c.width, c.height)
  }
  const presetValue = SIZE_PRESETS.find((p) => p.width === width && p.height === height)?.label ?? CUSTOM
  const presetOptions = [...SIZE_PRESETS.map((p) => ({ value: p.label, label: p.label })), { value: CUSTOM, label: 'Custom' }]

  return (
    <FieldGroup>
      <SelectField
        label="Preset"
        value={presetValue}
        options={presetOptions}
        onChange={(v) => {
          const p = SIZE_PRESETS.find((x) => x.label === v)
          if (p) apply(p.width, p.height)
        }}
      />
      <div className="flex items-center gap-1.5">
        <DimensionInput label="W" value={width} onCommit={(w) => apply(w, locked ? Math.round((w * height) / width) : height)} />
        <Button variant="ghost" size="icon-xs" aria-label="Swap width and height" onClick={() => apply(height, width)}>
          <ArrowLeftRightIcon />
        </Button>
        <DimensionInput label="H" value={height} onCommit={(h) => apply(locked ? Math.round((h * width) / height) : width, h)} />
        <Button variant="ghost" size="icon-xs" aria-label={locked ? 'Unlock aspect ratio' : 'Lock aspect ratio'} aria-pressed={locked} onClick={() => setLocked(!locked)}>
          {locked ? <LockIcon /> : <UnlockIcon />}
        </Button>
      </div>
      <p className="-mt-1.5 text-[11px] text-muted-foreground">Drag the edges of the canvas to resize. Shift keeps the aspect ratio, Alt resizes from the centre.</p>
      <ColorField label="Background" value={bg.hex} onChange={(hex) => patchBackground({ hex })} />
      <CheckboxField label="Transparent background" checked={bg.transparent} onChange={(transparent) => patchBackground({ transparent })} />
      <SelectField label="Colour blending" value={blendSpace} options={BLEND_SPACE_OPTIONS} onChange={(v) => patchRoot({ blendSpace: v })} />
      <div className="grid gap-1.5">
        <SliderField label="Seed" value={seed} min={0} max={100} step={1} onChange={(v) => patchRoot({ seed: v }, 'seed')} />
        <Button
          variant="outline"
          size="sm"
          onClick={() => patchRoot(randomizeComposition(useStore.getState().settings, Math.floor(Math.random() * 1e9)), 'randomize')}
        >
          <DicesIcon data-icon="inline-start" /> Randomise colours
        </Button>
      </div>
    </FieldGroup>
  )
}
