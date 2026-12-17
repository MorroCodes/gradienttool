export const SHAPES = ['radial', 'linear', 'conic', 'reflected', 'diamond'] as const
export type Shape = (typeof SHAPES)[number]

export const BLEND_MODES = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'soft-light',
  'hard-light',
  'difference',
  'exclusion',
  'add',
] as const
export type BlendMode = (typeof BLEND_MODES)[number]

export const BLEND_SPACES = ['srgb', 'linear', 'oklab'] as const
export type BlendSpace = (typeof BLEND_SPACES)[number]

export interface ColorLayer {
  id: string
  visible: boolean
  hex: string
  shape: Shape
  /** Position as a fraction of the artboard (0,0 = top-left). */
  x: number
  y: number
  /** Radius / half-length as a fraction of the artboard height. */
  size: number
  feather: number
  opacity: number
  blend: BlendMode
  /** Stretch for radial and diamond shapes (width / height). */
  aspect: number
  /** Degrees. Rotation for radial/diamond, direction for linear/reflected, start for conic. */
  angle: number
  /** Conic arc length in degrees. */
  sweep: number
}

export const WARP2D_TYPES = ['noise', 'liquid', 'sine', 'swirl'] as const
export type Warp2DType = (typeof WARP2D_TYPES)[number]

export interface Warp2D {
  enabled: boolean
  type: Warp2DType
  amount: number
  scale: number
  speed: number
  octaves: number
}

export interface Warp3D {
  enabled: boolean
  rotateX: number
  rotateY: number
  rotateZ: number
  perspective: number
  zoom: number
  displace: number
  scale: number
  speed: number
  shade: number
  lightAngle: number
  lightHeight: number
  fresnel: number
}

/** Radial lens distortion: positive amounts bulge the image like a barrel, negative ones pinch it like a pincushion. */
export interface Lens {
  enabled: boolean
  /** -1 (strongest pincushion) .. 1 (strongest barrel). The effect grows with the square of this. */
  amount: number
  /** Extra magnification on top of the automatic fill that keeps the frame covered. */
  zoom: number
  /** On: the frame stays covered (a barrel is scaled up to fill it). Off: the area outside the image is left empty, which turns a barrel into a globe. */
  repeat: boolean
  /** Optical centre as a fraction of the artboard. */
  cx: number
  cy: number
}

export const FLUTE_PROFILES = ['round', 'wavy', 'triangle'] as const
export type FluteProfile = (typeof FLUTE_PROFILES)[number]

export interface FlutedGlass {
  enabled: boolean
  count: number
  angle: number
  strength: number
  profile: FluteProfile
  frost: number
  highlight: number
  gap: number
}

export interface Glitch {
  enabled: boolean
  amount: number
  slices: number
  shift: number
  rgb: number
  scanlines: number
  speed: number
}

export const CHROMATIC_MODES = ['radial', 'linear'] as const
export type ChromaticMode = (typeof CHROMATIC_MODES)[number]

export interface Chromatic {
  enabled: boolean
  mode: ChromaticMode
  amount: number
  angle: number
  cx: number
  cy: number
  spectral: boolean
}

export const GLOW_BLENDS = ['add', 'screen'] as const
export type GlowBlend = (typeof GLOW_BLENDS)[number]

export interface Glow {
  enabled: boolean
  intensity: number
  threshold: number
  radius: number
  softness: number
  tint: string
  blend: GlowBlend
}

export const VIGNETTE_BLENDS = ['multiply', 'normal'] as const
export type VignetteBlend = (typeof VIGNETTE_BLENDS)[number]

export interface Vignette {
  enabled: boolean
  intensity: number
  radius: number
  softness: number
  roundness: number
  cx: number
  cy: number
  hex: string
  blend: VignetteBlend
}

export const HALFTONE_MODES = ['mono', 'color', 'cmyk'] as const
export type HalftoneMode = (typeof HALFTONE_MODES)[number]
export const HALFTONE_SHAPES = ['circle', 'square', 'line'] as const
export type HalftoneShape = (typeof HALFTONE_SHAPES)[number]

export interface Halftone {
  enabled: boolean
  mode: HalftoneMode
  shape: HalftoneShape
  /** Cell size in px on a 1000px tall artboard. */
  size: number
  angle: number
  contrast: number
  mix: number
  invert: boolean
  ink: string
  paper: string
}

export const DITHER_ALGORITHMS = ['bayer2', 'bayer4', 'bayer8', 'blue', 'noise'] as const
export type DitherAlgorithm = (typeof DITHER_ALGORITHMS)[number]

export interface Dither {
  enabled: boolean
  algorithm: DitherAlgorithm
  levels: number
  /** Cell size in px on a 1000px tall artboard. */
  pixelSize: number
  mono: boolean
  shadow: string
  highlight: string
  strength: number
}

export interface Grain {
  enabled: boolean
  amount: number
  size: number
  mono: boolean
}

export const EFFECT_TYPES = ['warp2d', 'warp3d', 'lens', 'fluted', 'glitch', 'chromatic', 'glow', 'vignette', 'halftone', 'dither', 'grain'] as const
export type EffectType = (typeof EFFECT_TYPES)[number]

export interface EffectParams {
  warp2d: Warp2D
  warp3d: Warp3D
  lens: Lens
  fluted: FlutedGlass
  glitch: Glitch
  chromatic: Chromatic
  glow: Glow
  vignette: Vignette
  halftone: Halftone
  dither: Dither
  grain: Grain
}

/** One entry of the effect stack. The same type may appear any number of times. */
export type Effect<T extends EffectType = EffectType> = { [K in T]: { id: string; kind: K } & EffectParams[K] }[T]

export interface Settings {
  version: 2
  width: number
  height: number
  background: { hex: string; transparent: boolean }
  blendSpace: BlendSpace
  seed: number
  layers: ColorLayer[]
  /** Applied in order, first entry nearest the gradient. */
  effects: Effect[]
  /** Master switch: when on, no effect is applied (preview, export and SVG alike), but each keeps its own `enabled` flag. */
  effectsHidden: boolean
}

export const MIN_SIZE = 64
export const MAX_SIZE = 8192
export const MAX_PIXELS = 36_000_000

export const PREVIEW_QUALITIES = ['low', 'medium', 'high', 'extreme'] as const
export type PreviewQuality = (typeof PREVIEW_QUALITIES)[number]

/** Formats of the main download. SVG is deliberately not one of them: it is an approximation with its own button. */
export const RASTER_FORMATS = ['png', 'jpeg', 'webp', 'avif'] as const
export type RasterFormat = (typeof RASTER_FORMATS)[number]
export const SVG_MODES = ['native', 'embedded'] as const
export type SvgMode = (typeof SVG_MODES)[number]

export interface ExportPrefs {
  format: RasterFormat
  /** 0..1, used by the lossy formats (JPEG, WebP, AVIF). */
  quality: number
  /** Raster output scale, also used by the embedded-image SVG. */
  scale: number
  svgMode: SvgMode
}
