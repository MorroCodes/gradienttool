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
  /** Where the warp is in its cycle; animate it to make the warp flow. */
  phase: number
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
  /** Where the surface waves are in their cycle; animate it to make them flow. */
  phase: number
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
  /** Whole steps reshuffle which slices glitch; animate it to make the glitch flicker. */
  shuffle: number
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

export const TEXT_ALIGNS = ['left', 'center', 'right'] as const
export type TextAlign = (typeof TEXT_ALIGNS)[number]

/** Limits for the text of an untrusted document. */
export const MAX_TEXT_LENGTH = 500
export const MAX_TEXT_LINES = 12
export const MAX_FONT_NAME_LENGTH = 120

/** Text drawn over the image made so far. Effects below it in the stack get the text too (a warp placed after it bends it). */
export interface TextEffect {
  enabled: boolean
  text: string
  /** Name of a font face (see `src/fonts`): a bundled one, a system family, an uploaded file or an installed font. */
  font: string
  hex: string
  /** Which edge of the text sits at `x`: the left edge, the middle or the right edge. */
  align: TextAlign
  /** Font size in px on a 1000px tall artboard. */
  size: number
  /** Extra space between letters, in em. */
  letterSpacing: number
  /** Distance between baselines as a multiple of the font size. */
  lineHeight: number
  /** Anchor as a fraction of the artboard (0,0 = top-left); the text block is centred vertically on `y`. */
  x: number
  y: number
  opacity: number
  blend: BlendMode
}

export const EFFECT_TYPES = ['warp2d', 'warp3d', 'lens', 'fluted', 'glitch', 'chromatic', 'glow', 'vignette', 'halftone', 'dither', 'grain', 'text'] as const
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
  text: TextEffect
}

/** One entry of the effect stack. The same type may appear any number of times. */
export type Effect<T extends EffectType = EffectType> = { [K in T]: { id: string; kind: K } & EffectParams[K] }[T]

export const EASINGS = ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'circ', 'bounce', 'elastic'] as const
export type Easing = (typeof EASINGS)[number]

/** The property a track animates: one field of a colour layer or of an effect. */
export interface TrackTarget {
  owner: 'layer' | 'effect'
  id: string
  field: string
}

/** Slider range a numeric track was armed from; it keeps bounce and elastic overshoot inside what the slider allows. */
export interface TrackRange {
  min: number
  max: number
  step: number
}

export interface Keyframe {
  /** Seconds, to the millisecond. May lie past `Timeline.duration` (such keys are kept, just not reached). */
  t: number
  /** A number, or a `#rrggbb` colour for colour fields. */
  value: number | string
  /** Shapes the segment that starts at this key; unused on the last key. */
  ease: Easing
}

/** One animated property. While a track exists, the static value in the layer or effect is ignored. */
export interface Track {
  id: string
  target: TrackTarget
  range?: TrackRange
  /** What the control was called when the clock was clicked ("Flow", "Position X"), so the timeline can name the row. */
  label?: string
  /** Sorted by `t`, one key per time. */
  keys: Keyframe[]
}

export interface Timeline {
  /** Seconds. */
  duration: number
  /** Frames per second: what the step buttons and arrow keys move by, and, later, the rate of an exported video. */
  fps: number
  tracks: Track[]
}

export const DEFAULT_DURATION = 10
export const MIN_DURATION = 1
export const MAX_DURATION = 120
export const DEFAULT_FPS = 30
export const MIN_FPS = 1
export const MAX_FPS = 120
/** What the first key of a track gets; later keys carry on with the easing of the key before them (see `easeForNewKey`). */
export const DEFAULT_EASING: Easing = 'linear'
/** Limits for untrusted documents (imports and share links). */
export const MAX_TRACKS = 256
export const MAX_KEYS_PER_TRACK = 512
export const MAX_LABEL_LENGTH = 40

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
  /** Keyframed properties. Read only through `resolveSettings`, which turns (settings, time) into plain values. */
  timeline: Timeline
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

/** How many snap points per second the timeline offers. */
export const SNAP_RATES = [1, 2, 4, 5, 10, 20] as const

/** Whether scrubbing, dragging keyframes and adding them by double-click land on a grid. A preference, not part of the document. */
export interface SnapPrefs {
  enabled: boolean
  perSecond: number
}

export const DEFAULT_SNAP: SnapPrefs = { enabled: true, perSecond: 10 }

/** Animated exports: two kinds of video, and GIF. */
export const MOTION_FORMATS = ['mp4', 'webm', 'gif'] as const
export type MotionFormat = (typeof MOTION_FORMATS)[number]
/** Output size relative to the document, per kind. GIFs are small because they grow quickly. */
export const VIDEO_SCALES = [0.5, 1, 2] as const
export const GIF_SCALES = [0.25, 0.5, 1] as const
/** GIF frame rates. A GIF times frames in hundredths of a second, so these are approximated (see `gifDelays`). */
export const GIF_FPS = [10, 12, 15, 20, 25, 30] as const

export interface MotionPrefs {
  format: MotionFormat
  /** 0.1..1, how much bitrate a video gets (see `bitrateFor`). */
  quality: number
  videoScale: number
  gifScale: number
  gifFps: number
  /** Ordered dithering, which hides the banding a 256-colour palette makes of a smooth gradient. */
  gifDither: boolean
}

export const DEFAULT_MOTION: MotionPrefs = { format: 'mp4', quality: 0.8, videoScale: 1, gifScale: 0.5, gifFps: 15, gifDither: true }

export interface ExportPrefs {
  format: RasterFormat
  /** 0..1, used by the lossy formats (JPEG, WebP, AVIF). */
  quality: number
  /** Raster output scale, also used by the embedded-image SVG. */
  scale: number
  svgMode: SvgMode
  motion: MotionPrefs
}
