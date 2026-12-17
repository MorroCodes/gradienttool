import type { Effect, EffectType, Settings } from './types'

/** The effects that are actually applied: enabled ones, unless the whole stack is hidden. */
export const enabledEffects = (s: Pick<Settings, 'effects'> & { effectsHidden?: boolean }): Effect[] => (s.effectsHidden ? [] : s.effects.filter((e) => e.enabled))

/**
 * Effects that only move coordinates. At the very top of the stack they are evaluated inside the
 * gradient shader (exact, no resampling); anywhere else they resample the image made so far.
 */
export const COORDINATE_KINDS: readonly EffectType[] = ['warp2d', 'warp3d', 'lens']

export const EFFECT_LABELS: Record<EffectType, string> = {
  warp2d: 'Warp 2D',
  warp3d: 'Warp 3D',
  lens: 'Lens distortion',
  fluted: 'Fluted glass',
  glitch: 'Glitch',
  chromatic: 'Chromatic aberration',
  glow: 'Glow',
  vignette: 'Vignette',
  halftone: 'Halftone',
  dither: 'Dithering',
  grain: 'Grain',
  text: 'Text',
}

/** One short line per effect, shown in the desktop Add effect modal. Exhaustive like the labels. */
export const EFFECT_DESCRIPTIONS: Record<EffectType, string> = {
  warp2d: 'Liquid, noise, wave or swirl distortion',
  warp3d: 'Tilt, perspective and a lit wavy surface',
  lens: 'Barrel or pincushion bulge, globe look',
  fluted: 'Ribbed glass that splits the image',
  glitch: 'Shifted slices, RGB split and scanlines',
  chromatic: 'Splits colour channels at the edges',
  glow: 'A soft bloom around bright areas',
  vignette: 'Darkens or tints the edges',
  halftone: 'Mono, colour or CMYK print dots',
  dither: 'Retro limited-colour pixel patterns',
  grain: 'Film-like noise texture',
  text: 'Type over the image, any font',
}

/** Display names for a stack; repeated types get a counter ("Glow", "Glow 2"). */
export function effectNames(effects: readonly Pick<Effect, 'kind'>[]): string[] {
  const total: Partial<Record<EffectType, number>> = {}
  for (const e of effects) total[e.kind] = (total[e.kind] ?? 0) + 1
  const seen: Partial<Record<EffectType, number>> = {}
  return effects.map((e) => {
    seen[e.kind] = (seen[e.kind] ?? 0) + 1
    return total[e.kind]! > 1 ? `${EFFECT_LABELS[e.kind]} ${seen[e.kind]}` : EFFECT_LABELS[e.kind]
  })
}

/** Where an item dragged from `from` ends up when dropped before or after the item at `target`. */
export function dropIndex(from: number, target: number, position: 'before' | 'after'): number {
  const insertAt = position === 'before' ? target : target + 1
  return from < insertAt ? insertAt - 1 : insertAt
}
