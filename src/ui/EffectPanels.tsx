import { BoolField, EnumField, FieldGroup, HexField, NumField } from './bound'
import {
  CHROMATIC_OPTIONS,
  DITHER_OPTIONS,
  FLUTE_OPTIONS,
  GLOW_BLEND_OPTIONS,
  HALFTONE_MODE_OPTIONS,
  HALFTONE_SHAPE_OPTIONS,
  VIGNETTE_BLEND_OPTIONS,
  WARP2D_OPTIONS,
} from './options'
import { useStore } from '@/state/store'

export function Warp2DPanel() {
  return (
    <FieldGroup>
      <EnumField section="warp2d" field="type" label="Type" options={WARP2D_OPTIONS} />
      <NumField section="warp2d" field="amount" label="Amount" min={0} max={0.6} step={0.005} />
      <NumField section="warp2d" field="scale" label="Scale" min={0.2} max={5} step={0.05} />
      <NumField section="warp2d" field="octaves" label="Detail" min={1} max={4} step={0.1} />
      <NumField section="warp2d" field="speed" label="Speed" min={0} max={2} step={0.01} />
    </FieldGroup>
  )
}

export function Warp3DPanel() {
  return (
    <FieldGroup>
      <NumField section="warp3d" field="rotateX" label="Tilt X" min={-80} max={80} step={1} unit="°" />
      <NumField section="warp3d" field="rotateY" label="Tilt Y" min={-80} max={80} step={1} unit="°" />
      <NumField section="warp3d" field="rotateZ" label="Roll" min={-180} max={180} step={1} unit="°" />
      <NumField section="warp3d" field="perspective" label="Perspective" min={0} max={1} step={0.01} />
      <NumField section="warp3d" field="zoom" label="Zoom" min={0.3} max={3} step={0.01} />
      <NumField section="warp3d" field="displace" label="Displacement" min={0} max={0.6} step={0.005} />
      <NumField section="warp3d" field="scale" label="Wave scale" min={0.2} max={6} step={0.05} />
      <NumField section="warp3d" field="speed" label="Phase speed" min={0} max={2} step={0.01} />
      <NumField section="warp3d" field="shade" label="Shading" min={0} max={2} step={0.01} />
      <NumField section="warp3d" field="lightAngle" label="Light angle" min={0} max={360} step={1} unit="°" />
      <NumField section="warp3d" field="lightHeight" label="Light height" min={0.05} max={1} step={0.01} />
      <NumField section="warp3d" field="fresnel" label="Rim light" min={0} max={2} step={0.01} />
    </FieldGroup>
  )
}

export function FlutedPanel() {
  return (
    <FieldGroup>
      <EnumField section="fluted" field="profile" label="Profile" options={FLUTE_OPTIONS} />
      <NumField section="fluted" field="count" label="Flutes" min={2} max={120} step={1} />
      <NumField section="fluted" field="angle" label="Angle" min={0} max={180} step={1} unit="°" />
      <NumField section="fluted" field="strength" label="Refraction" min={0} max={2} step={0.01} />
      <NumField section="fluted" field="frost" label="Frost" min={0} max={1} step={0.01} />
      <NumField section="fluted" field="highlight" label="Highlight" min={0} max={1.5} step={0.01} />
      <NumField section="fluted" field="gap" label="Edge shadow" min={0} max={1} step={0.01} />
    </FieldGroup>
  )
}

export function GlitchPanel() {
  return (
    <FieldGroup>
      <NumField section="glitch" field="amount" label="Amount" min={0} max={1} step={0.01} />
      <NumField section="glitch" field="slices" label="Slices" min={2} max={120} step={1} />
      <NumField section="glitch" field="shift" label="Displacement" min={0} max={0.3} step={0.002} />
      <NumField section="glitch" field="rgb" label="RGB split" min={0} max={2} step={0.01} />
      <NumField section="glitch" field="scanlines" label="Scanlines" min={0} max={1} step={0.01} />
      <NumField section="glitch" field="speed" label="Speed" min={0} max={4} step={0.05} />
    </FieldGroup>
  )
}

export function ChromaticPanel() {
  const mode = useStore((s) => s.settings.chromatic.mode)
  return (
    <FieldGroup>
      <EnumField section="chromatic" field="mode" label="Mode" options={CHROMATIC_OPTIONS} />
      <NumField section="chromatic" field="amount" label="Amount" min={0} max={0.08} step={0.001} />
      {mode === 'linear' ? (
        <NumField section="chromatic" field="angle" label="Angle" min={0} max={360} step={1} unit="°" />
      ) : (
        <>
          <NumField section="chromatic" field="cx" label="Centre X" min={0} max={1} step={0.01} displayScale={100} unit="%" />
          <NumField section="chromatic" field="cy" label="Centre Y" min={0} max={1} step={0.01} displayScale={100} unit="%" />
        </>
      )}
      <BoolField section="chromatic" field="spectral" label="Smooth spectral fringe" />
    </FieldGroup>
  )
}

export function GlowPanel() {
  return (
    <FieldGroup>
      <NumField section="glow" field="intensity" label="Intensity" min={0} max={3} step={0.01} />
      <NumField section="glow" field="threshold" label="Threshold" min={0} max={1} step={0.01} />
      <NumField section="glow" field="softness" label="Threshold softness" min={0} max={1} step={0.01} />
      <NumField section="glow" field="radius" label="Spread" min={0} max={1} step={0.01} />
      <HexField section="glow" field="tint" label="Tint" />
      <EnumField section="glow" field="blend" label="Blend" options={GLOW_BLEND_OPTIONS} />
    </FieldGroup>
  )
}

export function VignettePanel() {
  return (
    <FieldGroup>
      <NumField section="vignette" field="intensity" label="Intensity" min={0} max={1} step={0.01} />
      <NumField section="vignette" field="radius" label="Radius" min={0.2} max={1.6} step={0.01} />
      <NumField section="vignette" field="softness" label="Softness" min={0} max={1} step={0.01} />
      <NumField section="vignette" field="roundness" label="Roundness" min={0} max={1} step={0.01} />
      <NumField section="vignette" field="cx" label="Centre X" min={0} max={1} step={0.01} displayScale={100} unit="%" />
      <NumField section="vignette" field="cy" label="Centre Y" min={0} max={1} step={0.01} displayScale={100} unit="%" />
      <HexField section="vignette" field="hex" label="Colour" />
      <EnumField section="vignette" field="blend" label="Blend" options={VIGNETTE_BLEND_OPTIONS} />
    </FieldGroup>
  )
}

export function HalftonePanel() {
  const mode = useStore((s) => s.settings.halftone.mode)
  return (
    <FieldGroup>
      <EnumField section="halftone" field="mode" label="Mode" options={HALFTONE_MODE_OPTIONS} />
      {mode !== 'cmyk' && <EnumField section="halftone" field="shape" label="Shape" options={HALFTONE_SHAPE_OPTIONS} />}
      <NumField section="halftone" field="size" label="Cell size" min={3} max={60} step={0.5} unit="px" />
      <NumField section="halftone" field="angle" label="Angle" min={0} max={90} step={1} unit="°" />
      <NumField section="halftone" field="contrast" label="Contrast" min={0.2} max={3} step={0.01} />
      <NumField section="halftone" field="mix" label="Mix" min={0} max={1} step={0.01} displayScale={100} unit="%" />
      {mode !== 'cmyk' && <BoolField section="halftone" field="invert" label="Invert dots" />}
      <HexField section="halftone" field="paper" label="Paper" />
      <HexField section="halftone" field="ink" label={mode === 'cmyk' ? 'Black ink' : 'Ink'} />
    </FieldGroup>
  )
}

export function DitherPanel() {
  const mono = useStore((s) => s.settings.dither.mono)
  return (
    <FieldGroup>
      <EnumField section="dither" field="algorithm" label="Algorithm" options={DITHER_OPTIONS} />
      <NumField section="dither" field="levels" label="Levels" min={2} max={16} step={1} />
      <NumField section="dither" field="pixelSize" label="Pixel size" min={1} max={16} step={1} unit="px" />
      <NumField section="dither" field="strength" label="Strength" min={0} max={1} step={0.01} />
      <BoolField section="dither" field="mono" label="Two-colour palette" />
      {mono && (
        <>
          <HexField section="dither" field="shadow" label="Shadow" />
          <HexField section="dither" field="highlight" label="Highlight" />
        </>
      )}
    </FieldGroup>
  )
}

export function GrainPanel() {
  return (
    <FieldGroup>
      <NumField section="grain" field="amount" label="Amount" min={0} max={0.5} step={0.005} />
      <NumField section="grain" field="size" label="Size" min={1} max={8} step={0.5} unit="px" />
      <BoolField section="grain" field="mono" label="Monochrome" />
    </FieldGroup>
  )
}
