import { enabledEffects } from '@/state/effects'
import type { Effect, EffectType, Settings } from '@/state/types'
import type { N } from './tsl'

export interface FrameInfo {
  width: number
  height: number
  aspect: number
  time: number
}

export type Updater = (settings: Settings, frame: FrameInfo) => void

/**
 * Looks up the effect a pass belongs to. Passes are bound to a *position* among the enabled
 * effects rather than an id, so reordering two effects of the same type needs no shader rebuild.
 */
export type EffectGetter<T extends EffectType> = (settings: Settings) => Effect<T> | undefined

export interface PassModule {
  node: N
  update: Updater
}

export const effectAt =
  <T extends EffectType>(index: number): EffectGetter<T> =>
  (s) =>
    enabledEffects(s)[index] as unknown as Effect<T> | undefined
