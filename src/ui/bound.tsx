import { PipetteIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { HexColorPicker } from 'react-colorful'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { useLayoutMode } from '@/hooks/useLayoutMode'
import { cn } from '@/lib/utils'
import { revealInScroller } from '@/lib/scroll'
import { clamp, parseHex } from '@/state/normalize'
import { useStore } from '@/state/store'
import type { Effect, EffectType, TrackTarget } from '@/state/types'
import { AnimateButton } from './AnimateButton'
import { useAnimatedValue } from './useAnimated'

const eyeDropperSupported = typeof window !== 'undefined' && 'EyeDropper' in window

const trimNumber = (v: number, step: number) => {
  const decimals = Math.max(0, Math.min(4, Math.ceil(-Math.log10(step))))
  return Number(v.toFixed(decimals)).toString()
}

interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  disabled?: boolean
  /** Display multiplier, e.g. 100 for 0..1 values shown as percentages. */
  displayScale?: number
  /** The property this slider sets, when it can be animated: shows a clock and follows the playhead. */
  animation?: TrackTarget
  onChange: (v: number) => void
}

export function SliderField({ label, value: base, min, max, step = 0.01, unit, disabled, displayScale = 1, animation, onChange }: SliderProps) {
  const value = useAnimatedValue(animation, base)
  const setInteracting = useStore((s) => s.setInteracting)
  const shown = trimNumber(value * displayScale, step * displayScale)
  const [draft, setDraft] = useState<string | null>(null)

  const commit = () => {
    if (draft === null) return
    const n = Number(draft)
    if (Number.isFinite(n)) onChange(clamp(n / displayScale, min, max))
    setDraft(null)
  }

  return (
    <div className={cn('grid gap-1.5', disabled && 'pointer-events-none opacity-50')}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="flex items-center gap-0.5">
          <input
            aria-label={`${label} value`}
            className="w-14 rounded bg-transparent px-1 py-0.5 text-right font-mono text-xs tabular-nums outline-none hover:bg-muted focus:bg-muted focus:ring-1 focus:ring-ring"
            value={draft ?? shown}
            inputMode="decimal"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') setDraft(null)
            }}
          />
          {unit && <span className="w-3 font-mono text-muted-foreground">{unit}</span>}
          {animation && <AnimateButton target={animation} label={label} range={{ min, max, step }} />}
        </span>
      </div>
      <Slider
        aria-label={label}
        value={[value]}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onPointerDown={() => setInteracting(true)}
        onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : v)}
        onValueCommitted={() => setInteracting(false)}
      />
    </div>
  )
}

export function CheckboxField({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={cn('flex cursor-pointer items-center gap-2 text-xs', disabled && 'pointer-events-none opacity-50')}>
      <Checkbox checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <span>{label}</span>
    </label>
  )
}

interface ColorFieldProps {
  label: string
  value: string
  onChange: (hex: string) => void
  compact?: boolean
  /** The property this colour sets, when it can be animated: shows a clock and follows the playhead. */
  animation?: TrackTarget
}

export function ColorField({ label, value: base, onChange, compact, animation }: ColorFieldProps) {
  const value = useAnimatedValue(animation, base)
  // While typing, `draft` holds the partial text; it is cleared once a valid colour is applied.
  const [draft, setDraft] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  // On phones the picker opens inside the sheet: a popover would float over the gradient being edited.
  const inline = useLayoutMode() !== 'desktop'
  const text = draft ?? value

  useEffect(() => {
    if (expanded && root.current) revealInScroller(root.current)
  }, [expanded])

  const apply = (input: string) => {
    const hex = parseHex(input)
    if (hex) {
      setDraft(null)
      onChange(hex)
    } else setDraft(input)
  }

  const pick = async () => {
    try {
      const result = await new (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper().open()
      apply(result.sRGBHex)
    } catch {
      /* cancelled */
    }
  }

  const eyeDropper = eyeDropperSupported && (
    <button type="button" aria-label="Pick colour from screen" className="rounded-md border p-1.5 hover:bg-muted" onClick={pick}>
      <PipetteIcon className="size-4" />
    </button>
  )
  const swatchClass = 'size-7 shrink-0 rounded-md border border-white/20 shadow-inner outline-none focus-visible:ring-2 focus-visible:ring-ring'

  return (
    <div ref={root} className="grid gap-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        {!compact && <span className="text-muted-foreground">{label}</span>}
        <div className="flex items-center gap-1.5">
          {inline ? (
            <button type="button" aria-label={`${label} colour`} aria-expanded={expanded} className={swatchClass} style={{ backgroundColor: value }} onClick={() => setExpanded((v) => !v)} />
          ) : (
            <Popover>
              <PopoverTrigger aria-label={`${label} colour`} className={swatchClass} style={{ backgroundColor: value }} />
              <PopoverContent className="w-56 gap-3 p-3" align="start">
                <HexColorPicker color={value} onChange={onChange} className="!w-full" />
                <div className="flex items-center gap-2">
                  <Input aria-label={`${label} hex`} className="h-8 font-mono text-xs uppercase" value={text} onChange={(e) => apply(e.target.value)} maxLength={7} />
                  {eyeDropper}
                </div>
              </PopoverContent>
            </Popover>
          )}
          <Input aria-label={`${label} hex value`} className="h-7 w-[5.5rem] px-2 font-mono text-xs uppercase" value={text} onChange={(e) => apply(e.target.value)} maxLength={7} />
          {animation && <AnimateButton target={animation} label={label} />}
        </div>
      </div>
      {inline && expanded && (
        <div className="grid gap-2.5 rounded-lg border bg-card/40 p-3" data-testid="inline-color-picker">
          {/* Shorter than the default 200px so the swatch row and the whole picker fit in a half-height sheet. */}
          <HexColorPicker color={value} onChange={onChange} className="!h-36 !w-full" />
          {eyeDropper && <div className="flex justify-end">{eyeDropper}</div>}
        </div>
      )}
    </div>
  )
}

export interface Option<T extends string> {
  value: T
  label: string
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  triggerClassName,
}: {
  label: string
  value: T
  options: readonly Option<T>[]
  onChange: (v: T) => void
  triggerClassName?: string
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <Select value={value} items={options as Option<T>[]} onValueChange={(v) => v && onChange(v as T)}>
        <SelectTrigger size="sm" aria-label={label} className={cn('w-40 text-xs', triggerClassName)}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

type KeysOfType<T, V> = { [P in keyof T]: T[P] extends V ? P : never }[keyof T]

/** Fields bound to one effect instance, so the same effect type can appear several times. */
interface BoundBase<T extends EffectType> {
  effect: Effect<T>
  label: string
}

const valueOf = (effect: object, field: string) => (effect as Record<string, unknown>)[field]

const usePatchEffect = <T extends EffectType>(effect: Effect<T>) => {
  const patch = useStore((s) => s.patchEffect)
  return (field: string, value: unknown) => patch(effect.id, { [field]: value } as never)
}

export function NumField<T extends EffectType>({
  effect,
  field,
  label,
  ...rest
}: BoundBase<T> & { field: KeysOfType<Effect<T>, number>; min: number; max: number; step?: number; unit?: string; displayScale?: number; disabled?: boolean }) {
  const patch = usePatchEffect(effect)
  return <SliderField label={label} value={valueOf(effect, field as string) as number} animation={{ owner: 'effect', id: effect.id, field: field as string }} onChange={(v) => patch(field as string, v)} {...rest} />
}

export function BoolField<T extends EffectType>({ effect, field, label }: BoundBase<T> & { field: KeysOfType<Effect<T>, boolean> }) {
  const patch = usePatchEffect(effect)
  return <CheckboxField label={label} checked={valueOf(effect, field as string) as boolean} onChange={(v) => patch(field as string, v)} />
}

export function HexField<T extends EffectType>({ effect, field, label }: BoundBase<T> & { field: KeysOfType<Effect<T>, string> }) {
  const patch = usePatchEffect(effect)
  return <ColorField label={label} value={valueOf(effect, field as string) as string} animation={{ owner: 'effect', id: effect.id, field: field as string }} onChange={(v) => patch(field as string, v)} />
}

export function EnumField<T extends EffectType, V extends string>({
  effect,
  field,
  label,
  options,
}: BoundBase<T> & { field: keyof Effect<T>; options: readonly Option<V>[] }) {
  const patch = usePatchEffect(effect)
  return <SelectField label={label} value={valueOf(effect, field as string) as V} options={options} onChange={(v) => patch(field as string, v)} />
}

export function FieldGroup({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('grid gap-3.5', className)}>{children}</div>
}
