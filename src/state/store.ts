import { create } from 'zustand'
import { createDefaultSettings, makeEffect, makeLayer, uid } from './defaults'
import { DEFAULT_EXPORT_PREFS, normalizeExportPrefs, normalizeSettings } from './normalize'
import type { ColorLayer, Effect, EffectParams, EffectType, ExportPrefs, PreviewQuality, Settings } from './types'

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
}

const defaultPrefs = (): Prefs => ({
  quality: 'auto',
  resolvedQuality: 'medium',
  benchmarkKey: null,
  exportPrefs: { ...DEFAULT_EXPORT_PREFS },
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
  const json = JSON.stringify(s)
  return btoa(String.fromCharCode(...new TextEncoder().encode(json)))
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
  moveEffect: (id: string, toIndex: number) => void
  toggleEffectExpanded: (id: string) => void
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
      commit({ ...get().settings, ...partial }, key ?? `root:${Object.keys(partial).join(',')}`)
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
      commit(
        { ...s, effects: s.effects.map((e) => (e.id === id ? ({ ...e, ...partial } as Effect) : e)) },
        `fx:${id}:${Object.keys(partial).join(',')}`,
      )
    },
    removeEffect: (id) => {
      const s = get().settings
      commit({ ...s, effects: s.effects.filter((e) => e.id !== id) }, `rmfx:${id}`)
    },
    duplicateEffect: (id) => {
      const s = get().settings
      const idx = s.effects.findIndex((e) => e.id === id)
      if (idx < 0) return
      const copy = { ...s.effects[idx], id: uid() } as Effect
      const effects = [...s.effects]
      effects.splice(idx + 1, 0, copy)
      commit({ ...s, effects, effectsHidden: false }, `dupfx:${copy.id}`)
      set((st) => ({ expandedEffects: { ...st.expandedEffects, [copy.id]: true } }))
    },
    setEffectsHidden: (hidden) => {
      const s = get().settings
      if (s.effectsHidden === hidden) return
      // Each toggle is its own undo step, even when clicked quickly.
      commit({ ...s, effectsHidden: hidden }, `fxhidden:${uid()}`)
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
      commit(
        { ...s, layers: s.layers.map((l) => (l.id === id ? { ...l, ...partial } : l)) },
        `layer:${id}:${Object.keys(partial).join(',')}`,
      )
    },
    removeLayer: (id) => {
      const s = get().settings
      const layers = s.layers.filter((l) => l.id !== id)
      commit({ ...s, layers }, `rm:${id}`)
      if (get().selectedLayerId === id) set({ selectedLayerId: layers[layers.length - 1]?.id ?? null })
    },
    duplicateLayer: (id) => {
      const s = get().settings
      const idx = s.layers.findIndex((l) => l.id === id)
      if (idx < 0) return
      const copy = { ...s.layers[idx], id: uid(), x: Math.min(1, s.layers[idx].x + 0.05), y: Math.min(1, s.layers[idx].y + 0.05) }
      const layers = [...s.layers]
      layers.splice(idx + 1, 0, copy)
      commit({ ...s, layers }, `dup:${copy.id}`)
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
