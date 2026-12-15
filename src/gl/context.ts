import { Vector2 } from 'three/webgpu'
import { float, hash, mx_noise_float, uniform, vec2, clamp, type N } from './tsl'

export interface Ctx {
  /** Render size in pixels. */
  res: N
  aspect: N
  time: N
  seed: N
  /** Render height divided by 1000: converts "reference pixels" to real pixels. */
  unit: N
}

export const createCtx = (): Ctx => ({
  res: uniform(new Vector2(1, 1)),
  aspect: uniform(1),
  time: uniform(0),
  seed: uniform(0),
  unit: uniform(1),
})

/** Aspect-corrected coordinates: y is up and spans [-0.5, 0.5], x spans [-aspect/2, aspect/2]. */
export const posFromUv = (ctx: Ctx, uvNode: N): N => vec2(uvNode.x.sub(0.5).mul(ctx.aspect), uvNode.y.oneMinus().sub(0.5))

export const uvFromPos = (ctx: Ctx, p: N): N => vec2(p.x.div(ctx.aspect).add(0.5), p.y.negate().add(0.5))

/** Offsets a position-space vector into UV space. */
export const uvDeltaFromPos = (ctx: Ctx, d: N): N => vec2(d.x.div(ctx.aspect), d.y.negate())

export const noise3 = (p: N): N => mx_noise_float(p)

/** Fractal noise of up to four octaves; `octaves` may be fractional to fade the last octave in. */
export function fbm(p: N, octaves: N): N {
  let sum: N = float(0)
  let norm: N = float(0)
  let amp = 0.5
  let freq = 1
  for (let i = 0; i < 4; i++) {
    const w = clamp(octaves.sub(i), 0, 1).mul(amp)
    sum = sum.add(noise3(p.mul(freq)).mul(w))
    norm = norm.add(w)
    amp *= 0.5
    freq *= 2.03
  }
  return sum.div(norm.max(1e-4))
}

/** Integer hash of two non-negative cell coordinates plus a seed, in [0, 1). */
export const hash2 = (x: N, y: N, seed: N): N => hash(x.toUint().add(y.toUint().mul(65537)).add(seed.toUint().mul(2246822519)))

export const rotate2 = (p: N, angle: N): N => {
  const c = angle.cos()
  const s = angle.sin()
  return vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)))
}
