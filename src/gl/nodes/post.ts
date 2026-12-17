import { DataTexture, NearestFilter, RGBAFormat, RepeatWrapping, UnsignedByteType, Vector2, Vector3 } from 'three/webgpu'
import type { Effect } from '@/state/types'
import { generateBlueNoise } from '../blueNoise'
import { hexToLinear, hexToSrgb, linearToSrgbNode, luma, srgbToLinearNode } from '../color'
import { hash2, posFromUv, rotate2, type Ctx } from '../context'
import { Fn, abs, clamp, float, floor, fract, length, max, mix, smoothstep, sqrt, texture, uniform, uv, vec2, vec3, vec4, type N } from '../tsl'
import type { EffectGetter, PassModule } from '../types'

const rad = (d: number) => (d * Math.PI) / 180
const BLUE_SIZE = 64

let blueTexture: DataTexture | null = null
export const getBlueNoiseTexture = (): DataTexture => {
  if (blueTexture) return blueTexture
  const ranks = generateBlueNoise(BLUE_SIZE)
  const data = new Uint8Array(BLUE_SIZE * BLUE_SIZE * 4)
  ranks.forEach((v, i) => data.set([v, v, v, 255], i * 4))
  const tex = new DataTexture(data, BLUE_SIZE, BLUE_SIZE, RGBAFormat, UnsignedByteType)
  tex.magFilter = NearestFilter
  tex.minFilter = NearestFilter
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.needsUpdate = true
  blueTexture = tex
  return tex
}

/**
 * The stack stores linear, premultiplied colour. Effects that think in display terms
 * (halftone, dithering, grain) read it as straight sRGB and convert back when done.
 */
export const toDisplay = (c: N): N => vec4(linearToSrgbNode(clamp(c.rgb.div(max(c.a, 1e-4)), 0, 1)), c.a)
export const fromDisplay = (rgb: N, a: N): N => vec4(srgbToLinearNode(clamp(rgb, 0, 1)).mul(a), a)

export function createVignettePass(ctx: Ctx, e: Effect<'vignette'>, src: N, get: EffectGetter<'vignette'>): PassModule {
  const intensity = uniform(0.5)
  const radius = uniform(0.85)
  const softness = uniform(0.5)
  const roundness = uniform(0.5)
  const centre = uniform(new Vector2())
  const color = uniform(new Vector3())

  const node = Fn(() => {
    const uvN = uv()
    const c = src.sample(uvN)
    const d = posFromUv(ctx, uvN).sub(centre)
    const elliptical = vec2(d.x.div(ctx.aspect.mul(0.5)), d.y.mul(2))
    const circular = d.mul(2)
    const r = length(mix(elliptical, circular, roundness))
    const inner = radius.mul(float(1).sub(softness)).min(radius.sub(0.001))
    const v = smoothstep(inner, radius, r).mul(intensity)
    if (e.blend === 'multiply') return vec4(c.rgb.mul(mix(vec3(1), color, v)), c.a)
    return vec4(mix(c.rgb, color, v), mix(c.a, 1, v))
  })()

  return {
    node,
    update: (s, f) => {
      const v = get(s)
      if (!v) return
      intensity.value = v.intensity
      radius.value = v.radius
      softness.value = v.softness
      roundness.value = v.roundness
      centre.value.set((v.cx - 0.5) * f.aspect, 0.5 - v.cy)
      const c = hexToLinear(v.hex)
      color.value.set(c[0], c[1], c[2])
    },
  }
}

const CMY_INKS: [number, number, number][] = [
  [0.0, 0.66, 0.92],
  [0.93, 0.0, 0.55],
  [1.0, 0.95, 0.0],
]
/** Screen angles (relative to the user's base angle) for C, M, Y, K. */
const CMYK_ANGLE_OFFSETS = [-30, 30, -45, 0]

export function createHalftonePass(ctx: Ctx, e: Effect<'halftone'>, src: N, get: EffectGetter<'halftone'>): PassModule {
  const size = uniform(8)
  const angle = uniform(0.7)
  const contrastU = uniform(1)
  const mixU = uniform(1)
  const ink = uniform(new Vector3())
  const paper = uniform(new Vector3(1, 1, 1))

  /** Coverage mask of one dot, given the position inside its cell (-0.5..0.5). */
  const dotMask = (f: N, cov: N, cell: N): N => {
    const aa = float(0.75).div(cell)
    let m: N
    switch (e.shape) {
      case 'circle': {
        const r = sqrt(cov).mul(0.7071)
        m = smoothstep(r.sub(aa), r.add(aa), length(f)).oneMinus()
        break
      }
      case 'square': {
        const h = sqrt(cov).mul(0.5)
        m = smoothstep(h.sub(aa), h.add(aa), max(abs(f.x), abs(f.y))).oneMinus()
        break
      }
      case 'line': {
        const h = cov.mul(0.5)
        m = smoothstep(h.sub(aa), h.add(aa), abs(f.y)).oneMinus()
        break
      }
    }
    return m.mul(smoothstep(0, 0.03, cov))
  }

  const node = Fn(() => {
    const uvN = uv()
    const sample = (u: N): N => toDisplay(src.sample(u))
    const base = sample(uvN)
    const pc = uvN.mul(ctx.res)
    const cell = size.mul(ctx.unit).max(2)

    const grid = (a: N) => {
      const g = rotate2(pc.div(cell), a.negate())
      const gi = floor(g)
      const f = g.sub(gi).sub(0.5)
      const centre = rotate2(gi.add(0.5), a).mul(cell).div(ctx.res)
      return { f, centre }
    }
    const contrast = (v: N): N => clamp(v.sub(0.5).mul(contrastU).add(0.5), 0, 1)

    let rgb: N
    if (e.mode === 'cmyk') {
      let col: N = paper
      const inks = [...CMY_INKS.map((c) => vec3(...c)), ink]
      for (let i = 0; i < 4; i++) {
        const { f, centre } = grid(angle.add(rad(CMYK_ANGLE_OFFSETS[i])))
        const cc = sample(centre).rgb
        const k = float(1).sub(max(max(cc.r, cc.g), cc.b))
        let amount: N = k
        if (i < 3) {
          const channel = i === 0 ? cc.x : i === 1 ? cc.y : cc.z
          amount = float(1).sub(channel).sub(k).div(float(1).sub(k).max(1e-3))
        }
        const m = dotMask(f, contrast(amount), cell)
        col = mix(col, col.mul(inks[i]), m)
      }
      rgb = col
    } else {
      const { f, centre } = grid(angle)
      const cc = sample(centre).rgb
      const lum = contrast(luma(cc))
      const cov = e.invert ? lum : lum.oneMinus()
      const m = dotMask(f, cov, cell)
      const dot: N = e.mode === 'color' ? cc.div(max(max(cc.r, cc.g), max(cc.b, 0.05))) : ink
      rgb = mix(paper, dot, m)
    }
    return fromDisplay(mix(base.rgb, rgb, mixU), base.a)
  })()

  return {
    node,
    update: (s) => {
      const h = get(s)
      if (!h) return
      size.value = h.size
      angle.value = rad(h.angle)
      contrastU.value = h.contrast
      mixU.value = h.mix
      const i = hexToSrgb(h.ink)
      const p = hexToSrgb(h.paper)
      ink.value.set(i[0], i[1], i[2])
      paper.value.set(p[0], p[1], p[2])
    },
  }
}

const bayer2 = (a: N): N => {
  const f = floor(a)
  return fract(f.x.mul(0.5).add(f.y.mul(f.y).mul(0.75)))
}
const bayer4 = (a: N): N => bayer2(a.mul(0.5)).mul(0.25).add(bayer2(a))
const bayer8 = (a: N): N => bayer4(a.mul(0.5)).mul(0.25).add(bayer2(a))

export function createDitherPass(ctx: Ctx, e: Effect<'dither'>, src: N, get: EffectGetter<'dither'>, salt: number): PassModule {
  const cellSize = uniform(1)
  const levels = uniform(4)
  const strength = uniform(1)
  const shadow = uniform(new Vector3())
  const highlight = uniform(new Vector3(1, 1, 1))
  const blue = e.algorithm === 'blue' ? texture(getBlueNoiseTexture()) : null

  const node = Fn(() => {
    const pc = uv().mul(ctx.res)
    const cellIdx = floor(pc.div(cellSize))
    // Sampling at the cell centre is what pixelates the image when the cell is larger than 1px.
    const c = toDisplay(src.sample(cellIdx.add(0.5).mul(cellSize).div(ctx.res)))
    let thr: N
    switch (e.algorithm) {
      case 'bayer2':
        thr = bayer2(cellIdx)
        break
      case 'bayer4':
        thr = bayer4(cellIdx)
        break
      case 'bayer8':
        thr = bayer8(cellIdx)
        break
      case 'blue':
        thr = blue ? blue.sample(cellIdx.add(0.5).div(BLUE_SIZE)).r : float(0.5)
        break
      case 'noise':
        thr = hash2(cellIdx.x, cellIdx.y, ctx.seed.add(salt * 977))
        break
    }
    thr = thr.sub(0.5).mul(strength).add(0.5)
    const steps = levels.sub(1)
    const quant = (v: N): N => clamp(floor(v.mul(steps).add(thr)).div(steps), 0, 1)
    const rgb = e.mono ? mix(shadow, highlight, quant(luma(c.rgb))) : quant(c.rgb)
    return fromDisplay(rgb, c.a)
  })()

  return {
    node,
    update: (s, f) => {
      const d = get(s)
      if (!d) return
      cellSize.value = Math.max(1, Math.round(d.pixelSize * (f.height / 1000)))
      levels.value = Math.max(2, d.levels)
      strength.value = d.strength
      const sh = hexToSrgb(d.shadow)
      const hi = hexToSrgb(d.highlight)
      shadow.value.set(sh[0], sh[1], sh[2])
      highlight.value.set(hi[0], hi[1], hi[2])
    },
  }
}

export function createGrainPass(ctx: Ctx, e: Effect<'grain'>, src: N, get: EffectGetter<'grain'>, salt: number): PassModule {
  const amount = uniform(0.05)
  const size = uniform(1)

  const node = Fn(() => {
    const uvN = uv()
    const c = toDisplay(src.sample(uvN))
    const cell = max(size.mul(ctx.unit), 1)
    const gi = floor(uvN.mul(ctx.res).div(cell))
    const seed = ctx.seed.add(salt * 977)
    const n1 = hash2(gi.x, gi.y, seed.add(11)).sub(0.5)
    const noise = e.mono ? vec3(n1) : vec3(n1, hash2(gi.x, gi.y, seed.add(23)).sub(0.5), hash2(gi.x, gi.y, seed.add(37)).sub(0.5))
    return fromDisplay(c.rgb.add(noise.mul(amount)), c.a)
  })()

  return {
    node,
    update: (s) => {
      const g = get(s)
      if (!g) return
      amount.value = g.amount
      size.value = g.size
    },
  }
}

/** Last step: encode to sRGB, and optionally premultiply for the canvas. */
export function createOutputPass(src: N) {
  const premult = uniform(0)
  const node = Fn(() => {
    const c = toDisplay(src.sample(uv()))
    return vec4(mix(c.rgb, c.rgb.mul(c.a), premult), c.a)
  })()
  return {
    node,
    setPremultiplied: (on: boolean) => {
      premult.value = on ? 1 : 0
    },
  }
}
