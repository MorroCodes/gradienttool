import type { Settings } from '@/state/types'
import { hash2, posFromUv, uvDeltaFromPos, uvFromPos, type Ctx } from '../context'
import { Fn, PI, TWO_PI, float, smoothstep, step, uniform, uv, vec2, vec3, vec4, abs, sign, floor, type N } from '../tsl'
import type { Updater } from '../types'
import { Vector2 } from 'three/webgpu'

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

export interface PassModule {
  node: N
  update: Updater
}

/** Fluted glass refraction followed by glitch slices. Both resample the source at displaced UVs. */
export function createDistortPass(ctx: Ctx, s: Settings, src: N): PassModule {
  const fl = s.fluted
  const gl = s.glitch
  const frostOn = fl.enabled && fl.frost > 0

  const fCount = uniform(20)
  const fDir = uniform(new Vector2(1, 0))
  const fStrength = uniform(0.7)
  const fFrost = uniform(0.1)
  const fHighlight = uniform(0.4)
  const fGap = uniform(0.25)

  const gAmount = uniform(0.3)
  const gSlices = uniform(20)
  const gShift = uniform(0.05)
  const gRgb = uniform(0.3)
  const gScan = uniform(0.2)
  const gSpeed = uniform(1)

  const node = Fn(() => {
    const uvN = uv()
    const p = posFromUv(ctx, uvN)
    let pSample: N = p
    let lit: N = float(1)
    let spec: N = float(0)

    if (fl.enabled) {
      const w = p.x.mul(fDir.x).add(p.y.mul(fDir.y)).mul(fCount).div(ctx.aspect)
      const local = w.sub(floor(w)).mul(2).sub(1)
      let profile: N
      switch (fl.profile) {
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
      const halfCell = ctx.aspect.mul(0.5).div(fCount)
      // Each flute acts as a lens showing a wider, flipped slice of the image; without the
      // magnification the refraction is invisible on smooth gradients.
      pSample = p.add(fDir.mul(profile.mul(fStrength).mul(halfCell).mul(-FLUTE_MAGNIFY)))
      const gapF = smoothstep(float(1).sub(fGap.mul(0.5)), 1, abs(local))
      const ramp = profile.negate().mul(0.45)
      lit = float(1).add(fHighlight.mul(ramp)).mul(float(1).sub(gapF.mul(0.55).mul(fGap.mul(2).min(1))))
      const d = local.add(0.55)
      spec = d.mul(d).div(-0.12).exp().mul(fHighlight).mul(0.16)
    }

    const baseUv = uvFromPos(ctx, pSample)
    const tap = (u: N): N => {
      if (!frostOn) return src.sample(u)
      let sum: N = vec4(0)
      for (const [tx, ty] of FROST_TAPS) {
        sum = sum.add(src.sample(u.add(uvDeltaFromPos(ctx, vec2(tx, ty).mul(fFrost.mul(0.06))))))
      }
      return sum.div(FROST_TAPS.length)
    }

    let color: N
    if (gl.enabled) {
      const slice = floor(uvN.y.mul(gSlices))
      const stepT = floor(ctx.time.mul(gSpeed).mul(8))
      const r1 = hash2(slice, stepT, ctx.seed)
      const active = step(r1, gAmount)
      const r2 = hash2(slice, stepT, ctx.seed.add(101))
      const r3 = hash2(slice, stepT, ctx.seed.add(211))
      const dx = r2.mul(2).sub(1).mul(gShift).mul(active)
      const split = gRgb.mul(gShift).mul(r3.add(0.5)).mul(active)
      const cr = tap(baseUv.add(vec2(dx.add(split), 0)))
      const cg = tap(baseUv.add(vec2(dx, 0)))
      const cb = tap(baseUv.add(vec2(dx.sub(split), 0)))
      color = vec4(cr.r, cg.g, cb.b, cg.a)
      const py = uvN.y.mul(ctx.res.y).div(ctx.unit)
      const line = py.mul(TWO_PI / 3).sin().mul(0.5).add(0.5)
      color = vec4(color.rgb.mul(float(1).sub(gScan.mul(line).mul(0.6))), color.a)
    } else {
      color = tap(baseUv)
    }

    return vec4(color.rgb.mul(lit).add(vec3(spec).mul(color.a)), color.a)
  })()

  const update: Updater = (st) => {
    const f = st.fluted
    const a = rad(f.angle)
    fCount.value = Math.max(f.count, 1)
    fDir.value.set(Math.cos(a), Math.sin(a))
    fStrength.value = f.strength
    fFrost.value = f.frost
    fHighlight.value = f.highlight
    fGap.value = f.gap
    const g = st.glitch
    gAmount.value = g.amount
    gSlices.value = Math.max(g.slices, 1)
    gShift.value = g.shift
    gRgb.value = g.rgb
    gScan.value = g.scanlines
    gSpeed.value = g.speed
  }

  return { node, update }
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

export function createChromaticPass(ctx: Ctx, s: Settings, src: N): PassModule {
  const ch = s.chromatic
  const amount = uniform(0.01)
  const dir = uniform(new Vector2(1, 0))
  const centre = uniform(new Vector2())

  const node = Fn(() => {
    const uvN = uv()
    const p = posFromUv(ctx, uvN)
    const shift: N = ch.mode === 'radial' ? p.sub(centre).mul(amount.mul(2)) : dir.mul(amount)
    const at = (k: number): N => src.sample(uvN.add(uvDeltaFromPos(ctx, shift.mul(k))))

    if (!ch.spectral) {
      const r = at(1)
      const g = at(0)
      const b = at(-1)
      return vec4(r.r, g.g, b.b, g.a)
    }
    const weights = spectralWeights()
    let rgb: N = vec3(0)
    let alpha: N = float(0)
    weights.forEach((w, i) => {
      const k = (i / (SPECTRAL_TAPS - 1)) * 2 - 1
      const c = at(k)
      rgb = rgb.add(c.rgb.mul(vec3(w[0], w[1], w[2])))
      alpha = alpha.add(c.a.div(SPECTRAL_TAPS))
    })
    return vec4(rgb, alpha)
  })()

  const update: Updater = (st, f) => {
    const c = st.chromatic
    amount.value = c.amount
    const a = rad(c.angle)
    dir.value.set(Math.cos(a), Math.sin(a))
    centre.value.set((c.cx - 0.5) * f.aspect, 0.5 - c.cy)
  }
  return { node, update }
}
