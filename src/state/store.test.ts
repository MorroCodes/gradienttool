import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultSettings } from './defaults'
import { encodeShare, useStore } from './store'
import { normalizeSettings } from './normalize'
import type { Effect } from './types'

const reset = () => useStore.setState({ settings: createDefaultSettings(), past: [], future: [], lastKey: '', lastAt: 0, selectedLayerId: 'blue', expandedEffects: {} })

const glowOf = (s: ReturnType<typeof useStore.getState>['settings']) => s.effects.find((e) => e.id === 'fx-glow') as Effect<'glow'>

describe('history', () => {
  beforeEach(reset)

  it('coalesces rapid changes to the same field into one undo step', () => {
    const { patchEffect, undo } = useStore.getState()
    patchEffect('fx-glow', { intensity: 0.1 })
    patchEffect('fx-glow', { intensity: 0.2 })
    patchEffect('fx-glow', { intensity: 0.3 })
    expect(useStore.getState().past).toHaveLength(1)
    undo()
    expect(glowOf(useStore.getState().settings).intensity).toBe(glowOf(createDefaultSettings()).intensity)
  })

  it('keeps separate steps for different fields', () => {
    const { patchEffect } = useStore.getState()
    patchEffect('fx-glow', { intensity: 0.1 })
    patchEffect('fx-glow', { radius: 0.2 })
    expect(useStore.getState().past).toHaveLength(2)
  })

  it('splits steps for the same field when enough time has passed', () => {
    vi.useFakeTimers()
    const { patchEffect } = useStore.getState()
    patchEffect('fx-glow', { intensity: 0.1 })
    vi.advanceTimersByTime(2000)
    patchEffect('fx-glow', { intensity: 0.2 })
    vi.useRealTimers()
    expect(useStore.getState().past).toHaveLength(2)
  })

  it('redo restores and a new change clears the redo stack', () => {
    const { patchEffect, patchRoot, undo, redo } = useStore.getState()
    patchEffect('fx-glow', { intensity: 0.9 })
    undo()
    redo()
    expect(glowOf(useStore.getState().settings).intensity).toBe(0.9)
    undo()
    patchRoot({ seed: 3 })
    expect(useStore.getState().future).toHaveLength(0)
  })
})

describe('effect stack', () => {
  beforeEach(reset)
  const kinds = () => useStore.getState().settings.effects.map((e) => e.kind)

  it('adds effects at the end, or at a position, and opens the new card', () => {
    const { addEffect } = useStore.getState()
    const id = addEffect('fluted')
    expect(kinds()).toEqual(['warp2d', 'glow', 'grain', 'fluted'])
    expect(useStore.getState().expandedEffects[id]).toBe(true)
    addEffect('glitch', 0)
    expect(kinds()[0]).toBe('glitch')
  })

  it('allows the same effect more than once, each with its own parameters', () => {
    const { addEffect, patchEffect } = useStore.getState()
    const a = addEffect('glow')
    patchEffect(a, { intensity: 2.5 })
    const glows = useStore.getState().settings.effects.filter((e) => e.kind === 'glow') as Effect<'glow'>[]
    expect(glows).toHaveLength(2)
    expect(glows.map((g) => g.intensity)).toEqual([glowOf(createDefaultSettings()).intensity, 2.5])
    expect(new Set(glows.map((g) => g.id)).size).toBe(2)
  })

  it('duplicates an effect right after the original with a fresh id', () => {
    const { duplicateEffect } = useStore.getState()
    duplicateEffect('fx-warp')
    const { effects } = useStore.getState().settings
    expect(effects.map((e) => e.kind)).toEqual(['warp2d', 'warp2d', 'glow', 'grain'])
    expect(effects[1].id).not.toBe('fx-warp')
  })

  it('reorders effects', () => {
    const { moveEffect } = useStore.getState()
    moveEffect('fx-grain', 0)
    expect(kinds()).toEqual(['grain', 'warp2d', 'glow'])
    moveEffect('fx-grain', 99)
    expect(kinds()).toEqual(['warp2d', 'glow', 'grain'])
  })

  it('removes effects and undoes the removal', () => {
    const { removeEffect, undo } = useStore.getState()
    removeEffect('fx-glow')
    expect(kinds()).toEqual(['warp2d', 'grain'])
    undo()
    expect(kinds()).toEqual(['warp2d', 'glow', 'grain'])
  })

  it('hides and shows the whole stack as one undoable step each, keeping every effect as it was', () => {
    const before = useStore.getState().settings.effects
    useStore.getState().setEffectsHidden(true)
    useStore.getState().setEffectsHidden(false)
    useStore.getState().setEffectsHidden(true)
    const s = useStore.getState()
    expect(s.settings.effectsHidden).toBe(true)
    expect(s.settings.effects).toBe(before)
    expect(s.past).toHaveLength(3)
    s.undo()
    expect(useStore.getState().settings.effectsHidden).toBe(false)
  })

  it('does nothing when the stack is already in the requested state', () => {
    useStore.getState().setEffectsHidden(false)
    expect(useStore.getState().past).toHaveLength(0)
  })

  it('keeps individually switched-off effects off when the stack comes back', () => {
    useStore.getState().patchEffect('fx-glow', { enabled: false })
    useStore.getState().setEffectsHidden(true)
    useStore.getState().setEffectsHidden(false)
    expect(useStore.getState().settings.effects.map((e) => e.enabled)).toEqual([true, false, true])
  })

  it('shows a hidden stack again when an effect is added or duplicated, since you add it to see it', () => {
    useStore.getState().setEffectsHidden(true)
    useStore.getState().addEffect('lens')
    expect(useStore.getState().settings.effectsHidden).toBe(false)
    useStore.getState().setEffectsHidden(true)
    useStore.getState().duplicateEffect('fx-glow')
    expect(useStore.getState().settings.effectsHidden).toBe(false)
    useStore.getState().undo()
    expect(useStore.getState().settings.effectsHidden).toBe(true)
  })

  it('toggles enabled without touching order', () => {
    useStore.getState().patchEffect('fx-warp', { enabled: false })
    expect(useStore.getState().settings.effects[0].enabled).toBe(false)
    expect(kinds()).toEqual(['warp2d', 'glow', 'grain'])
  })
})

describe('layers', () => {
  beforeEach(reset)

  it('adds, duplicates, hides and removes layers', () => {
    const s = useStore.getState()
    s.addLayer({ hex: '#123456' })
    expect(useStore.getState().settings.layers).toHaveLength(4)
    const added = useStore.getState().selectedLayerId!
    s.duplicateLayer(added)
    expect(useStore.getState().settings.layers).toHaveLength(5)
    s.patchLayer(added, { visible: false })
    expect(useStore.getState().settings.layers.find((l) => l.id === added)!.visible).toBe(false)
    s.removeLayer(added)
    expect(useStore.getState().settings.layers.find((l) => l.id === added)).toBeUndefined()
  })

  it('reorders layers and keeps the rest in place', () => {
    const { moveLayer } = useStore.getState()
    moveLayer('blue', 2)
    expect(useStore.getState().settings.layers.map((l) => l.id)).toEqual(['red', 'yellow', 'blue'])
    moveLayer('blue', -5)
    expect(useStore.getState().settings.layers.map((l) => l.id)).toEqual(['blue', 'red', 'yellow'])
  })

  it('reselects a valid layer when a root patch replaces all layers', () => {
    const { patchRoot } = useStore.getState()
    patchRoot({ layers: [{ ...createDefaultSettings().layers[0], id: 'fresh' }] })
    expect(useStore.getState().selectedLayerId).toBe('fresh')
  })
})

describe('share links', () => {
  it('round-trips settings through the URL encoding', () => {
    const s = createDefaultSettings()
    s.layers[0].hex = '#00ffaa'
    s.effects.push({ ...s.effects[1], id: 'dup' })
    const encoded = encodeShare(s)
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/)
    const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/')
    const json = new TextDecoder().decode(Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0)))
    expect(normalizeSettings(JSON.parse(json))).toEqual(s)
  })
})
