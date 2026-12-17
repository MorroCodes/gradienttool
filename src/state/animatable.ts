import type { EffectType } from './types'

const HEX = /^#[0-9a-f]{6}$/i

export const isHexValue = (v: unknown): v is string => typeof v === 'string' && HEX.test(v)

/** Numbers and `#rrggbb` colours can be animated; enums, switches and ids can't. */
export const isAnimatableValue = (v: unknown): v is number | string => (typeof v === 'number' && Number.isFinite(v)) || isHexValue(v)

/** `text` and `font` are strings that may look like a colour ("#abcdef"), so they are named here rather than detected. */
const IDENTITY_FIELDS = new Set(['id', 'kind', 'text', 'font'])

export const isAnimatableField = (field: string, value: unknown): boolean => !IDENTITY_FIELDS.has(field) && isAnimatableValue(value)

/**
 * Animated values may never reach these: below them the shader's structure changes, and a rebuild
 * in the middle of playback would stutter. Frost switches a nine-tap blur on at any value above 0,
 * so while it is animated it never drops to 0 (0.001 of a flute's blur is invisible). The keys keep
 * whatever the user typed; the floor is applied when the animation is evaluated.
 */
const FLOORS: Partial<Record<EffectType, Record<string, number>>> = {
  fluted: { frost: 0.001 },
}

export const trackFloor = (owner: 'layer' | 'effect', kind: string | undefined, field: string): number | undefined =>
  owner === 'effect' && kind ? FLOORS[kind as EffectType]?.[field] : undefined
