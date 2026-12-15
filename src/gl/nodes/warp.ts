import { Euler, Vector3 } from 'three/webgpu'
import type { Warp2D, Warp3D } from '@/state/types'
import { fbm, noise3, posFromUv, rotate2, uvFromPos, type Ctx } from '../context'
import { Fn, clamp, dot, float, length, max, normalize, pow, reflect, select, smoothstep, uniform, uv, vec2, vec3, vec4, type N } from '../tsl'
import type { EffectGetter, PassModule } from '../types'

const rad = (d: number) => (d * Math.PI) / 180

export interface Warp2DModule {
  apply: (p: N) => N
  setParams: (w: Warp2D) => void
}

export function createWarp2D(ctx: Ctx, type: Warp2D['type']): Warp2DModule {
  const amount = uniform(0)
  const scale = uniform(1)
  const speed = uniform(0)
  const octaves = uniform(1)
  const phase = ctx.time.mul(speed)
  const seedA = ctx.seed.mul(1.37)
  const seedB = ctx.seed.mul(2.11)

  const apply = (p: N): N => {
    switch (type) {
      case 'noise': {
        const q = p.mul(scale).add(vec2(seedA, seedB))
        const n1 = fbm(vec3(q, phase), octaves)
        const n2 = fbm(vec3(q.add(vec2(5.2, 1.3)), phase.add(3.7)), octaves)
        return p.add(vec2(n1, n2).mul(amount))
      }
      case 'liquid': {
        let q: N = p
        for (let i = 0; i < 4; i++) {
          const w = clamp(octaves.sub(i), 0, 1).div(1 + i * 0.55)
          const k = scale.mul(1.7 + i * 0.8)
          const d = vec2(
            q.y.mul(k).add(phase).add(seedA.add(i * 1.7)).sin(),
            q.x.mul(k.mul(0.9)).sub(phase.mul(0.8)).add(seedB.add(i * 2.3)).cos(),
          )
          q = q.add(d.mul(amount.mul(w)))
        }
        return q
      }
      case 'sine': {
        const f = scale.mul(3.2)
        const dx = p.y.mul(f).add(phase).add(seedA).sin().add(p.y.mul(f.mul(2.1)).sub(phase.mul(1.3)).add(seedB).sin().mul(0.5))
        const dy = p.x.mul(f.mul(0.8)).add(phase.mul(0.7)).add(seedB).sin().add(p.x.mul(f.mul(1.9)).add(seedA).sin().mul(0.4))
        return p.add(vec2(dx, dy).mul(amount.mul(0.5)))
      }
      case 'swirl': {
        const r = length(p)
        const falloff = smoothstep(0, float(0.9).div(scale), r).oneMinus()
        const a = amount.mul(6).mul(falloff).add(phase.sin().mul(0.15).mul(amount))
        return rotate2(p, a)
      }
    }
  }

  const setParams = (w: Warp2D) => {
    amount.value = w.amount
    scale.value = w.scale
    speed.value = w.speed
    octaves.value = w.octaves
  }
  return { apply, setParams }
}

export interface Warp3DResult {
  /** Surface coordinates to evaluate the gradient at. */
  p: N
  /** Multiplier for the premultiplied colour. */
  gain: N
  /** Additive specular, applied as white scaled by alpha. */
  spec: N
}

export interface Warp3DModule {
  apply: (p: N) => Warp3DResult
  setParams: (w: Warp3D) => void
}

export function createWarp3D(ctx: Ctx): Warp3DModule {
  const n = uniform(new Vector3(0, 0, 1))
  const eu = uniform(new Vector3(1, 0, 0))
  const ev = uniform(new Vector3(0, 1, 0))
  const light = uniform(new Vector3(0, 0, 1))
  const camDist = uniform(4)
  const zoom = uniform(1)
  const displace = uniform(0.2)
  const scale = uniform(1.5)
  const speed = uniform(0.2)
  const shade = uniform(0.5)
  const fresnel = uniform(0.3)
  const t = ctx.time.mul(speed).add(ctx.seed.mul(0.61))

  const height = (u: N, v: N): N => {
    const a = noise3(vec3(u.mul(scale), v.mul(scale), t))
    const b = noise3(vec3(u.mul(scale).mul(2.1).add(7.3), v.mul(scale).mul(2.1).add(1.9), t.mul(1.3).add(5.1)))
    return a.add(b.mul(0.5)).mul(displace)
  }

  const apply = (p: N): Warp3DResult => {
    const origin = vec3(0, 0, camDist)
    const dir = normalize(vec3(p.div(camDist), -1))
    const denom = dot(n, dir)
    const den = max(denom.abs(), 0.03).mul(select(denom.greaterThanEqual(0), 1, -1))
    const nDotO = dot(n, origin)

    const locate = (h: N) => {
      const tt = h.sub(nDotO).div(den)
      const x = origin.add(dir.mul(tt))
      return vec2(dot(x, eu).mul(zoom), dot(x, ev).mul(zoom))
    }

    let uvp: N = locate(float(0))
    let h: N = height(uvp.x, uvp.y)
    for (let i = 0; i < 2; i++) {
      uvp = locate(h)
      h = height(uvp.x, uvp.y)
    }
    uvp = locate(h)

    const e = 0.01
    const h0 = height(uvp.x, uvp.y)
    const dhdu = height(uvp.x.add(e), uvp.y).sub(h0).div(e)
    const dhdv = height(uvp.x, uvp.y.add(e)).sub(h0).div(e)
    const nl = normalize(vec3(dhdu.mul(zoom).negate(), dhdv.mul(zoom).negate(), 1))
    const nw = normalize(eu.mul(nl.x).add(ev.mul(nl.y)).add(n.mul(nl.z)))
    const view = dir.negate()

    const diffuse = max(dot(nw, light), 0)
    const flat = max(dot(n, light), 0)
    const rim = pow(max(dot(nw, view).oneMinus(), 0), 3).mul(fresnel)
    const gain = float(1).add(shade.mul(diffuse.sub(flat)).mul(1.4)).add(rim).max(0)
    const spec = pow(max(dot(reflect(light.negate(), nw), view), 0), 24).mul(shade).mul(0.5)
    return { p: uvp, gain, spec }
  }

  const setParams = (w: Warp3D) => {
    const e = new Euler(rad(w.rotateX), rad(w.rotateY), rad(w.rotateZ), 'XYZ')
    n.value.set(0, 0, 1).applyEuler(e)
    eu.value.set(1, 0, 0).applyEuler(e)
    ev.value.set(0, 1, 0).applyEuler(e)
    const la = rad(w.lightAngle)
    const lh = w.lightHeight * (Math.PI / 2)
    light.value.set(Math.cos(la) * Math.cos(lh), Math.sin(la) * Math.cos(lh), Math.sin(lh)).normalize()
    camDist.value = 1 / (0.05 + w.perspective * 0.95)
    zoom.value = w.zoom
    displace.value = w.displace
    scale.value = w.scale
    speed.value = w.speed
    shade.value = w.shade
    fresnel.value = w.fresnel
  }
  return { apply, setParams }
}

/**
 * Warp as a post-process: resamples the image produced so far. Warps at the very start of the
 * stack are folded into the gradient itself instead (see createBasePass), which keeps them sharp.
 */
export function createWarp2DPass(ctx: Ctx, type: Warp2D['type'], src: N, get: EffectGetter<'warp2d'>): PassModule {
  const warp = createWarp2D(ctx, type)
  const node = Fn(() => src.sample(uvFromPos(ctx, warp.apply(posFromUv(ctx, uv())))))()
  return {
    node,
    update: (s) => {
      const e = get(s)
      if (e) warp.setParams(e)
    },
  }
}

export function createWarp3DPass(ctx: Ctx, src: N, get: EffectGetter<'warp3d'>): PassModule {
  const warp = createWarp3D(ctx)
  const node = Fn(() => {
    const r = warp.apply(posFromUv(ctx, uv()))
    const c = src.sample(uvFromPos(ctx, r.p))
    return vec4(c.rgb.mul(r.gain).add(vec3(r.spec).mul(c.a)), c.a)
  })()
  return {
    node,
    update: (s) => {
      const e = get(s)
      if (e) warp.setParams(e)
    },
  }
}
