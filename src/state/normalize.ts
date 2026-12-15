import { createDefaultSettings, makeLayer } from './defaults'
import {
  BLEND_MODES,
  BLEND_SPACES,
  CHROMATIC_MODES,
  DITHER_ALGORITHMS,
  FLUTE_PROFILES,
  GLOW_BLENDS,
  HALFTONE_MODES,
  HALFTONE_SHAPES,
  MAX_PIXELS,
  MAX_SIZE,
  MIN_SIZE,
  SHAPES,
  VIGNETTE_BLENDS,
  WARP2D_TYPES,
  type ColorLayer,
  type Settings,
} from './types'

type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)

const HEX = /^#[0-9a-f]{6}$/i

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Expands #rgb and trims; returns null if the input isn't a valid colour. */
export const parseHex = (input: string): string | null => {
  let h = input.trim().toLowerCase()
  if (!h.startsWith('#')) h = `#${h}`
  if (/^#[0-9a-f]{3}$/.test(h)) h = `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}`
  return HEX.test(h) ? h : null
}

/**
 * Merges untrusted data (localStorage, imported JSON, share links) onto the defaults.
 * Unknown keys are dropped, wrong types fall back to defaults, numbers keep their value
 * and enums must match a known option.
 */
function mergeInto<T extends object>(base: T, raw: unknown, enums: Record<string, readonly string[]> = {}): T {
  if (!isRec(raw)) return base
  const baseRec = base as Rec
  const out: Rec = { ...baseRec }
  for (const key of Object.keys(baseRec)) {
    const def = baseRec[key]
    const val = raw[key]
    if (val === undefined) continue
    if (typeof def === 'number') {
      if (typeof val === 'number' && Number.isFinite(val)) out[key] = val
    } else if (typeof def === 'boolean') {
      if (typeof val === 'boolean') out[key] = val
    } else if (typeof def === 'string') {
      if (typeof val !== 'string') continue
      if (enums[key]) {
        if (enums[key].includes(val)) out[key] = val
      } else if (def.startsWith('#')) {
        const hex = parseHex(val)
        if (hex) out[key] = hex
      } else out[key] = val
    }
  }
  return out as T
}

export function clampSize(width: number, height: number) {
  let w = clamp(Math.round(width), MIN_SIZE, MAX_SIZE)
  let h = clamp(Math.round(height), MIN_SIZE, MAX_SIZE)
  if (w * h > MAX_PIXELS) {
    const k = Math.sqrt(MAX_PIXELS / (w * h))
    w = Math.max(MIN_SIZE, Math.floor(w * k))
    h = Math.max(MIN_SIZE, Math.floor(h * k))
  }
  return { width: w, height: h }
}

export function normalizeSettings(raw: unknown): Settings {
  const d = createDefaultSettings()
  if (!isRec(raw)) return d

  const layerBase = makeLayer()
  const layers: ColorLayer[] = Array.isArray(raw.layers)
    ? raw.layers.filter(isRec).map((l) => {
        const merged = mergeInto(layerBase, l, { shape: SHAPES, blend: BLEND_MODES })
        return { ...merged, id: typeof l.id === 'string' && l.id ? l.id : makeLayer().id }
      })
    : d.layers

  const size = clampSize(typeof raw.width === 'number' ? raw.width : d.width, typeof raw.height === 'number' ? raw.height : d.height)
  const bg = isRec(raw.background) ? raw.background : {}

  return {
    version: 1,
    ...size,
    background: {
      hex: typeof bg.hex === 'string' ? (parseHex(bg.hex) ?? d.background.hex) : d.background.hex,
      transparent: typeof bg.transparent === 'boolean' ? bg.transparent : false,
    },
    blendSpace: BLEND_SPACES.includes(raw.blendSpace as never) ? (raw.blendSpace as Settings['blendSpace']) : d.blendSpace,
    seed: typeof raw.seed === 'number' && Number.isFinite(raw.seed) ? raw.seed : d.seed,
    layers,
    warp2d: mergeInto(d.warp2d, raw.warp2d, { type: WARP2D_TYPES }),
    warp3d: mergeInto(d.warp3d, raw.warp3d),
    fluted: mergeInto(d.fluted, raw.fluted, { profile: FLUTE_PROFILES }),
    glitch: mergeInto(d.glitch, raw.glitch),
    chromatic: mergeInto(d.chromatic, raw.chromatic, { mode: CHROMATIC_MODES }),
    glow: mergeInto(d.glow, raw.glow, { blend: GLOW_BLENDS }),
    vignette: mergeInto(d.vignette, raw.vignette, { blend: VIGNETTE_BLENDS }),
    halftone: mergeInto(d.halftone, raw.halftone, { mode: HALFTONE_MODES, shape: HALFTONE_SHAPES }),
    dither: mergeInto(d.dither, raw.dither, { algorithm: DITHER_ALGORITHMS }),
    grain: mergeInto(d.grain, raw.grain),
  }
}
