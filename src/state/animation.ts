import { isAnimatableField, trackFloor } from './animatable'
import { ease } from './easing'
import { mixHex } from './oklab'
import { DEFAULT_EASING, MAX_DURATION, type Easing, type Keyframe, type Settings, type SnapPrefs, type Timeline, type Track, type TrackRange, type TrackTarget } from './types'

/** Seconds, to the millisecond: keys and the playhead never carry float noise. */
export const roundTime = (t: number): number => Math.round(t * 1000) / 1000

export const clampTime = (t: number, max = MAX_DURATION): number => roundTime(Math.min(max, Math.max(0, Number.isFinite(t) ? t : 0)))

/** Nearest frame on the grid. */
export const snapToFrame = (t: number, fps: number): number => roundTime(Math.round(t * fps) / fps)

/** Nearest snap point, or just the millisecond when snapping is off, which is how a keyframe is placed precisely. */
export const snapToGrid = (t: number, snap: SnapPrefs): number => (snap.enabled && snap.perSecond > 0 ? roundTime(Math.round(t * snap.perSecond) / snap.perSecond) : roundTime(t))

const clampRange = (v: number, range?: TrackRange): number => (range ? Math.min(range.max, Math.max(range.min, v)) : v)

/** Rounds to what the slider the track was armed from could have produced, so a baked value looks like one you set by hand. */
export function roundToStep(v: number, range?: TrackRange): number {
  if (!range || !(range.step > 0)) return v
  const stepped = range.min + Math.round((v - range.min) / range.step) * range.step
  const decimals = Math.max(0, Math.min(8, Math.ceil(-Math.log10(range.step) - 1e-9)))
  return clampRange(Number(stepped.toFixed(decimals)), range)
}

export const sameTarget = (a: TrackTarget, b: TrackTarget): boolean => a.owner === b.owner && a.id === b.id && a.field === b.field

export const findTrack = (timeline: Timeline, target: TrackTarget): Track | undefined => timeline.tracks.find((t) => sameTarget(t.target, target))

/** The key within `tolerance` seconds of `t`, if any. */
export const keyNear = (keys: readonly Keyframe[], t: number, tolerance: number): Keyframe | undefined => {
  let best: Keyframe | undefined
  for (const k of keys) if (Math.abs(k.t - t) <= tolerance && (!best || Math.abs(k.t - t) < Math.abs(best.t - t))) best = k
  return best
}

/** The value of a track at time `t`: holds before the first and after the last key, eases between keys. */
export function evaluateTrack(track: Track, t: number): number | string | undefined {
  const { keys, range } = track
  if (keys.length === 0) return undefined
  const first = keys[0]
  const last = keys[keys.length - 1]
  if (t <= first.t) return first.value
  if (t >= last.t) return last.value

  let lo = 0
  let hi = keys.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (keys[mid].t <= t) lo = mid
    else hi = mid
  }
  const a = keys[lo]
  const b = keys[hi]
  if (typeof a.value !== typeof b.value || b.t <= a.t) return a.value
  const k = ease(a.ease, (t - a.t) / (b.t - a.t))
  if (typeof a.value === 'number' && typeof b.value === 'number') return clampRange(a.value + (b.value - a.value) * k, range)
  return mixHex(a.value as string, b.value as string, k)
}

/**
 * The easing a key added at `t` starts with: that of the key before it, so picking an easing carries
 * on along the property. A key placed before all the others takes the first one's, and the first
 * key of a property is linear.
 */
export function easeForNewKey(keys: readonly Keyframe[], t: number): Easing {
  let before: Keyframe | undefined
  for (const k of keys) if (k.t < t) before = k
  return (before ?? keys[0])?.ease ?? DEFAULT_EASING
}

/** Writes `value` at time `t`: updates the key already there (within `tolerance`), or inserts a new one. Returns a new array. */
export function writeKey(keys: readonly Keyframe[], t: number, value: number | string, tolerance: number, ease?: Easing): Keyframe[] {
  const existing = keyNear(keys, t, tolerance)
  if (existing) return keys.map((k) => (k === existing ? { ...k, value } : k))
  return [...keys, { t: roundTime(t), value, ease: ease ?? easeForNewKey(keys, t) }].sort((a, b) => a.t - b.t)
}

/** Moves the key at `fromT` to `toT`. A key already at `toT` is replaced. */
export function moveKey(keys: readonly Keyframe[], fromT: number, toT: number): Keyframe[] {
  const moving = keys.find((k) => k.t === fromT)
  if (!moving) return [...keys]
  const to = clampTime(toT)
  return [...keys.filter((k) => k !== moving && k.t !== to), { ...moving, t: to }].sort((a, b) => a.t - b.t)
}

export const removeKey = (keys: readonly Keyframe[], t: number): Keyframe[] => keys.filter((k) => k.t !== t)

export const setKeyEase = (keys: readonly Keyframe[], t: number, ease: Easing): Keyframe[] => keys.map((k) => (k.t === t ? { ...k, ease } : k))

export const setKeyValue = (keys: readonly Keyframe[], t: number, value: number | string): Keyframe[] => keys.map((k) => (k.t === t ? { ...k, value } : k))

/**
 * The one place where time becomes values. Returns `settings` itself when nothing is animated;
 * otherwise a copy in which only the animated layers and effects are replaced, with every animated
 * field set to its value at `t`. A track whose target is gone, or whose value has the wrong type, is ignored.
 */
export function resolveSettings(s: Settings, t: number): Settings {
  const { tracks } = s.timeline
  if (tracks.length === 0) return s

  const byOwner = { layer: new Map<string, Track[]>(), effect: new Map<string, Track[]>() }
  for (const track of tracks) {
    const list = byOwner[track.target.owner].get(track.target.id)
    if (list) list.push(track)
    else byOwner[track.target.owner].set(track.target.id, [track])
  }

  const layers = byOwner.layer.size ? mapKeepingIdentity(s.layers, (l) => resolveItem(l, 'layer', byOwner.layer.get(l.id), t)) : s.layers
  const effects = byOwner.effect.size ? mapKeepingIdentity(s.effects, (e) => resolveItem(e, 'effect', byOwner.effect.get(e.id), t)) : s.effects
  return layers === s.layers && effects === s.effects ? s : { ...s, layers, effects }
}

/** One layer or effect with its animated fields set to their value at `t`; the same object when `own` has nothing to apply. */
export function resolveItem<T extends { id: string }>(item: T, owner: 'layer' | 'effect', own: readonly Track[] | undefined, t: number): T {
  if (!own) return item
  let out: Record<string, unknown> | null = null
  for (const track of own) {
    const { field } = track.target
    const base = (item as Record<string, unknown>)[field]
    if (!isAnimatableField(field, base)) continue
    let value = evaluateTrack(track, t)
    if (value === undefined || typeof value !== typeof base) continue
    if (typeof value === 'number') {
      const floor = trackFloor(owner, (item as { kind?: string }).kind, field)
      if (floor !== undefined) value = Math.max(value, floor)
    }
    out ??= { ...item }
    out[field] = value
  }
  return (out as T | null) ?? item
}

/** `map`, but returns the input array itself when no element changed. */
function mapKeepingIdentity<T>(items: T[], fn: (item: T) => T): T[] {
  let changed = false
  const out = items.map((item) => {
    const next = fn(item)
    if (next !== item) changed = true
    return next
  })
  return changed ? out : items
}

/** The settings without the tracks whose layer or effect no longer exists; the same object when there are none. */
export function dropOrphanTracks(s: Settings): Settings {
  const layers = new Set(s.layers.map((l) => l.id))
  const effects = new Set(s.effects.map((e) => e.id))
  const tracks = s.timeline.tracks.filter((t) => (t.target.owner === 'layer' ? layers : effects).has(t.target.id))
  return tracks.length === s.timeline.tracks.length ? s : { ...s, timeline: { ...s.timeline, tracks } }
}

/** Tracks that belong to a layer or an effect, for cascading deletes and duplicates. */
export const tracksOf = (timeline: Timeline, owner: 'layer' | 'effect', id: string): Track[] => timeline.tracks.filter((t) => t.target.owner === owner && t.target.id === id)
