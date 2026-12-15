import type { Lens } from '@/state/types'

/**
 * Radial lens distortion: `sample = centre + d · (1 + a·r²)^e · scale`, where `d` is the output
 * position relative to the optical centre and `r` its distance normalised so that the farthest
 * corner of the frame is at r = 1. Everything here is in the aspect-corrected, y-up "shader
 * position" space (see gl/context.ts).
 *
 * e = +½ is a barrel (magnification falls off towards the edges), e = -½ a pincushion (it grows).
 * Unlike the classic `1 + k·r²` polynomial, `r·(1 + a·r²)^±½` is increasing for every `a ≥ 0`, so the
 * image never folds over itself however strong the lens is set.
 */
export interface LensParams {
  centre: [number, number]
  /** `a`: strength of the radial term, ≥ 0. */
  strength: number
  /** +0.5 for a barrel, -0.5 for a pincushion. */
  exponent: number
  /** 1 / (distance from the centre to the farthest frame corner)². */
  invR2: number
  /** Combined automatic fill and user zoom, applied to the sampling offset. */
  scale: number
  /** True when everything that samples outside the frame must be left empty. */
  clip: boolean
}

/** `a` at |amount| = 1: the far corner is sampled at √(1 + a) = 3.2× its distance (barrel) or 1/3.2 (pincushion). */
export const DISTORTION_GAIN = 9

export function lensParams(lens: Pick<Lens, 'amount' | 'zoom' | 'cx' | 'cy' | 'repeat'>, aspect: number): LensParams {
  const centre: [number, number] = [(lens.cx - 0.5) * aspect, 0.5 - lens.cy]
  const dx = aspect / 2 + Math.abs(centre[0])
  const dy = 0.5 + Math.abs(centre[1])
  // Imported documents are not range-checked.
  const amount = Math.min(1, Math.max(-1, lens.amount))
  const strength = DISTORTION_GAIN * amount * amount
  const barrel = amount > 0
  // A barrel samples beyond the frame at the edges; dividing by its far-corner factor is exactly enough to keep the
  // frame covered. A pincushion only samples closer to the centre, so it never needs a fill. With `repeat` off there is
  // no fill at all: the image keeps its whole frame and the surroundings stay empty.
  const fill = barrel && lens.repeat ? Math.sqrt(1 + strength) : 1
  return {
    centre,
    strength,
    exponent: barrel ? 0.5 : -0.5,
    invR2: 1 / (dx * dx + dy * dy),
    scale: 1 / (fill * Math.max(lens.zoom, 1e-3)),
    clip: !lens.repeat,
  }
}

/** Where the source is sampled for output position `p`. The shader (nodes/lens.ts) does the same arithmetic. */
export function lensSample(p: [number, number], { centre, strength, exponent, invR2, scale }: LensParams): [number, number] {
  const dx = p[0] - centre[0]
  const dy = p[1] - centre[1]
  const f = Math.pow(1 + strength * (dx * dx + dy * dy) * invR2, exponent) * scale
  return [centre[0] + dx * f, centre[1] + dy * f]
}

/** Distance from `q` to the nearest frame edge: positive inside the frame, negative outside. */
export const frameMargin = (q: [number, number], aspect: number): number => Math.min(aspect / 2 - Math.abs(q[0]), 0.5 - Math.abs(q[1]))
