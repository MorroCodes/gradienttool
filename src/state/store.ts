import { create } from 'zustand'
import { isAnimatableField, isHexValue } from './animatable'
import { clampTime, dropOrphanTracks, evaluateTrack, findTrack, keyNear, moveKey, removeKey, roundTime, roundToStep, setKeyEase, setKeyValue, tracksOf, writeKey } from './animation'
import { createDefaultSettings, makeEffect, makeLayer, uid } from './defaults'
import { DEFAULT_EXPORT_PREFS, normalizeExportPrefs, normalizeMotionPrefs, normalizeSettings, normalizeSnapPrefs } from './normalize'
import { usePlayback } from './playback'
import {
  DEFAULT_EASING,
  DEFAULT_SNAP,
  MAX_DURATION,
  MAX_FPS,
  MAX_LABEL_LENGTH,
  MAX_TRACKS,
  MIN_DURATION,
  MIN_FPS,
  type ColorLayer,
  type Easing,
  type Effect,
  type EffectParams,
  type EffectType,
  type ExportPrefs,
  type MotionPrefs,
  type PreviewQuality,
  type Settings,
  type SnapPrefs,
  type Track,
  type TrackRange,
  type TrackTarget,
} from './types'

const DOC_KEY = 'gradienttool:doc:v1'
const PREFS_KEY = 'gradienttool:prefs:v1'
const HISTORY_LIMIT = 100
const COALESCE_MS = 700

export type QualitySetting = 'auto' | PreviewQuality
export type BenchmarkState = 'idle' | 'running' | 'done'

export interface Prefs {
  quality: QualitySetting
  resolvedQuality: PreviewQuality
  /** Identifies the device/backend the cached benchmark result belongs to. */
  benchmarkKey: string | null
  exportPrefs: ExportPrefs
  /** Timeline snapping: a preference, kept across reloads, not part of the document. */
  snap: SnapPrefs
}

const defaultPrefs = (): Prefs => ({
  quality: 'auto',
  resolvedQuality: 'medium',
  benchmarkKey: null,
  exportPrefs: { ...DEFAULT_EXPORT_PREFS },
  snap: { ...DEFAULT_SNAP },
})

const readJSON = (key: string): unknown => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

const loadPrefs = (): Prefs => {
  const base = defaultPrefs()
  const raw = readJSON(PREFS_KEY) as Partial<Prefs> | null
  if (!raw || typeof raw !== 'object') return base
  return {
    quality: raw.quality ?? base.quality,
    resolvedQuality: raw.resolvedQuality ?? base.resolvedQuality,
    benchmarkKey: raw.benchmarkKey ?? null,
    exportPrefs: normalizeExportPrefs(raw.exportPrefs),
    snap: normalizeSnapPrefs(raw.snap),
  }
}

const loadDocument = (): Settings => {
  const fromHash = readShareHash()
  if (fromHash) {
    // A shared link is a one-off import: keep it as the working document and drop the hash,
    // otherwise it would override every later edit on reload.
    try {
      localStorage.setItem(DOC_KEY, JSON.stringify(fromHash))
      history.replaceState(null, '', location.pathname + location.search)
    } catch {
      /* storage or history unavailable */
    }
    return fromHash
  }
  const raw = readJSON(DOC_KEY)
  return raw ? normalizeSettings(raw) : createDefaultSettings()
}

export const encodeShare = (s: Settings) => {
  const bytes = new TextEncoder().encode(JSON.stringify(s))
  // Spreading a big array into fromCharCode overflows the call stack, and a long timeline can be big.
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

const decodeShare = (hash: string): Settings | null => {
  try {
    const b64 = hash.replace(/-/g, '+').replace(/_/g, '/')
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
    const json = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
    return normalizeSettings(JSON.parse(json))
  } catch {
    return null
  }
}

function readShareHash(): Settings | null {
  if (typeof location === 'undefined') return null
  const m = /[#&]s=([^&]+)/.exec(location.hash)
  return m ? decodeShare(m[1]) : null
}

interface State {
  settings: Settings
  past: Settings[]
  future: Settings[]
  selectedLayerId: string | null
  prefs: Prefs
  benchmark: BenchmarkState
  benchmarkNonce: number
  /** True while the user drags a slider, handle or artboard edge. */
  interacting: boolean
  showHandles: boolean
  showRightPanel: boolean
  /** Which effect cards are open in the sidebar. */
  expandedEffects: Record<string, boolean>
  /** Render-scale multiplier applied while interacting if frames are slow. */
  interactionScale: number
  backend: 'webgpu' | 'webgl' | 'unknown'
  lastKey: string
  lastAt: number

  patchRoot: (partial: Partial<Settings>, key?: string) => void
  addEffect: (type: EffectType, index?: number) => string
  patchEffect: <T extends EffectType>(id: string, partial: Partial<EffectParams[T]>) => void
  removeEffect: (id: string) => void
  duplicateEffect: (id: string) => void
  setEffectsHidden: (hidden: boolean) => void
  armProperty: (target: TrackTarget, options?: { range?: TrackRange; label?: string }) => void
  disarmProperty: (trackId: string) => void
  addKeyAt: (trackId: string, t: number) => void
  moveKey: (trackId: string, fromT: number, toT: number) => void
  deleteKey: (trackId: string, t: number) => void
  setKeyEase: (trackId: string, t: number, ease: Easing) => void
  setKeyValue: (trackId: string, t: number, value: number | string) => void
  setDuration: (seconds: number) => void
  setFps: (fps: number) => void
  moveEffect: (id: string, toIndex: number) => void
  toggleEffectExpanded: (id: string) => void
  expandEffect: (id: string) => void
  patchBackground: (partial: Partial<Settings['background']>) => void
  setSize: (width: number, height: number) => void
  addLayer: (partial?: Partial<ColorLayer>) => void
  patchLayer: (id: string, partial: Partial<ColorLayer>) => void
  removeLayer: (id: string) => void
  duplicateLayer: (id: string) => void
  moveLayer: (id: string, toIndex: number) => void
  selectLayer: (id: string | null) => void
  replaceSettings: (s: Settings) => void
  undo: () => void
  redo: () => void
  setQuality: (q: QualitySetting) => void
  setResolvedQuality: (q: PreviewQuality) => void
  patchExport: (partial: Partial<ExportPrefs>) => void
  patchMotion: (partial: Partial<MotionPrefs>) => void
  setSnap: (partial: Partial<SnapPrefs>) => void
  setBenchmark: (b: BenchmarkState) => void
  setBackend: (b: 'webgpu' | 'webgl' | 'unknown') => void
  setBenchmarkKey: (key: string) => void
  rerunBenchmark: () => void
  setInteracting: (on: boolean) => void
  setShowHandles: (on: boolean) => void
  setShowRightPanel: (on: boolean) => void
  setInteractionScale: (scale: number) => void
}

const initial = loadDocument()

type Owner = 'layer' | 'effect'

const isNumberTrack = (track: Track) => typeof track.keys[0]?.value === 'number'

/** The value a track can hold for an edit, or null when the edit doesn't fit it (wrong type, not a colour). */
const trackValue = (track: Track, value: unknown): number | string | null => {
  if (isNumberTrack(track)) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return null
    return track.range ? Math.min(track.range.max, Math.max(track.range.min, value)) : value
  }
  return isHexValue(value) ? value.toLowerCase() : null
}

/**
 * Edits to a field that has a track don't change the field: they write a keyframe at the playhead.
 * Returns null when the patch touches no animated field, so every editing path (sliders, typed
 * numbers, the colour picker, dragging a colour handle) gets keyframing without knowing about it.
 */
function keyframeEdit(s: Settings, owner: Owner, id: string, partial: Record<string, unknown>) {
  const animated = s.timeline.tracks.filter((t) => t.target.owner === owner && t.target.id === id && t.target.field in partial)
  if (animated.length === 0) return null
  const playhead = usePlayback.getState().playhead
  const tolerance = 0.5 / s.timeline.fps
  const rest = { ...partial }
  let written: { trackId: string; t: number } | null = null
  const tracks = s.timeline.tracks.map((track) => {
    if (!animated.includes(track)) return track
    delete rest[track.target.field]
    const value = trackValue(track, partial[track.target.field])
    if (value === null) return track
    const keys = writeKey(track.keys, playhead, value, tolerance)
    written ??= { trackId: track.id, t: keyNear(keys, playhead, tolerance)?.t ?? roundTime(playhead) }
    return { ...track, keys }
  })
  return { tracks, rest, at: roundTime(playhead), written: written as { trackId: string; t: number } | null }
}

const withTimelineTracks = (s: Settings, tracks: Track[]): Settings => ({ ...s, timeline: { ...s.timeline, tracks } })

/** A duplicate of a layer or effect is animated the same way, with tracks of its own. */
const copyTracks = (s: Settings, owner: Owner, fromId: string, toId: string): Track[] =>
  tracksOf(s.timeline, owner, fromId)
    .slice(0, Math.max(0, MAX_TRACKS - s.timeline.tracks.length))
    .map((t) => ({ ...t, id: uid(), target: { ...t.target, id: toId }, keys: t.keys.map((k) => ({ ...k })) }))

export const useStore = create<State>((set, get) => {
  /** Applies a change, coalescing consecutive changes with the same key into one undo step. */
  const commit = (next: Settings, key: string) => {
    const { settings, past, lastKey, lastAt } = get()
    const now = Date.now()
    const coalesce = key === lastKey && now - lastAt < COALESCE_MS
    set({
      settings: next,
      past: coalesce ? past : [...past, settings].slice(-HISTORY_LIMIT),
      future: [],
      lastKey: key,
      lastAt: now,
    })
  }

  /** Replaces one track (or removes it when `edit` returns null) as a single undo step. */
  const editTrack = (trackId: string, edit: (track: Track) => Track | null, key: string) => {
    const s = get().settings
    const track = s.timeline.tracks.find((t) => t.id === trackId)
    if (!track) return
    const next = edit(track)
    if (next === track) return
    commit(withTimelineTracks(s, next ? s.timeline.tracks.map((t) => (t === track ? next : t)) : s.timeline.tracks.filter((t) => t !== track)), key)
  }

  return {
    settings: initial,
    past: [],
    future: [],
    selectedLayerId: initial.layers[0]?.id ?? null,
    prefs: loadPrefs(),
    benchmark: 'idle',
    benchmarkNonce: 0,
    interacting: false,
    showHandles: true,
    showRightPanel: true,
    expandedEffects: {},
    interactionScale: 1,
    backend: 'unknown',
    lastKey: '',
    lastAt: 0,

    patchRoot: (partial, key) => {
      // Replacing layers or effects wholesale (Randomise) takes their animations with them.
      commit(dropOrphanTracks({ ...get().settings, ...partial }), key ?? `root:${Object.keys(partial).join(',')}`)
      const { settings, selectedLayerId } = get()
      if (!settings.layers.some((l) => l.id === selectedLayerId)) set({ selectedLayerId: settings.layers[0]?.id ?? null })
    },
    addEffect: (type, index) => {
      const s = get().settings
      const effect = makeEffect(type)
      const effects = [...s.effects]
      effects.splice(index ?? effects.length, 0, effect)
      // A new effect is added to be seen, so adding one brings a hidden stack back.
      commit({ ...s, effects, effectsHidden: false }, `addfx:${effect.id}`)
      set((st) => ({ expandedEffects: { ...st.expandedEffects, [effect.id]: true } }))
      return effect.id
    },
    patchEffect: (id, partial) => {
      const s = get().settings
      const edit = keyframeEdit(s, 'effect', id, partial)
      if (edit) {
        usePlayback.getState().setPlaying(false)
        const effects = Object.keys(edit.rest).length ? s.effects.map((e) => (e.id === id ? ({ ...e, ...edit.rest } as Effect) : e)) : s.effects
        commit(withTimelineTracks({ ...s, effects }, edit.tracks), `kf:fx:${id}:${Object.keys(partial).join(',')}:${edit.at}`)
        usePlayback.getState().selectKey(edit.written)
        return
      }
      commit(
        { ...s, effects: s.effects.map((e) => (e.id === id ? ({ ...e, ...partial } as Effect) : e)) },
        `fx:${id}:${Object.keys(partial).join(',')}`,
      )
    },
    removeEffect: (id) => {
      const s = get().settings
      const gone = tracksOf(s.timeline, 'effect', id)
      commit(withTimelineTracks({ ...s, effects: s.effects.filter((e) => e.id !== id) }, s.timeline.tracks.filter((t) => !gone.includes(t))), `rmfx:${id}`)
    },
    duplicateEffect: (id) => {
      const s = get().settings
      const idx = s.effects.findIndex((e) => e.id === id)
      if (idx < 0) return
      const copy = { ...s.effects[idx], id: uid() } as Effect
      const effects = [...s.effects]
      effects.splice(idx + 1, 0, copy)
      commit(withTimelineTracks({ ...s, effects, effectsHidden: false }, [...s.timeline.tracks, ...copyTracks(s, 'effect', s.effects[idx].id, copy.id)]), `dupfx:${copy.id}`)
      set((st) => ({ expandedEffects: { ...st.expandedEffects, [copy.id]: true } }))
    },
    setEffectsHidden: (hidden) => {
      const s = get().settings
      if (s.effectsHidden === hidden) return
      // Each toggle is its own undo step, even when clicked quickly.
      commit({ ...s, effectsHidden: hidden }, `fxhidden:${uid()}`)
    },
    armProperty: (target, { range, label } = {}) => {
      const s = get().settings
      if (findTrack(s.timeline, target) || s.timeline.tracks.length >= MAX_TRACKS) return
      const item = (target.owner === 'layer' ? s.layers : s.effects).find((i) => i.id === target.id) as Record<string, unknown> | undefined
      const base = item?.[target.field]
      if (!isAnimatableField(target.field, base)) return
      const track: Track = {
        id: uid(),
        target,
        ...(typeof base === 'number' && range ? { range } : {}),
        ...(label ? { label: label.slice(0, MAX_LABEL_LENGTH) } : {}),
        keys: [{ t: clampTime(usePlayback.getState().playhead), value: base as number | string, ease: DEFAULT_EASING }],
      }
      commit(withTimelineTracks(s, [...s.timeline.tracks, track]), `arm:${track.id}`)
      usePlayback.getState().selectKey({ trackId: track.id, t: track.keys[0].t })
      // A new row must not appear inside a collapsed group where nobody sees it.
      usePlayback.getState().setGroupCollapsed(`${target.owner}:${target.id}`, false)
    },
    // Turning the clock off keeps the value the animation has at the playhead as the static value.
    disarmProperty: (trackId) => {
      const s = get().settings
      const track = s.timeline.tracks.find((t) => t.id === trackId)
      if (!track) return
      const at = evaluateTrack(track, usePlayback.getState().playhead)
      const { owner, id, field } = track.target
      const baked = typeof at === 'number' ? roundToStep(at, track.range) : at
      const bake = <T extends { id: string }>(items: T[]) => (baked === undefined ? items : items.map((i) => (i.id === id && typeof (i as Record<string, unknown>)[field] === typeof baked ? { ...i, [field]: baked } : i)))
      const next = withTimelineTracks(s, s.timeline.tracks.filter((t) => t !== track))
      commit(owner === 'layer' ? { ...next, layers: bake(s.layers) } : { ...next, effects: bake(s.effects) }, `disarm:${trackId}`)
      if (usePlayback.getState().selectedKey?.trackId === trackId) usePlayback.getState().selectKey(null)
    },
    addKeyAt: (trackId, t) => {
      editTrack(trackId, (track) => {
        const at = clampTime(t)
        const value = evaluateTrack(track, at)
        return value === undefined || keyNear(track.keys, at, 0.0005) ? track : { ...track, keys: writeKey(track.keys, at, value, 0) }
      }, `kfadd:${uid()}`)
    },
    moveKey: (trackId, fromT, toT) => editTrack(trackId, (track) => (clampTime(toT) === fromT ? track : { ...track, keys: moveKey(track.keys, fromT, toT) }), `kfmove:${uid()}`),
    deleteKey: (trackId, t) => {
      const track = get().settings.timeline.tracks.find((x) => x.id === trackId)
      if (!track) return
      // The last key is the animation itself: removing it turns the clock off.
      if (track.keys.length <= 1) get().disarmProperty(trackId)
      else editTrack(trackId, (tr) => ({ ...tr, keys: removeKey(tr.keys, t) }), `kfdel:${uid()}`)
    },
    setKeyEase: (trackId, t, ease) => editTrack(trackId, (track) => ({ ...track, keys: setKeyEase(track.keys, t, ease) }), `kfease:${trackId}:${t}`),
    setKeyValue: (trackId, t, value) =>
      editTrack(
        trackId,
        (track) => {
          const v = trackValue(track, value)
          return v === null ? track : { ...track, keys: setKeyValue(track.keys, t, v) }
        },
        `kfval:${trackId}:${t}`,
      ),
    setDuration: (seconds) => {
      const s = get().settings
      if (!Number.isFinite(seconds)) return
      const duration = Math.min(MAX_DURATION, Math.max(MIN_DURATION, roundTime(seconds)))
      if (duration !== s.timeline.duration) commit({ ...s, timeline: { ...s.timeline, duration } }, 'duration')
    },
    setFps: (fps) => {
      const s = get().settings
      if (!Number.isFinite(fps)) return
      const next = Math.min(MAX_FPS, Math.max(MIN_FPS, Math.round(fps)))
      if (next !== s.timeline.fps) commit({ ...s, timeline: { ...s.timeline, fps: next } }, 'fps')
    },
    moveEffect: (id, toIndex) => {
      const s = get().settings
      const from = s.effects.findIndex((e) => e.id === id)
      if (from < 0) return
      const to = Math.max(0, Math.min(s.effects.length - 1, toIndex))
      if (from === to) return
      const effects = [...s.effects]
      const [item] = effects.splice(from, 1)
      effects.splice(to, 0, item)
      commit({ ...s, effects }, `movefx:${id}:${Date.now()}`)
    },
    expandEffect: (id) => set((st) => (st.expandedEffects[id] ? st : { expandedEffects: { ...st.expandedEffects, [id]: true } })),
    toggleEffectExpanded: (id) => set((st) => ({ expandedEffects: { ...st.expandedEffects, [id]: !st.expandedEffects[id] } })),
    patchBackground: (partial) => {
      const s = get().settings
      commit({ ...s, background: { ...s.background, ...partial } }, `bg:${Object.keys(partial).join(',')}`)
    },
    setSize: (width, height) => commit({ ...get().settings, width, height }, 'size'),
    addLayer: (partial) => {
      const s = get().settings
      const layer = makeLayer({
        hex: '#ff8a3d',
        x: 0.5,
        y: 0.5,
        size: 0.4,
        ...partial,
      })
      commit({ ...s, layers: [...s.layers, layer] }, `add:${layer.id}`)
      set({ selectedLayerId: layer.id })
    },
    patchLayer: (id, partial) => {
      const s = get().settings
      const edit = keyframeEdit(s, 'layer', id, partial)
      if (edit) {
        // The playhead must not run away from under an edit.
        usePlayback.getState().setPlaying(false)
        const layers = Object.keys(edit.rest).length ? s.layers.map((l) => (l.id === id ? { ...l, ...edit.rest } : l)) : s.layers
        commit(withTimelineTracks({ ...s, layers }, edit.tracks), `kf:layer:${id}:${Object.keys(partial).join(',')}:${edit.at}`)
        usePlayback.getState().selectKey(edit.written)
        return
      }
      commit(
        { ...s, layers: s.layers.map((l) => (l.id === id ? { ...l, ...partial } : l)) },
        `layer:${id}:${Object.keys(partial).join(',')}`,
      )
    },
    removeLayer: (id) => {
      const s = get().settings
      const layers = s.layers.filter((l) => l.id !== id)
      const gone = tracksOf(s.timeline, 'layer', id)
      commit(withTimelineTracks({ ...s, layers }, s.timeline.tracks.filter((t) => !gone.includes(t))), `rm:${id}`)
      if (get().selectedLayerId === id) set({ selectedLayerId: layers[layers.length - 1]?.id ?? null })
    },
    duplicateLayer: (id) => {
      const s = get().settings
      const idx = s.layers.findIndex((l) => l.id === id)
      if (idx < 0) return
      const copy = { ...s.layers[idx], id: uid(), x: Math.min(1, s.layers[idx].x + 0.05), y: Math.min(1, s.layers[idx].y + 0.05) }
      const layers = [...s.layers]
      layers.splice(idx + 1, 0, copy)
      commit(withTimelineTracks({ ...s, layers }, [...s.timeline.tracks, ...copyTracks(s, 'layer', s.layers[idx].id, copy.id)]), `dup:${copy.id}`)
      set({ selectedLayerId: copy.id })
    },
    moveLayer: (id, toIndex) => {
      const s = get().settings
      const from = s.layers.findIndex((l) => l.id === id)
      if (from < 0) return
      const to = Math.max(0, Math.min(s.layers.length - 1, toIndex))
      if (from === to) return
      const layers = [...s.layers]
      const [item] = layers.splice(from, 1)
      layers.splice(to, 0, item)
      commit({ ...s, layers }, `move:${id}:${Date.now()}`)
    },
    selectLayer: (id) => set({ selectedLayerId: id }),
    replaceSettings: (s) => {
      commit(s, `replace:${Date.now()}`)
      set({ selectedLayerId: s.layers[0]?.id ?? null })
    },
    undo: () => {
      const { past, settings, future, selectedLayerId } = get()
      if (!past.length) return
      const prev = past[past.length - 1]
      set({
        settings: prev,
        past: past.slice(0, -1),
        future: [settings, ...future].slice(0, HISTORY_LIMIT),
        lastKey: '',
        selectedLayerId: prev.layers.some((l) => l.id === selectedLayerId) ? selectedLayerId : (prev.layers[0]?.id ?? null),
      })
    },
    redo: () => {
      const { past, settings, future, selectedLayerId } = get()
      if (!future.length) return
      const next = future[0]
      set({
        settings: next,
        past: [...past, settings].slice(-HISTORY_LIMIT),
        future: future.slice(1),
        lastKey: '',
        selectedLayerId: next.layers.some((l) => l.id === selectedLayerId) ? selectedLayerId : (next.layers[0]?.id ?? null),
      })
    },
    setQuality: (quality) => set((st) => ({ prefs: { ...st.prefs, quality } })),
    setResolvedQuality: (resolvedQuality) => set((st) => ({ prefs: { ...st.prefs, resolvedQuality } })),
    patchExport: (partial) => set((st) => ({ prefs: { ...st.prefs, exportPrefs: { ...st.prefs.exportPrefs, ...partial } } })),
    patchMotion: (partial) => set((st) => ({ prefs: { ...st.prefs, exportPrefs: { ...st.prefs.exportPrefs, motion: normalizeMotionPrefs({ ...st.prefs.exportPrefs.motion, ...partial }) } } })),
    setSnap: (partial) => set((st) => ({ prefs: { ...st.prefs, snap: normalizeSnapPrefs({ ...st.prefs.snap, ...partial }) } })),
    setBenchmark: (benchmark) => set({ benchmark }),
    setBackend: (backend) => set({ backend }),
    setBenchmarkKey: (benchmarkKey) => set((st) => ({ prefs: { ...st.prefs, benchmarkKey } })),
    rerunBenchmark: () => set((st) => ({ benchmarkNonce: st.benchmarkNonce + 1 })),
    setInteracting: (interacting) => set({ interacting }),
    setShowHandles: (showHandles) => set({ showHandles }),
    setShowRightPanel: (showRightPanel) => set({ showRightPanel }),
    setInteractionScale: (interactionScale) => set({ interactionScale }),
  }
})

/** Effective tier the renderer should use right now. */
export const selectQuality = (s: State): PreviewQuality => (s.prefs.quality === 'auto' ? s.prefs.resolvedQuality : s.prefs.quality)

if (typeof window !== 'undefined') {
  let docTimer: number | undefined
  useStore.subscribe((s, prev) => {
    if (s.settings !== prev.settings) {
      window.clearTimeout(docTimer)
      docTimer = window.setTimeout(() => {
        try {
          localStorage.setItem(DOC_KEY, JSON.stringify(s.settings))
        } catch {
          /* storage unavailable */
        }
      }, 300)
    }
    if (s.prefs !== prev.prefs) {
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(s.prefs))
      } catch {
        /* storage unavailable */
      }
    }
  })
}
