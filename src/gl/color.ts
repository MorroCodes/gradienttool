import type { BlendMode } from '@/state/types'
import {
  abs,
  cbrt,
  dot,
  max,
  min,
  mix,
  sRGBTransferEOTF,
  sRGBTransferOETF,
  sqrt,
  step,
  vec3,
  type N,
} from './tsl'

export const srgbChannelToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

export const hexToSrgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

export const hexToLinear = (hex: string): [number, number, number] => {
  const [r, g, b] = hexToSrgb(hex)
  return [srgbChannelToLinear(r), srgbChannelToLinear(g), srgbChannelToLinear(b)]
}

export const srgbToLinearNode = (c: N): N => sRGBTransferEOTF(c)
export const linearToSrgbNode = (c: N): N => sRGBTransferOETF(max(c, 0))

export const luma = (c: N): N => dot(c, vec3(0.2126, 0.7152, 0.0722))

export const linearToOklab = (c: N): N => {
  const l = cbrt(dot(c, vec3(0.4122214708, 0.5363325363, 0.0514459929)))
  const m = cbrt(dot(c, vec3(0.2119034982, 0.6806995451, 0.1073969566)))
  const s = cbrt(dot(c, vec3(0.0883024619, 0.2817188376, 0.6299787005)))
  return vec3(
    dot(vec3(l, m, s), vec3(0.2104542553, 0.793617785, -0.0040720468)),
    dot(vec3(l, m, s), vec3(1.9779984951, -2.428592205, 0.4505937099)),
    dot(vec3(l, m, s), vec3(0.0259040371, 0.7827717662, -0.808675766)),
  )
}

export const oklabToLinear = (lab: N): N => {
  const L = lab.x
  const a = lab.y
  const b = lab.z
  const l_ = L.add(a.mul(0.3963377774)).add(b.mul(0.2158037573))
  const m_ = L.sub(a.mul(0.1055613458)).sub(b.mul(0.0638541728))
  const s_ = L.sub(a.mul(0.0894841775)).sub(b.mul(1.291485548))
  const l = l_.mul(l_).mul(l_)
  const m = m_.mul(m_).mul(m_)
  const s = s_.mul(s_).mul(s_)
  return vec3(
    l.mul(4.0767416621).sub(m.mul(3.3077115913)).add(s.mul(0.2309699292)),
    l.mul(-1.2684380046).add(m.mul(2.6097574011)).sub(s.mul(0.3413193965)),
    l.mul(-0.0041960863).sub(m.mul(0.7034186147)).add(s.mul(1.707614701)),
  )
}

const screenFn = (cb: N, cs: N): N => cb.add(cs).sub(cb.mul(cs))
const hardLight = (cb: N, cs: N): N => mix(cb.mul(cs.mul(2)), screenFn(cb, cs.mul(2).sub(1)), step(0.5, cs))

/** Blend functions follow the W3C compositing spec (same maths as CSS mix-blend-mode). */
export function blendColors(mode: BlendMode, cb: N, cs: N): N {
  switch (mode) {
    case 'normal':
      return cs
    case 'multiply':
      return cb.mul(cs)
    case 'screen':
      return screenFn(cb, cs)
    case 'overlay':
      return hardLight(cs, cb)
    case 'darken':
      return min(cb, cs)
    case 'lighten':
      return max(cb, cs)
    case 'color-dodge':
      return min(cb.div(max(cs.oneMinus(), 1e-4)), 1)
    case 'color-burn':
      return cb.oneMinus().div(max(cs, 1e-4)).clamp(0, 1).oneMinus()
    case 'hard-light':
      return hardLight(cb, cs)
    case 'soft-light': {
      const d = mix(sqrt(cb), cb.mul(16).sub(12).mul(cb).add(4).mul(cb), step(cb, 0.25))
      const low = cb.sub(cs.mul(-2).add(1).mul(cb).mul(cb.oneMinus()))
      const high = cb.add(cs.mul(2).sub(1).mul(d.sub(cb)))
      return mix(low, high, step(0.5, cs))
    }
    case 'difference':
      return abs(cb.sub(cs))
    case 'exclusion':
      return cb.add(cs).sub(cb.mul(cs).mul(2))
    case 'add':
      return cb.add(cs)
  }
}
