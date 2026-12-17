import { AlignCenterIcon, AlignLeftIcon, AlignRightIcon } from 'lucide-react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Textarea } from '@/components/ui/textarea'
import { sanitizeText } from '@/state/normalize'
import { useStore } from '@/state/store'
import { MAX_TEXT_LENGTH, type TextAlign } from '@/state/types'
import { BoolField, EnumField, FieldGroup, HexField, NumField } from './bound'
import { FontField } from './FontPicker'
import {
  BLEND_OPTIONS,
  CHROMATIC_OPTIONS,
  DITHER_OPTIONS,
  FLUTE_OPTIONS,
  GLOW_BLEND_OPTIONS,
  HALFTONE_MODE_OPTIONS,
  HALFTONE_SHAPE_OPTIONS,
  VIGNETTE_BLEND_OPTIONS,
  WARP2D_OPTIONS,
} from './options'
import type { Effect } from '@/state/types'

export function Warp2DPanel({ effect }: { effect: Effect<'warp2d'> }) {
  return (
    <FieldGroup>
      <EnumField effect={effect} field="type" label="Type" options={WARP2D_OPTIONS} />
      <NumField effect={effect} field="amount" label="Amount" min={0} max={0.6} step={0.005} />
      <NumField effect={effect} field="scale" label="Scale" min={0.2} max={5} step={0.05} />
      <NumField effect={effect} field="octaves" label="Detail" min={1} max={4} step={0.1} />
      <NumField effect={effect} field="phase" label="Flow" min={-20} max={20} step={0.01} />
    </FieldGroup>
  )
}

export function Warp3DPanel({ effect }: { effect: Effect<'warp3d'> }) {
  return (
    <FieldGroup>
      <NumField effect={effect} field="rotateX" label="Tilt X" min={-80} max={80} step={1} unit="°" />
      <NumField effect={effect} field="rotateY" label="Tilt Y" min={-80} max={80} step={1} unit="°" />
      <NumField effect={effect} field="rotateZ" label="Roll" min={-180} max={180} step={1} unit="°" />
      <NumField effect={effect} field="perspective" label="Perspective" min={0} max={1} step={0.01} />
      <NumField effect={effect} field="zoom" label="Zoom" min={0.3} max={3} step={0.01} />
      <NumField effect={effect} field="displace" label="Displacement" min={0} max={0.6} step={0.005} />
      <NumField effect={effect} field="scale" label="Wave scale" min={0.2} max={6} step={0.05} />
      <NumField effect={effect} field="phase" label="Wave phase" min={-20} max={20} step={0.01} />
      <NumField effect={effect} field="shade" label="Shading" min={0} max={2} step={0.01} />
      <NumField effect={effect} field="lightAngle" label="Light angle" min={0} max={360} step={1} unit="°" />
      <NumField effect={effect} field="lightHeight" label="Light height" min={0.05} max={1} step={0.01} />
      <NumField effect={effect} field="fresnel" label="Rim light" min={0} max={2} step={0.01} />
    </FieldGroup>
  )
}

export function LensPanel({ effect }: { effect: Effect<'lens'> }) {
  return (
    <FieldGroup>
      <NumField effect={effect} field="amount" label="Distortion" min={-1} max={1} step={0.01} />
      <p className="-mt-1.5 text-[11px] text-muted-foreground">Positive bulges the image like a barrel, negative pinches it like a pincushion.</p>
      <NumField effect={effect} field="zoom" label="Zoom" min={0.25} max={3} step={0.01} />
      <BoolField effect={effect} field="repeat" label="Repeat background" />
      <p className="-mt-1.5 text-[11px] text-muted-foreground">Off leaves the area outside the image empty: a barrel with a zoom below 1 becomes a globe.</p>
      <NumField effect={effect} field="cx" label="Centre X" min={0} max={1} step={0.01} displayScale={100} unit="%" />
      <NumField effect={effect} field="cy" label="Centre Y" min={0} max={1} step={0.01} displayScale={100} unit="%" />
    </FieldGroup>
  )
}

export function FlutedPanel({ effect }: { effect: Effect<'fluted'> }) {
  return (
    <FieldGroup>
      <EnumField effect={effect} field="profile" label="Profile" options={FLUTE_OPTIONS} />
      <NumField effect={effect} field="count" label="Flutes" min={2} max={120} step={1} />
      <NumField effect={effect} field="angle" label="Angle" min={0} max={180} step={1} unit="°" />
      <NumField effect={effect} field="strength" label="Refraction" min={0} max={6} step={0.01} />
      <NumField effect={effect} field="frost" label="Frost" min={0} max={1} step={0.01} />
      <NumField effect={effect} field="highlight" label="Highlight" min={0} max={1.5} step={0.01} />
      <NumField effect={effect} field="gap" label="Edge shadow" min={0} max={1} step={0.01} />
    </FieldGroup>
  )
}

export function GlitchPanel({ effect }: { effect: Effect<'glitch'> }) {
  return (
    <FieldGroup>
      <NumField effect={effect} field="amount" label="Amount" min={0} max={1} step={0.01} />
      <NumField effect={effect} field="slices" label="Slices" min={2} max={120} step={1} />
      <NumField effect={effect} field="shift" label="Displacement" min={0} max={0.3} step={0.002} />
      <NumField effect={effect} field="rgb" label="RGB split" min={0} max={2} step={0.01} />
      <NumField effect={effect} field="scanlines" label="Scanlines" min={0} max={1} step={0.01} />
      <NumField effect={effect} field="shuffle" label="Shuffle" min={0} max={400} step={1} />
    </FieldGroup>
  )
}

export function ChromaticPanel({ effect }: { effect: Effect<'chromatic'> }) {
  const mode = effect.mode
  return (
    <FieldGroup>
      <EnumField effect={effect} field="mode" label="Mode" options={CHROMATIC_OPTIONS} />
      <NumField effect={effect} field="amount" label="Amount" min={0} max={0.08} step={0.001} />
      {mode === 'linear' ? (
        <NumField effect={effect} field="angle" label="Angle" min={0} max={360} step={1} unit="°" />
      ) : (
        <>
          <NumField effect={effect} field="cx" label="Centre X" min={0} max={1} step={0.01} displayScale={100} unit="%" />
          <NumField effect={effect} field="cy" label="Centre Y" min={0} max={1} step={0.01} displayScale={100} unit="%" />
        </>
      )}
      <BoolField effect={effect} field="spectral" label="Smooth spectral fringe" />
    </FieldGroup>
  )
}

export function GlowPanel({ effect }: { effect: Effect<'glow'> }) {
  return (
    <FieldGroup>
      <NumField effect={effect} field="intensity" label="Intensity" min={0} max={3} step={0.01} />
      <NumField effect={effect} field="threshold" label="Threshold" min={0} max={1} step={0.01} />
      <NumField effect={effect} field="softness" label="Threshold softness" min={0} max={1} step={0.01} />
      <NumField effect={effect} field="radius" label="Spread" min={0} max={1} step={0.01} />
      <HexField effect={effect} field="tint" label="Tint" />
      <EnumField effect={effect} field="blend" label="Blend" options={GLOW_BLEND_OPTIONS} />
    </FieldGroup>
  )
}

export function VignettePanel({ effect }: { effect: Effect<'vignette'> }) {
  return (
    <FieldGroup>
      <NumField effect={effect} field="intensity" label="Intensity" min={0} max={1} step={0.01} />
      <NumField effect={effect} field="radius" label="Radius" min={0.2} max={1.6} step={0.01} />
      <NumField effect={effect} field="softness" label="Softness" min={0} max={1} step={0.01} />
      <NumField effect={effect} field="roundness" label="Roundness" min={0} max={1} step={0.01} />
      <NumField effect={effect} field="cx" label="Centre X" min={0} max={1} step={0.01} displayScale={100} unit="%" />
      <NumField effect={effect} field="cy" label="Centre Y" min={0} max={1} step={0.01} displayScale={100} unit="%" />
      <HexField effect={effect} field="hex" label="Colour" />
      <EnumField effect={effect} field="blend" label="Blend" options={VIGNETTE_BLEND_OPTIONS} />
    </FieldGroup>
  )
}

export function HalftonePanel({ effect }: { effect: Effect<'halftone'> }) {
  const mode = effect.mode
  return (
    <FieldGroup>
      <EnumField effect={effect} field="mode" label="Mode" options={HALFTONE_MODE_OPTIONS} />
      {mode !== 'cmyk' && <EnumField effect={effect} field="shape" label="Shape" options={HALFTONE_SHAPE_OPTIONS} />}
      <NumField effect={effect} field="size" label="Cell size" min={3} max={60} step={0.5} unit="px" />
      <NumField effect={effect} field="angle" label="Angle" min={0} max={90} step={1} unit="°" />
      <NumField effect={effect} field="contrast" label="Contrast" min={0.2} max={3} step={0.01} />
      <NumField effect={effect} field="mix" label="Mix" min={0} max={1} step={0.01} displayScale={100} unit="%" />
      {mode !== 'cmyk' && <BoolField effect={effect} field="invert" label="Invert dots" />}
      <HexField effect={effect} field="paper" label="Paper" />
      <HexField effect={effect} field="ink" label={mode === 'cmyk' ? 'Black ink' : 'Ink'} />
    </FieldGroup>
  )
}

export function DitherPanel({ effect }: { effect: Effect<'dither'> }) {
  const mono = effect.mono
  return (
    <FieldGroup>
      <EnumField effect={effect} field="algorithm" label="Algorithm" options={DITHER_OPTIONS} />
      <NumField effect={effect} field="levels" label="Levels" min={2} max={16} step={1} />
      <NumField effect={effect} field="pixelSize" label="Pixel size" min={1} max={16} step={1} unit="px" />
      <NumField effect={effect} field="strength" label="Strength" min={0} max={1} step={0.01} />
      <BoolField effect={effect} field="mono" label="Two-colour palette" />
      {mono && (
        <>
          <HexField effect={effect} field="shadow" label="Shadow" />
          <HexField effect={effect} field="highlight" label="Highlight" />
        </>
      )}
    </FieldGroup>
  )
}

export function GrainPanel({ effect }: { effect: Effect<'grain'> }) {
  return (
    <FieldGroup>
      <NumField effect={effect} field="amount" label="Amount" min={0} max={0.5} step={0.005} />
      <NumField effect={effect} field="size" label="Size" min={1} max={8} step={0.5} unit="px" />
      <BoolField effect={effect} field="mono" label="Monochrome" />
    </FieldGroup>
  )
}

const ALIGN_OPTIONS: { value: TextAlign; label: string; Icon: typeof AlignLeftIcon }[] = [
  { value: 'left', label: 'Left', Icon: AlignLeftIcon },
  { value: 'center', label: 'Centre', Icon: AlignCenterIcon },
  { value: 'right', label: 'Right', Icon: AlignRightIcon },
]

export function TextPanel({ effect }: { effect: Effect<'text'> }) {
  const patchEffect = useStore((s) => s.patchEffect)
  return (
    <FieldGroup>
      <div className="grid gap-1.5">
        <label htmlFor={`text-${effect.id}`} className="text-xs text-muted-foreground">
          Text
        </label>
        <Textarea
          id={`text-${effect.id}`}
          data-testid="text-content"
          className="min-h-14 resize-y text-sm"
          rows={2}
          maxLength={MAX_TEXT_LENGTH}
          spellCheck={false}
          value={effect.text}
          onChange={(e) => patchEffect(effect.id, { text: sanitizeText(e.target.value) })}
        />
      </div>
      <FontField effect={effect} />
      <HexField effect={effect} field="hex" label="Colour" />
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">Alignment</span>
        <ToggleGroup aria-label="Text alignment" value={[effect.align]} onValueChange={(v) => v[0] && patchEffect(effect.id, { align: v[0] as TextAlign })} variant="outline" size="sm" spacing={0}>
          {ALIGN_OPTIONS.map(({ value, label, Icon }) => (
            <ToggleGroupItem key={value} value={value} aria-label={`Align ${label.toLowerCase()}`} title={label}>
              <Icon />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <EnumField effect={effect} field="blend" label="Blend" options={BLEND_OPTIONS} />
      <NumField effect={effect} field="opacity" label="Opacity" min={0} max={1} step={0.005} displayScale={100} unit="%" />
      <NumField effect={effect} field="size" label="Font size" min={8} max={600} step={1} unit="px" />
      <NumField effect={effect} field="letterSpacing" label="Letter spacing" min={-0.2} max={1} step={0.005} unit="em" />
      <NumField effect={effect} field="lineHeight" label="Line height" min={0.6} max={2.5} step={0.01} unit="×" />
      <NumField effect={effect} field="x" label="Position X" min={-0.25} max={1.25} step={0.005} displayScale={100} unit="%" />
      <NumField effect={effect} field="y" label="Position Y" min={-0.25} max={1.25} step={0.005} displayScale={100} unit="%" />
    </FieldGroup>
  )
}
