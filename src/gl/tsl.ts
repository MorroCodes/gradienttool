import * as TSL from 'three/tsl'

/**
 * TSL's published typings are too strict for composing shader graphs dynamically,
 * so node values are intentionally loosely typed in the gl/ modules.
 */
// oxlint-disable-next-line no-explicit-any
export type N = any

const t = TSL as unknown as Record<string, N>

export const Fn: N = t.Fn
export const If: N = t.If
export const float: N = t.float
export const int: N = t.int
export const uint: N = t.uint
export const vec2: N = t.vec2
export const vec3: N = t.vec3
export const vec4: N = t.vec4
export const uniform: N = t.uniform
export const texture: N = t.texture
export const uv: N = t.uv
export const mix: N = t.mix
export const smoothstep: N = t.smoothstep
export const step: N = t.step
export const clamp: N = t.clamp
export const saturate: N = t.saturate
export const abs: N = t.abs
export const fwidth: N = t.fwidth
export const sin: N = t.sin
export const cos: N = t.cos
export const atan: N = t.atan
export const sqrt: N = t.sqrt
export const pow: N = t.pow
export const floor: N = t.floor
export const fract: N = t.fract
export const min: N = t.min
export const max: N = t.max
export const dot: N = t.dot
export const length: N = t.length
export const normalize: N = t.normalize
export const reflect: N = t.reflect
export const sign: N = t.sign
export const cbrt: N = t.cbrt
export const select: N = t.select
export const mod: N = t.mod
export const hash: N = t.hash
export const mx_noise_float: N = t.mx_noise_float
export const sRGBTransferEOTF: N = t.sRGBTransferEOTF
export const sRGBTransferOETF: N = t.sRGBTransferOETF

export const PI = Math.PI
export const TWO_PI = Math.PI * 2
