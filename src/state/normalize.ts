import { isAnimatableField, isHexValue } from './animatable'
import { clampTime, roundTime } from './animation'
import { createDefaultSettings, createTimeline, EFFECT_DEFAULTS, makeLayer, uid } from './defaults'
import {
  BLEND_MODES,
  DEFAULT_EASING,
  DEFAULT_MOTION,
  DEFAULT_SNAP,
  EASINGS,
  GIF_FPS,
  GIF_SCALES,
  BLEND_SPACES,
  CHROMATIC_MODES,
  DITHER_ALGORITHMS,
  EFFECT_TYPES,
  FLUTE_PROFILES,
  GLOW_BLENDS,
  HALFTONE_MODES,
  HALFTONE_SHAPES,
  MAX_DURATION,
  MAX_FPS,
  MAX_KEYS_PER_TRACK,
  MAX_LABEL_LENGTH,
  MAX_PIXELS,
  MAX_FONT_NAME_LENGTH,
  MAX_SIZE,
  MAX_TEXT_LENGTH,
  MAX_TEXT_LINES,
  MAX_TRACKS,
  MIN_DURATION,
  MIN_FPS,
  MIN_SIZE,
  MOTION_FORMATS,
  RASTER_FORMATS,
  SHAPES,
  SNAP_RATES,
  SVG_MODES,
  TEXT_ALIGNS,
  VIDEO_SCALES,
  VIGNETTE_BLENDS,
  WARP2D_TYPES,
  type ColorLayer,
  type Effect,
  type EffectType,
  type ExportPrefs,
  type Keyframe,
  type MotionPrefs,
  type Settings,
  type SnapPrefs,
  type Timeline,
  type Track,
  type TrackRange,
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

const stripControl = (s: string, keep = -1): string =>
  Array.from(s)
    .filter((ch) => {
      const c = ch.codePointAt(0)!
      return (c >= 32 && c !== 127) || c === keep
    })
    .join('')

/** Text as typed: newlines kept, other control characters dropped, length and line count capped. */
export const sanitizeText = (raw: string): string =>
  stripControl(raw.replace(/\r\n?/g, '\n'), 10)
    .slice(0, MAX_TEXT_LENGTH)
    .split('\n')
    .slice(0, MAX_TEXT_LINES)
    .join('\n')

/** A font name ends up in CSS and SVG attributes, so keep it to one short line of printable characters. */
export const sanitizeFontName = (raw: string): string => stripControl(raw).trim().slice(0, MAX_FONT_NAME_LENGTH)

const EFFECT_ENUMS: Partial<Record<EffectType, Record<string, readonly string[]>>> = {
  text: { align: TEXT_ALIGNS, blend: BLEND_MODES },
  warp2d: { type: WARP2D_TYPES },
  fluted: { profile: FLUTE_PROFILES },
  chromatic: { mode: CHROMATIC_MODES },
  glow: { blend: GLOW_BLENDS },
  vignette: { blend: VIGNETTE_BLENDS },
  halftone: { mode: HALFTONE_MODES, shape: HALFTONE_SHAPES },
  dither: { algorithm: DITHER_ALGORITHMS },
}

const isEffectType = (v: unknown): v is EffectType => EFFECT_TYPES.includes(v as EffectType)

function normalizeText(t: Effect<'text'>): Effect<'text'> {
  return {
    ...t,
    text: sanitizeText(t.text),
    font: sanitizeFontName(t.font) || EFFECT_DEFAULTS.text.font,
    size: clamp(t.size, 1, 2000),
    letterSpacing: clamp(t.letterSpacing, -1, 4),
    lineHeight: clamp(t.lineHeight, 0.2, 5),
    x: clamp(t.x, -10, 11),
    y: clamp(t.y, -10, 11),
    opacity: clamp(t.opacity, 0, 1),
  }
}

const normalizeEffect = (type: EffectType, raw: unknown, id: string): Effect => {
  const effect = { id, kind: type, ...mergeInto(EFFECT_DEFAULTS[type], raw, EFFECT_ENUMS[type]) } as Effect
  return effect.kind === 'text' ? normalizeText(effect) : effect
}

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

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function normalizeRange(raw: unknown): TrackRange | undefined {
  if (!isRec(raw) || !finite(raw.min) || !finite(raw.max) || !finite(raw.step) || raw.min >= raw.max || raw.step <= 0) return undefined
  return { min: raw.min, max: raw.max, step: raw.step }
}

function normalizeKeys(raw: unknown, isColor: boolean, range: TrackRange | undefined): Keyframe[] {
  if (!Array.isArray(raw)) return []
  const byTime = new Map<number, Keyframe>()
  for (const k of raw.slice(0, MAX_KEYS_PER_TRACK).filter(isRec)) {
    if (!finite(k.t)) continue
    const value = isColor ? (typeof k.value === 'string' ? parseHex(k.value) : null) : finite(k.value) ? (range ? clamp(k.value, range.min, range.max) : k.value) : null
    if (value === null) continue
    const t = clampTime(k.t)
    // Two keys at one time can't both hold: the later one wins.
    byTime.set(t, { t, value, ease: EASINGS.includes(k.ease as never) ? (k.ease as Keyframe['ease']) : DEFAULT_EASING })
  }
  return [...byTime.values()].sort((a, b) => a.t - b.t)
}

/** Keeps only tracks that point at an existing, animatable field of a layer or effect and still have keys. */
function normalizeTimeline(raw: unknown, layers: ColorLayer[], effects: Effect[]): Timeline {
  const d = createTimeline()
  if (!isRec(raw)) return d
  const items = { layer: new Map<string, Record<string, unknown>>(layers.map((l) => [l.id, l as unknown as Record<string, unknown>])), effect: new Map<string, Record<string, unknown>>(effects.map((e) => [e.id, e as unknown as Record<string, unknown>])) }
  const seenIds = new Set<string>()
  const seenTargets = new Set<string>()
  const tracks: Track[] = []

  for (const t of Array.isArray(raw.tracks) ? raw.tracks.slice(0, MAX_TRACKS) : []) {
    if (!isRec(t) || !isRec(t.target)) continue
    const { owner, id, field } = t.target
    if ((owner !== 'layer' && owner !== 'effect') || typeof id !== 'string' || typeof field !== 'string') continue
    const base = items[owner].get(id)?.[field]
    if (!isAnimatableField(field, base)) continue
    const targetKey = `${owner}:${id}:${field}`
    if (seenTargets.has(targetKey)) continue
    const isColor = isHexValue(base)
    const range = isColor ? undefined : normalizeRange(t.range)
    const keys = normalizeKeys(t.keys, isColor, range)
    if (keys.length === 0) continue
    const trackId = typeof t.id === 'string' && t.id && !seenIds.has(t.id) ? t.id : uid()
    seenIds.add(trackId)
    seenTargets.add(targetKey)
    const label = typeof t.label === 'string' ? t.label.trim().slice(0, MAX_LABEL_LENGTH) : ''
    tracks.push({ id: trackId, target: { owner, id, field }, ...(range ? { range } : {}), ...(label ? { label } : {}), keys })
  }

  return {
    duration: finite(raw.duration) ? clamp(roundTime(raw.duration), MIN_DURATION, MAX_DURATION) : d.duration,
    fps: finite(raw.fps) ? clamp(Math.round(raw.fps), MIN_FPS, MAX_FPS) : d.fps,
    tracks,
  }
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

  const effects = normalizeEffects(raw, d.effects)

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
    effects,
    effectsHidden: raw.effectsHidden === true,
    timeline: normalizeTimeline(raw.timeline, layers, effects),
  }
}

/** Saved snapping preferences, validated. */
export function normalizeSnapPrefs(raw: unknown): SnapPrefs {
  const d = DEFAULT_SNAP
  if (!isRec(raw)) return { ...d }
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : d.enabled,
    perSecond: SNAP_RATES.includes(raw.perSecond as never) ? (raw.perSecond as number) : d.perSecond,
  }
}

/** Saved animated-export preferences, validated: every choice must be one the panel offers. */
export function normalizeMotionPrefs(raw: unknown): MotionPrefs {
  const d = DEFAULT_MOTION
  if (!isRec(raw)) return { ...d }
  const pick = <T extends number>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback)
  return {
    format: MOTION_FORMATS.includes(raw.format as never) ? (raw.format as MotionPrefs['format']) : d.format,
    quality: typeof raw.quality === 'number' && Number.isFinite(raw.quality) ? clamp(raw.quality, 0.1, 1) : d.quality,
    videoScale: pick(raw.videoScale, VIDEO_SCALES, d.videoScale),
    gifScale: pick(raw.gifScale, GIF_SCALES, d.gifScale),
    gifFps: pick(raw.gifFps, GIF_FPS, d.gifFps),
    gifDither: typeof raw.gifDither === 'boolean' ? raw.gifDither : d.gifDither,
  }
}

export const DEFAULT_EXPORT_PREFS: ExportPrefs = { format: 'png', quality: 0.92, scale: 1, svgMode: 'native', motion: DEFAULT_MOTION }

/**
 * Saved export preferences, validated. Older versions stored `format: 'svg'`; SVG is no longer a
 * choice of the image format row, so that (and any other unknown value) falls back to PNG.
 */
export function normalizeExportPrefs(raw: unknown): ExportPrefs {
  const d = DEFAULT_EXPORT_PREFS
  if (!isRec(raw)) return { ...d, motion: { ...d.motion } }
  const scale = typeof raw.scale === 'number' ? Math.round(raw.scale) : d.scale
  return {
    format: RASTER_FORMATS.includes(raw.format as never) ? (raw.format as ExportPrefs['format']) : d.format,
    quality: typeof raw.quality === 'number' && Number.isFinite(raw.quality) ? clamp(raw.quality, 0.1, 1) : d.quality,
    scale: clamp(scale, 1, 4),
    svgMode: SVG_MODES.includes(raw.svgMode as never) ? (raw.svgMode as ExportPrefs['svgMode']) : d.svgMode,
    motion: normalizeMotionPrefs(raw.motion),
  }
}
