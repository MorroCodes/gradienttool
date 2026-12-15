import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultSettings } from './defaults'
import { encodeShare, useStore } from './store'
import { normalizeSettings } from './normalize'

const reset = () => useStore.setState({ settings: createDefaultSettings(), past: [], future: [], lastKey: '', lastAt: 0, selectedLayerId: 'blue' })

describe('history', () => {
  beforeEach(reset)

  it('coalesces rapid changes to the same field into one undo step', () => {
    const { patchSection, undo } = useStore.getState()
    patchSection('glow', { intensity: 0.1 })
    patchSection('glow', { intensity: 0.2 })
    patchSection('glow', { intensity: 0.3 })
    expect(useStore.getState().past).toHaveLength(1)
    undo()
    expect(useStore.getState().settings.glow.intensity).toBe(createDefaultSettings().glow.intensity)
  })

  it('keeps separate steps for different fields', () => {
    const { patchSection } = useStore.getState()
    patchSection('glow', { intensity: 0.1 })
    patchSection('glow', { radius: 0.2 })
    expect(useStore.getState().past).toHaveLength(2)
  })

  it('splits steps for the same field when enough time has passed', () => {
    vi.useFakeTimers()
    const { patchSection } = useStore.getState()
    patchSection('glow', { intensity: 0.1 })
    vi.advanceTimersByTime(2000)
    patchSection('glow', { intensity: 0.2 })
    vi.useRealTimers()
    expect(useStore.getState().past).toHaveLength(2)
  })

  it('redo restores and a new change clears the redo stack', () => {
    const { patchSection, patchRoot, undo, redo } = useStore.getState()
    patchSection('glow', { intensity: 0.9 })
    undo()
    redo()
    expect(useStore.getState().settings.glow.intensity).toBe(0.9)
    undo()
    patchRoot({ seed: 3 })
    expect(useStore.getState().future).toHaveLength(0)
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
    const encoded = encodeShare(s)
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/)
    const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/')
    const json = new TextDecoder().decode(Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0)))
    expect(normalizeSettings(JSON.parse(json))).toEqual(s)
  })
})
