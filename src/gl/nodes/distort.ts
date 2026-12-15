import { Vector2 } from 'three/webgpu'
import type { Effect } from '@/state/types'
import { hash2, posFromUv, uvDeltaFromPos, uvFromPos, type Ctx } from '../context'
import { Fn, PI, TWO_PI, abs, float, floor, sign, smoothstep, step, uniform, uv, vec2, vec3, vec4, type N } from '../tsl'
import type { EffectGetter, PassModule } from '../types'

const rad = (d: number) => (d * Math.PI) / 180

const FLUTE_MAGNIFY = 5

/** Disc of frost taps in position space (unit radius), centre first. */
const FROST_TAPS: [number, number][] = [
  [0, 0],
  ...Array.from({ length: 8 }, (_, i): [number, number] => {
    const a = (i / 8) * TWO_PI + 0.4
    const r = i % 2 ? 1 : 0.55
    return [Math.cos(a) * r, Math.sin(a) * r]
  }),
]

export function createFlutedPass(ctx: Ctx, e: Effect<'fluted'>, src: N, get: EffectGetter<'fluted'>): PassModule {
  const frostOn = e.frost > 0
  const count = uniform(20)
  const dir = uniform(new Vector2(1, 0))
  const strength = uniform(0.7)
  const frost = uniform(0.1)
  const highlight = uniform(0.4)
  const gap = uniform(0.25)

  const node = Fn(() => {
    const p = posFromUv(ctx, uv())
    const w = p.x.mul(dir.x).add(p.y.mul(dir.y)).mul(count).div(ctx.aspect)
    const local = w.sub(floor(w)).mul(2).sub(1)
    let profile: N
    switch (e.profile) {
      case 'round':
        profile = local
        break
      case 'wavy':
        profile = local.mul(PI).sin()
        break
      case 'triangle':
        profile = sign(local).mul(0.7)
        break
    }
    const halfCell = ctx.aspect.mul(0.5).div(count)
    // Each flute acts as a lens showing a wider, flipped slice of the image; without the
    // magnification the refraction is invisible on smooth gradients.
    const pSample = p.add(dir.mul(profile.mul(strength).mul(halfCell).mul(-FLUTE_MAGNIFY)))
    const gapF = smoothstep(float(1).sub(gap.mul(0.5)), 1, abs(local))
    const ramp = profile.negate().mul(0.45)
    const lit = float(1).add(highlight.mul(ramp)).mul(float(1).sub(gapF.mul(0.55).mul(gap.mul(2).min(1))))
    const d = local.add(0.55)
    const spec = d.mul(d).div(-0.12).exp().mul(highlight).mul(0.16)

    const baseUv = uvFromPos(ctx, pSample)
    let color: N
    if (frostOn) {
      let sum: N = vec4(0)
      for (const [tx, ty] of FROST_TAPS) {
        sum = sum.add(src.sample(baseUv.add(uvDeltaFromPos(ctx, vec2(tx, ty).mul(frost.mul(0.06))))))
      }
      color = sum.div(FROST_TAPS.length)
    } else color = src.sample(baseUv)

    return vec4(color.rgb.mul(lit).add(vec3(spec).mul(color.a)), color.a)
  })()

  return {
    node,
    update: (s) => {
      const f = get(s)
      if (!f) return
      const a = rad(f.angle)
      count.value = Math.max(f.count, 1)
      dir.value.set(Math.cos(a), Math.sin(a))
      strength.value = f.strength
      frost.value = f.frost
      highlight.value = f.highlight
      gap.value = f.gap
    },
  }
}

/** `salt` differs per stack position so two glitch effects don't pick identical slices. */
export function createGlitchPass(ctx: Ctx, src: N, get: EffectGetter<'glitch'>, salt: number): PassModule {
  const amount = uniform(0.3)
  const slices = uniform(20)
  const shift = uniform(0.05)
  const rgb = uniform(0.3)
  const scan = uniform(0.2)
  const speed = uniform(1)

  const node = Fn(() => {
    const uvN = uv()
    const slice = floor(uvN.y.mul(slices))
    const stepT = floor(ctx.time.mul(speed).mul(8))
    const seed = ctx.seed.add(salt * 977)
    const r1 = hash2(slice, stepT, seed)
    const active = step(r1, amount)
    const r2 = hash2(slice, stepT, seed.add(101))
    const r3 = hash2(slice, stepT, seed.add(211))
    const dx = r2.mul(2).sub(1).mul(shift).mul(active)
    const split = rgb.mul(shift).mul(r3.add(0.5)).mul(active)
    const cr = src.sample(uvN.add(vec2(dx.add(split), 0)))
    const cg = src.sample(uvN.add(vec2(dx, 0)))
    const cb = src.sample(uvN.add(vec2(dx.sub(split), 0)))
    const py = uvN.y.mul(ctx.res.y).div(ctx.unit)
    const line = py.mul(TWO_PI / 3).sin().mul(0.5).add(0.5)
    const fade = float(1).sub(scan.mul(line).mul(0.6))
    return vec4(vec3(cr.r, cg.g, cb.b).mul(fade), cg.a)
  })()

  return {
    node,
    update: (s) => {
      const g = get(s)
      if (!g) return
      amount.value = g.amount
      slices.value = Math.max(g.slices, 1)
      shift.value = g.shift
      rgb.value = g.rgb
      scan.value = g.scanlines
      speed.value = g.speed
    },
  }
}

const SPECTRAL_TAPS = 7

/** Per-tap RGB weights so each channel sums to 1 and red/blue sit at opposite ends of the fringe. */
const spectralWeights = (): [number, number, number][] => {
  const centres = [0.8, 0, -0.8]
  const raw = Array.from({ length: SPECTRAL_TAPS }, (_, k) => {
    const s = (k / (SPECTRAL_TAPS - 1)) * 2 - 1
    return centres.map((c) => Math.exp(-(((s - c) / 0.55) ** 2)))
  })
  const sums = [0, 1, 2].map((c) => raw.reduce((a, r) => a + r[c], 0))
  return raw.map((r) => [r[0] / sums[0], r[1] / sums[1], r[2] / sums[2]])
}

export function createChromaticPass(ctx: Ctx, e: Effect<'chromatic'>, src: N, get: EffectGetter<'chromatic'>): PassModule {
  const amount = uniform(0.01)
  const dir = uniform(new Vector2(1, 0))
  const centre = uniform(new Vector2())

  const node = Fn(() => {
    const uvN = uv()
    const p = posFromUv(ctx, uvN)
    const shift: N = e.mode === 'radial' ? p.sub(centre).mul(amount.mul(2)) : dir.mul(amount)
    const at = (k: number): N => src.sample(uvN.add(uvDeltaFromPos(ctx, shift.mul(k))))

    if (!e.spectral) {
      const r = at(1)
      const g = at(0)
      const b = at(-1)
      return vec4(r.r, g.g, b.b, g.a)
    }
    let rgb: N = vec3(0)
    let alpha: N = float(0)
    spectralWeights().forEach((w, i) => {
      const k = (i / (SPECTRAL_TAPS - 1)) * 2 - 1
      const c = at(k)
      rgb = rgb.add(c.rgb.mul(vec3(w[0], w[1], w[2])))
      alpha = alpha.add(c.a.div(SPECTRAL_TAPS))
    })
    return vec4(rgb, alpha)
  })()

  return {
    node,
    update: (s, f) => {
      const c = get(s)
      if (!c) return
      amount.value = c.amount
      const a = rad(c.angle)
      dir.value.set(Math.cos(a), Math.sin(a))
      centre.value.set((c.cx - 0.5) * f.aspect, 0.5 - c.cy)
    },
  }
}
