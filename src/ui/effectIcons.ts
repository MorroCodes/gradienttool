import {
  ApertureIcon,
  BoxIcon,
  CircleDotIcon,
  Columns3Icon,
  GripIcon,
  Grid2x2Icon,
  LayersIcon,
  SunIcon,
  TypeIcon,
  WavesIcon,
  WheatIcon,
  ZapIcon,
  type LucideIcon,
} from 'lucide-react'
import type { EffectType } from '@/state/types'

/** Exhaustive on purpose: a new effect kind fails the type check until it has an icon. */
export const EFFECT_ICONS: Record<EffectType, LucideIcon> = {
  warp2d: WavesIcon,
  warp3d: BoxIcon,
  lens: ApertureIcon,
  fluted: Columns3Icon,
  glitch: ZapIcon,
  chromatic: LayersIcon,
  glow: SunIcon,
  vignette: CircleDotIcon,
  halftone: GripIcon,
  dither: Grid2x2Icon,
  grain: WheatIcon,
  text: TypeIcon,
}
