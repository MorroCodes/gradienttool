import { DataTexture, NearestFilter, RGBAFormat, RepeatWrapping, UnsignedByteType, Vector2, Vector3 } from 'three/webgpu'
import type { Settings } from '@/state/types'
import { hexToSrgb, hexToLinear, linearToSrgbNode, luma } from '../color'
import { generateBlueNoise } from '../blueNoise'
import { hash2, posFromUv, rotate2, type Ctx } from '../context'
import {
  Fn,
  abs,
  clamp,
  float,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  smoothstep,
  sqrt,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  type N,
} from '../tsl'
import type { FrameInfo, Updater } from '../types'
import type { GlowChain } from './glow'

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

const bayer2 = (a: N): N => {
  const f = floor(a)
  return fract(f.x.mul(0.5).add(f.y.mul(f.y).mul(0.75)))
}
const bayer4 = (a: N): N => bayer2(a.mul(0.5)).mul(0.25).add(bayer2(a))
const bayer8 = (a: N): N => bayer4(a.mul(0.5)).mul(0.25).add(bayer2(a))

const CMY_INKS: [number, number, number][] = [
  [0.0, 0.66, 0.92],
  [0.93, 0.0, 0.55],
  [1.0, 0.95, 0.0],
]
/** Screen angles (relative to the user's base angle) for C, M, Y, K. */
const CMYK_ANGLE_OFFSETS = [-30, 30, -45, 0]

export interface FinalModule {
  node: N
  update: Updater
  setPremultiplied: (on: boolean) => void
}

export function createFinalPass(ctx: Ctx, s: Settings, src: N, glow: GlowChain | null): FinalModule {
  const premult = uniform(0)

  const gIntensity = uniform(0.5)
  const gTint = uniform(new Vector3(1, 1, 1))

  const vIntensity = uniform(0.5)
  const vRadius = uniform(0.85)
  const vSoft = uniform(0.5)
  const vRound = uniform(0.5)
  const vCentre = uniform(new Vector2())
  const vColor = uniform(new Vector3())

  const hSize = uniform(8)
  const hAngle = uniform(0.7)
  const hContrast = uniform(1)
  const hMix = uniform(1)
  const hInk = uniform(new Vector3())
  const hPaper = uniform(new Vector3(1, 1, 1))

  const dCell = uniform(1)
  const dLevels = uniform(4)
  const dStrength = uniform(1)
  const dShadow = uniform(new Vector3())
  const dHighlight = uniform(new Vector3(1, 1, 1))

  const grAmount = uniform(0.05)
  const grSize = uniform(1)

  const blue = s.dither.enabled && s.dither.algorithm === 'blue' ? texture(getBlueNoiseTexture()) : null

  /** Image after glow and vignette, as straight sRGB-encoded colour plus alpha. */
  const pre = (uvN: N): N => {
    const c = src.sample(uvN)
    let rgb: N = c.rgb
    let a: N = c.a

    if (glow && s.glow.enabled) {
      let g: N = vec3(0)
      glow.levelTextures.forEach((t, i) => {
        g = g.add(t.sample(uvN).rgb.mul(glow.levelWeights[i]))
      })
      g = g.mul(gTint).mul(gIntensity)
      rgb = s.glow.blend === 'screen' ? rgb.add(g).sub(rgb.min(1).mul(g.min(1))) : rgb.add(g)
      a = min(a.add(max(max(g.r, g.g), g.b)), 1)
    }

    if (s.vignette.enabled) {
      const d = posFromUv(ctx, uvN).sub(vCentre)
      const elliptical = vec2(d.x.div(ctx.aspect.mul(0.5)), d.y.mul(2))
      const circular = d.mul(2)
      const r = length(mix(elliptical, circular, vRound))
      const outer = vRadius
      const inner = vRadius.mul(float(1).sub(vSoft)).min(outer.sub(0.001))
      const v = smoothstep(inner, outer, r).mul(vIntensity)
      if (s.vignette.blend === 'multiply') {
        rgb = rgb.mul(mix(vec3(1), vColor, v))
      } else {
        rgb = mix(rgb, vColor, v)
        a = mix(a, 1, v)
      }
    }

    const straight = rgb.div(max(a, 1e-4))
    return vec4(linearToSrgbNode(clamp(straight, 0, 1)), a)
  }

  /** Coverage mask of one halftone dot, given the position inside its cell (-0.5..0.5). */
  const dotMask = (f: N, cov: N, cell: N): N => {
    const aa = float(0.75).div(cell)
    let m: N
    switch (s.halftone.shape) {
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

  const halftone = (uvN: N): N => {
    const base = pre(uvN)
    const pc = uvN.mul(ctx.res)
    const cell = hSize.mul(ctx.unit).max(2)

    const grid = (angle: N) => {
      const g = rotate2(pc.div(cell), angle.negate())
      const gi = floor(g)
      const f = g.sub(gi).sub(0.5)
      const centre = rotate2(gi.add(0.5), angle).mul(cell).div(ctx.res)
      return { f, centre }
    }
    const contrast = (v: N): N => clamp(v.sub(0.5).mul(hContrast).add(0.5), 0, 1)

    let rgb: N
    if (s.halftone.mode === 'cmyk') {
      let col: N = hPaper
      const inks = [...CMY_INKS.map((c) => vec3(...c)), hInk]
      for (let i = 0; i < 4; i++) {
        const { f, centre } = grid(hAngle.add(rad(CMYK_ANGLE_OFFSETS[i])))
        const cc = pre(centre).rgb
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
      const { f, centre } = grid(hAngle)
      const cc = pre(centre).rgb
      const lum = contrast(luma(cc))
      const cov = s.halftone.invert ? lum : lum.oneMinus()
      const m = dotMask(f, cov, cell)
      const dot: N = s.halftone.mode === 'color' ? cc.div(max(max(cc.r, cc.g), max(cc.b, 0.05))) : hInk
      rgb = mix(hPaper, dot, m)
    }
    return vec4(mix(base.rgb, rgb, hMix), base.a)
  }

  const stage = (uvN: N): N => (s.halftone.enabled ? halftone(uvN) : pre(uvN))

  const node = Fn(() => {
    const uvN = uv()
    const pc = uvN.mul(ctx.res)
    let color: N

    if (s.dither.enabled) {
      const cellIdx = floor(pc.div(dCell))
      const c = stage(cellIdx.add(0.5).mul(dCell).div(ctx.res))
      let thr: N
      switch (s.dither.algorithm) {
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
          thr = hash2(cellIdx.x, cellIdx.y, ctx.seed)
          break
      }
      thr = thr.sub(0.5).mul(dStrength).add(0.5)
      const steps = dLevels.sub(1)
      const quant = (v: N): N => clamp(floor(v.mul(steps).add(thr)).div(steps), 0, 1)
      const rgb = s.dither.mono ? mix(dShadow, dHighlight, quant(luma(c.rgb))) : quant(c.rgb)
      color = vec4(rgb, c.a)
    } else {
      color = stage(uvN)
    }

    if (s.grain.enabled) {
      const cell = max(grSize.mul(ctx.unit), 1)
      const gi = floor(pc.div(cell))
      const n1 = hash2(gi.x, gi.y, ctx.seed.add(11)).sub(0.5)
      const n3 = s.grain.mono
        ? vec3(n1)
        : vec3(n1, hash2(gi.x, gi.y, ctx.seed.add(23)).sub(0.5), hash2(gi.x, gi.y, ctx.seed.add(37)).sub(0.5))
      color = vec4(color.rgb.add(n3.mul(grAmount)), color.a)
    }

    const out = clamp(color.rgb, 0, 1)
    return vec4(mix(out, out.mul(color.a), premult), color.a)
  })()

  const update: Updater = (st: Settings, f: FrameInfo) => {
    const unit = f.height / 1000
    const g = st.glow
    gIntensity.value = g.intensity
    const tint = hexToLinear(g.tint)
    gTint.value.set(tint[0], tint[1], tint[2])
    glow?.update(st)

    const v = st.vignette
    vIntensity.value = v.intensity
    vRadius.value = v.radius
    vSoft.value = v.softness
    vRound.value = v.roundness
    vCentre.value.set((v.cx - 0.5) * f.aspect, 0.5 - v.cy)
    const vc = hexToLinear(v.hex)
    vColor.value.set(vc[0], vc[1], vc[2])

    const h = st.halftone
    hSize.value = h.size
    hAngle.value = rad(h.angle)
    hContrast.value = h.contrast
    hMix.value = h.mix
    const ink = hexToSrgb(h.ink)
    const paper = hexToSrgb(h.paper)
    hInk.value.set(ink[0], ink[1], ink[2])
    hPaper.value.set(paper[0], paper[1], paper[2])

    const d = st.dither
    dCell.value = Math.max(1, Math.round(d.pixelSize * unit))
    dLevels.value = Math.max(2, d.levels)
    dStrength.value = d.strength
    const sh = hexToSrgb(d.shadow)
    const hi = hexToSrgb(d.highlight)
    dShadow.value.set(sh[0], sh[1], sh[2])
    dHighlight.value.set(hi[0], hi[1], hi[2])

    grAmount.value = st.grain.amount
    grSize.value = st.grain.size
  }

  const setPremultiplied = (on: boolean) => {
    premult.value = on ? 1 : 0
  }

  return { node, update, setPremultiplied }
}
