import { makeEffect, makeLayer } from './defaults'
import type { BlendMode, ColorLayer, Effect, Settings, Shape } from './types'

const hslToHex = (h: number, s: number, l: number): string => {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${f(0)}${f(8)}${f(4)}`
}

/** Small seedable PRNG so a randomise result is reproducible from its seed. */
export const mulberry32 = (seed: number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const SHAPES_WEIGHTED: Shape[] = ['radial', 'radial', 'radial', 'radial', 'diamond', 'linear', 'reflected', 'conic']
const BLENDS_WEIGHTED: BlendMode[] = ['normal', 'normal', 'normal', 'screen', 'screen', 'overlay', 'soft-light', 'add']

/** Gives the first 2D warp new strength and scale, or adds one when the stack has none. */
function randomizeWarp(effects: Effect[], amount: number, scale: number): Effect[] {
  const idx = effects.findIndex((e) => e.kind === 'warp2d')
  if (idx < 0) return [makeEffect('warp2d', { amount, scale }), ...effects]
  return effects.map((e, i) => (i === idx ? { ...e, enabled: true, amount, scale } : e) as Effect)
}

/** New palette and composition; effects and canvas size are left alone. */
export function randomizeComposition(current: Settings, seed: number): Partial<Settings> {
  const rand = mulberry32(seed)
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)]
  const count = 3 + Math.floor(rand() * 3)
  const baseHue = rand() * 360
  // Harmonies: analogous, triadic, split-complementary.
  const spreads = [
    [0, 30, 60, 90, 20],
    [0, 120, 240, 60, 180],
    [0, 150, 210, 30, 180],
  ]
  const spread = pick(spreads)

  const layers: ColorLayer[] = Array.from({ length: count }, (_, i) => {
    const hue = (baseHue + spread[i % spread.length] + (rand() - 0.5) * 16 + 360) % 360
    const shape = i === 0 ? 'radial' : pick(SHAPES_WEIGHTED)
    return makeLayer({
      hex: hslToHex(hue, 0.75 + rand() * 0.25, 0.5 + rand() * 0.12),
      shape,
      x: 0.1 + rand() * 0.8,
      y: 0.1 + rand() * 0.8,
      size: 0.35 + rand() * 0.5,
      feather: 0.75 + rand() * 0.25,
      opacity: i === 0 ? 1 : 0.75 + rand() * 0.25,
      blend: i === 0 ? 'normal' : pick(BLENDS_WEIGHTED),
      aspect: 0.7 + rand() * 1.1,
      angle: Math.round((rand() - 0.5) * 180),
      sweep: shape === 'conic' ? 120 + rand() * 240 : 360,
    })
  })

  const bgHue = (baseHue + 200 + rand() * 60) % 360
  return {
    layers,
    background: { hex: hslToHex(bgHue, 0.55, 0.07 + rand() * 0.05), transparent: current.background.transparent },
    seed: Math.floor(rand() * 100),
    effects: randomizeWarp(current.effects, 0.08 + rand() * 0.14, 0.8 + rand() * 1.6),
  }
}
