import { createDefaultSettings, EFFECT_DEFAULTS, makeLayer, uid } from './defaults'
import {
  BLEND_MODES,
  BLEND_SPACES,
  CHROMATIC_MODES,
  DITHER_ALGORITHMS,
  EFFECT_TYPES,
  FLUTE_PROFILES,
  GLOW_BLENDS,
  HALFTONE_MODES,
  HALFTONE_SHAPES,
  MAX_PIXELS,
  MAX_SIZE,
  MIN_SIZE,
  RASTER_FORMATS,
  SHAPES,
  SVG_MODES,
  VIGNETTE_BLENDS,
  WARP2D_TYPES,
  type ColorLayer,
  type Effect,
  type EffectType,
  type ExportPrefs,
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

const EFFECT_ENUMS: Partial<Record<EffectType, Record<string, readonly string[]>>> = {
  warp2d: { type: WARP2D_TYPES },
  fluted: { profile: FLUTE_PROFILES },
  chromatic: { mode: CHROMATIC_MODES },
  glow: { blend: GLOW_BLENDS },
  vignette: { blend: VIGNETTE_BLENDS },
  halftone: { mode: HALFTONE_MODES, shape: HALFTONE_SHAPES },
  dither: { algorithm: DITHER_ALGORITHMS },
}

const isEffectType = (v: unknown): v is EffectType => EFFECT_TYPES.includes(v as EffectType)

const normalizeEffect = (type: EffectType, raw: unknown, id: string): Effect =>
  ({ id, kind: type, ...mergeInto(EFFECT_DEFAULTS[type], raw, EFFECT_ENUMS[type]) }) as Effect

/** Effects used to be one fixed slot per type; keep the enabled ones, in the order the old pipeline applied them. */
function migrateLegacyEffects(raw: Rec): Effect[] {
  return EFFECT_TYPES.flatMap((type) => {
    const section = raw[type]
    return isRec(section) && section.enabled === true ? [normalizeEffect(type, section, uid())] : []
  })
}

function normalizeEffects(raw: Rec, fallback: Effect[]): Effect[] {
  if (!Array.isArray(raw.effects)) return isLegacy(raw) ? migrateLegacyEffects(raw) : fallback
  const seen = new Set<string>()
  return raw.effects.filter(isRec).flatMap((e) => {
    if (!isEffectType(e.kind)) return []
    // Duplicate or missing ids would make drag-and-drop and edits hit the wrong entry.
    const id = typeof e.id === 'string' && e.id && !seen.has(e.id) ? e.id : uid()
    seen.add(id)
    return [normalizeEffect(e.kind, e, id)]
  })
}

const isLegacy = (raw: Rec) => EFFECT_TYPES.some((t) => isRec(raw[t]))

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
    version: 2,
    ...size,
    background: {
      hex: typeof bg.hex === 'string' ? (parseHex(bg.hex) ?? d.background.hex) : d.background.hex,
      transparent: typeof bg.transparent === 'boolean' ? bg.transparent : false,
    },
    blendSpace: BLEND_SPACES.includes(raw.blendSpace as never) ? (raw.blendSpace as Settings['blendSpace']) : d.blendSpace,
    seed: typeof raw.seed === 'number' && Number.isFinite(raw.seed) ? raw.seed : d.seed,
    layers,
    effects: normalizeEffects(raw, d.effects),
    effectsHidden: raw.effectsHidden === true,
  }
}

export const DEFAULT_EXPORT_PREFS: ExportPrefs = { format: 'png', quality: 0.92, scale: 1, svgMode: 'native' }

/**
 * Saved export preferences, validated. Older versions stored `format: 'svg'`; SVG is no longer a
 * choice of the image format row, so that (and any other unknown value) falls back to PNG.
 */
export function normalizeExportPrefs(raw: unknown): ExportPrefs {
  const d = DEFAULT_EXPORT_PREFS
  if (!isRec(raw)) return { ...d }
  const scale = typeof raw.scale === 'number' ? Math.round(raw.scale) : d.scale
  return {
    format: RASTER_FORMATS.includes(raw.format as never) ? (raw.format as ExportPrefs['format']) : d.format,
    quality: typeof raw.quality === 'number' && Number.isFinite(raw.quality) ? clamp(raw.quality, 0.1, 1) : d.quality,
    scale: clamp(scale, 1, 4),
    svgMode: SVG_MODES.includes(raw.svgMode as never) ? (raw.svgMode as ExportPrefs['svgMode']) : d.svgMode,
  }
}
