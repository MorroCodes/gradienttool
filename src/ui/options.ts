import type {
  BlendMode,
  BlendSpace,
  ChromaticMode,
  DitherAlgorithm,
  FluteProfile,
  GlowBlend,
  HalftoneMode,
  HalftoneShape,
  PreviewQuality,
  Shape,
  VignetteBlend,
  Warp2DType,
} from '@/state/types'
import type { Option } from './bound'

export const SHAPE_OPTIONS: Option<Shape>[] = [
  { value: 'radial', label: 'Radial' },
  { value: 'linear', label: 'Linear' },
  { value: 'conic', label: 'Conic' },
  { value: 'reflected', label: 'Reflected' },
  { value: 'diamond', label: 'Diamond' },
]

export const BLEND_OPTIONS: Option<BlendMode>[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
  { value: 'color-dodge', label: 'Color dodge' },
  { value: 'color-burn', label: 'Color burn' },
  { value: 'soft-light', label: 'Soft light' },
  { value: 'hard-light', label: 'Hard light' },
  { value: 'difference', label: 'Difference' },
  { value: 'exclusion', label: 'Exclusion' },
  { value: 'add', label: 'Add (plus lighter)' },
]

export const BLEND_SPACE_OPTIONS: Option<BlendSpace>[] = [
  { value: 'oklab', label: 'OKLab (smooth)' },
  { value: 'srgb', label: 'sRGB' },
  { value: 'linear', label: 'Linear light' },
]

export const WARP2D_OPTIONS: Option<Warp2DType>[] = [
  { value: 'liquid', label: 'Liquid' },
  { value: 'noise', label: 'Noise' },
  { value: 'sine', label: 'Waves' },
  { value: 'swirl', label: 'Swirl' },
]

export const FLUTE_OPTIONS: Option<FluteProfile>[] = [
  { value: 'round', label: 'Round' },
  { value: 'wavy', label: 'Wavy' },
  { value: 'triangle', label: 'Prism' },
]

export const CHROMATIC_OPTIONS: Option<ChromaticMode>[] = [
  { value: 'radial', label: 'Radial' },
  { value: 'linear', label: 'Linear' },
]

export const GLOW_BLEND_OPTIONS: Option<GlowBlend>[] = [
  { value: 'add', label: 'Add' },
  { value: 'screen', label: 'Screen' },
]

export const VIGNETTE_BLEND_OPTIONS: Option<VignetteBlend>[] = [
  { value: 'multiply', label: 'Multiply' },
  { value: 'normal', label: 'Normal' },
]

export const HALFTONE_MODE_OPTIONS: Option<HalftoneMode>[] = [
  { value: 'mono', label: 'Mono' },
  { value: 'color', label: 'Colour dots' },
  { value: 'cmyk', label: 'CMYK' },
]

export const HALFTONE_SHAPE_OPTIONS: Option<HalftoneShape>[] = [
  { value: 'circle', label: 'Circle' },
  { value: 'square', label: 'Square' },
  { value: 'line', label: 'Line' },
]

export const DITHER_OPTIONS: Option<DitherAlgorithm>[] = [
  { value: 'bayer2', label: 'Bayer 2×2' },
  { value: 'bayer4', label: 'Bayer 4×4' },
  { value: 'bayer8', label: 'Bayer 8×8' },
  { value: 'blue', label: 'Blue noise' },
  { value: 'noise', label: 'White noise' },
]

export const QUALITY_OPTIONS: Option<PreviewQuality | 'auto'>[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'extreme', label: 'Extreme' },
]
