import { Vector2, Vector4 } from 'three/webgpu'
import { hexToLinear } from '../color'
import { posFromUv, uvFromPos, type Ctx } from '../context'
import { Fn, abs, dot, float, fwidth, max, min, mix, pow, saturate, uniform, uv, type N } from '../tsl'
import { lensParams } from '../lens'
import type { Lens, Settings } from '@/state/types'
import type { EffectGetter, PassModule } from '../types'

export interface LensModule {
  /**
   * Maps an output position to the position the source is sampled at. `cover` is 1 where that position is
   * inside the frame and 0 outside, with a one-pixel antialiased edge; it is 1 everywhere unless `repeat` is off.
   */
  apply: (p: N) => { p: N; cover: N }
  /** What shows where `cover` is 0: the document background, premultiplied, in linear colour. */
  outside: N
  setParams: (lens: Lens, aspect: number, background: Settings['background']) => void
}

export function createLens(ctx: Ctx): LensModule {
  const centre = uniform(new Vector2())
  const strength = uniform(0)
  const exponent = uniform(0.5)
  const invR2 = uniform(1)
  const scale = uniform(1)
  const clip = uniform(0)
  const outside = uniform(new Vector4())

  const apply = (p: N) => {
    const d = p.sub(centre)
    const r2 = dot(d, d).mul(invR2)
    const q = centre.add(d.mul(pow(strength.mul(r2).add(1), exponent).mul(scale)))
    const margin = min(ctx.aspect.mul(0.5).sub(abs(q.x)), float(0.5).sub(abs(q.y)))
    const inside = saturate(margin.div(max(fwidth(margin), 1e-6)).add(0.5))
    return { p: q, cover: mix(float(1), inside, clip) }
  }

  const setParams = (lens: Lens, aspect: number, background: Settings['background']) => {
    const q = lensParams(lens, aspect)
    centre.value.set(q.centre[0], q.centre[1])
    strength.value = q.strength
    exponent.value = q.exponent
    invR2.value = q.invR2
    scale.value = q.scale
    clip.value = q.clip ? 1 : 0
    const a = background.transparent ? 0 : 1
    const [r, g, b] = hexToLinear(background.hex)
    outside.value.set(r * a, g * a, b * a, a)
  }
  return { apply, outside, setParams }
}

/**
 * The lens as a post-process, for when it isn't at the top of the stack: it resamples the image so far.
 * A lens at the top is folded into the gradient shader instead (see createBasePass).
 */
export function createLensPass(ctx: Ctx, src: N, get: EffectGetter<'lens'>): PassModule {
  const lens = createLens(ctx)
  const node = Fn(() => {
    const { p, cover } = lens.apply(posFromUv(ctx, uv()))
    return mix(lens.outside, src.sample(uvFromPos(ctx, p)), cover)
  })()
  return {
    node,
    update: (s, f) => {
      const e = get(s)
      if (e) lens.setParams(e, f.aspect, s.background)
    },
  }
}
