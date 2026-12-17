import type { Easing } from './types'

const OUT_BOUNCE = (x: number): number => {
  const n = 7.5625
  const d = 2.75
  if (x < 1 / d) return n * x * x
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375
  return n * (x -= 2.625 / d) * x + 0.984375
}

const ELASTIC_PERIOD = (2 * Math.PI) / 3

const CURVES: Record<Easing, (x: number) => number> = {
  linear: (x) => x,
  'ease-in': (x) => x * x * x,
  'ease-out': (x) => 1 - (1 - x) ** 3,
  'ease-in-out': (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2),
  circ: (x) => (x < 0.5 ? (1 - Math.sqrt(1 - (2 * x) ** 2)) / 2 : (Math.sqrt(1 - (-2 * x + 2) ** 2) + 1) / 2),
  bounce: OUT_BOUNCE,
  elastic: (x) => 2 ** (-10 * x) * Math.sin((x * 10 - 0.75) * ELASTIC_PERIOD) + 1,
}

/** Maps progress through a segment (0..1) to how far the value has travelled. 0 and 1 map to exactly 0 and 1; bounce and elastic overshoot in between. */
export function ease(name: Easing, x: number): number {
  if (!(x > 0)) return 0
  if (x >= 1) return 1
  return CURVES[name](x)
}

export const EASING_LABELS: Record<Easing, string> = {
  linear: 'Linear',
  'ease-in': 'Ease in',
  'ease-out': 'Ease out',
  'ease-in-out': 'Ease in-out',
  circ: 'Circ',
  bounce: 'Bounce',
  elastic: 'Elastic',
}
