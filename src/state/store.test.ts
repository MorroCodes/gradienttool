import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultSettings } from './defaults'
import { usePlayback } from './playback'
import { encodeShare, useStore } from './store'
import { normalizeSettings } from './normalize'
import { randomizeComposition } from './randomize'
import { MAX_TRACKS, type Effect, type Settings } from './types'

const reset = () => {
  useStore.setState({ settings: createDefaultSettings(), past: [], future: [], lastKey: '', lastAt: 0, selectedLayerId: 'blue', expandedEffects: {} })
  usePlayback.setState({ playhead: 0, playing: false, loop: true, selectedKey: null })
}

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

  it('copes with a document far bigger than any call-stack-limited spread, such as a long timeline', () => {
    const s = createDefaultSettings()
    // 200 tracks x 500 keys is about 5 MB of JSON, well past where String.fromCharCode(...bytes) overflows.
    s.timeline.tracks = Array.from({ length: 200 }, (_, i) => ({
      id: `t${i}`,
      target: { owner: 'layer' as const, id: 'blue', field: `f${i}` },
      keys: Array.from({ length: 500 }, (_, k) => ({ t: k / 10, value: k / 500, ease: 'linear' as const })),
    }))
    const encoded = encodeShare(s)
    const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/')
    const json = new TextDecoder().decode(Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0)))
    expect(JSON.parse(json).timeline.tracks).toHaveLength(200)
  })
})

describe('animation', () => {
  const X = { owner: 'layer', id: 'blue', field: 'x' } as const
  const GLOW = { owner: 'effect', id: 'fx-glow', field: 'intensity' } as const
  const range = { min: 0, max: 2, step: 0.01 }
  const st = () => useStore.getState()
  const tl = () => st().settings.timeline
  const layer = (id = 'blue') => st().settings.layers.find((l) => l.id === id)!
  const at = (t: number) => usePlayback.setState({ playhead: t })
  const track = (target: { owner: 'layer' | 'effect'; id: string; field: string }) => tl().tracks.find((t) => t.target.owner === target.owner && t.target.id === target.id && t.target.field === target.field)!

  beforeEach(reset)

  it('arms a property with one key at the playhead that holds the current value', () => {
    at(3)
    st().armProperty(X)
    expect(tl().tracks).toHaveLength(1)
    expect(track(X).keys).toEqual([{ t: 3, value: layer().x, ease: 'linear' }])
    expect(st().past).toHaveLength(1)
  })

  it('remembers what the control was called', () => {
    st().armProperty(X, { label: 'Position X' })
    st().armProperty(GLOW, { label: 'x'.repeat(100) })
    expect(track(X).label).toBe('Position X')
    expect(track(GLOW).label).toHaveLength(40)
  })

  it('arms a property once, and only numbers and colours', () => {
    st().armProperty(X)
    st().armProperty(X)
    st().armProperty({ owner: 'layer', id: 'blue', field: 'shape' })
    st().armProperty({ owner: 'layer', id: 'blue', field: 'visible' })
    st().armProperty({ owner: 'effect', id: 'fx-glow', field: 'enabled' })
    st().armProperty({ owner: 'effect', id: 'fx-glow', field: 'kind' })
    st().armProperty({ owner: 'layer', id: 'ghost', field: 'x' })
    st().armProperty({ owner: 'layer', id: 'blue', field: 'hex' })
    expect(tl().tracks.map((t) => t.target.field)).toEqual(['x', 'hex'])
  })

  it('writes a keyframe instead of the value when an armed property is edited', () => {
    const before = layer().x
    st().armProperty(X, { range: { min: -0.25, max: 1.25, step: 0.005 } })
    at(4)
    st().patchLayer('blue', { x: 0.9 })
    expect(layer().x).toBe(before)
    expect(track(X).keys.map((k) => [k.t, k.value])).toEqual([
      [0, before],
      [4, 0.9],
    ])
  })

  it('leaves properties without a clock alone, whatever the playhead says', () => {
    at(4)
    st().patchLayer('blue', { x: 0.9 })
    expect(layer().x).toBe(0.9)
    expect(tl().tracks).toHaveLength(0)
  })

  it('splits one edit between the animated and the plain fields', () => {
    st().armProperty(X)
    at(2)
    st().patchLayer('blue', { x: 0.7, y: 0.1 })
    expect(layer().y).toBe(0.1)
    expect(layer().x).not.toBe(0.7)
    expect(track(X).keys).toHaveLength(2)
  })

  it('updates the key at the playhead instead of piling up keys, and keeps its easing', () => {
    st().armProperty(X)
    st().setKeyEase(track(X).id, 0, 'circ')
    st().patchLayer('blue', { x: 0.1 })
    st().patchLayer('blue', { x: 0.2 })
    expect(track(X).keys).toEqual([{ t: 0, value: 0.2, ease: 'circ' }])
  })

  it('treats a slider drag at one time as one undo step, and each new time as a new one', () => {
    st().armProperty(X)
    at(1)
    const base = st().past.length
    st().patchLayer('blue', { x: 0.1 })
    st().patchLayer('blue', { x: 0.2 })
    st().patchLayer('blue', { x: 0.3 })
    expect(st().past.length).toBe(base + 1)
    at(2)
    st().patchLayer('blue', { x: 0.4 })
    expect(st().past.length).toBe(base + 2)
    st().undo()
    expect(track(X).keys.map((k) => k.t)).toEqual([0, 1])
    st().undo()
    expect(track(X).keys.map((k) => k.t)).toEqual([0])
  })

  it('keeps keyed values inside the range the slider was armed with', () => {
    st().armProperty(GLOW, { range })
    at(1)
    st().patchEffect('fx-glow', { intensity: 50 })
    expect(track(GLOW).keys[1].value).toBe(2)
  })

  it('keys colours, ignores a value that is not a colour, and never writes the static colour', () => {
    const hex = layer('red').hex
    st().armProperty({ owner: 'layer', id: 'red', field: 'hex' })
    at(1)
    st().patchLayer('red', { hex: '#00FF00' })
    st().patchLayer('red', { hex: 'banana' })
    const keys = track({ owner: 'layer', id: 'red', field: 'hex' }).keys
    expect(keys.map((k) => k.value)).toEqual([hex, '#00ff00'])
    expect(layer('red').hex).toBe(hex)
  })

  it('pauses playback when an animated property is edited, but not for other edits', () => {
    st().armProperty(X)
    usePlayback.setState({ playing: true })
    st().patchLayer('blue', { y: 0.3 })
    expect(usePlayback.getState().playing).toBe(true)
    st().patchLayer('blue', { x: 0.3 })
    expect(usePlayback.getState().playing).toBe(false)
  })

  it('turns the clock off by baking the value at the playhead, rounded to the slider step', () => {
    st().armProperty(GLOW, { range: { min: 0, max: 2, step: 0.1 } })
    const id = track(GLOW).id
    at(2)
    st().patchEffect('fx-glow', { intensity: 1.04 })
    at(2)
    st().disarmProperty(id)
    expect(tl().tracks).toHaveLength(0)
    expect((st().settings.effects.find((e) => e.id === 'fx-glow') as Effect<'glow'>).intensity).toBe(1)
    st().undo()
    expect(tl().tracks).toHaveLength(1)
  })

  it('bakes the interpolated value when the playhead is between keys', () => {
    st().armProperty(X, { range: { min: -0.25, max: 1.25, step: 0.005 } })
    st().patchLayer('blue', { x: 0 })
    at(2)
    st().patchLayer('blue', { x: 1 })
    st().setKeyEase(track(X).id, 0, 'linear')
    at(1)
    st().disarmProperty(track(X).id)
    expect(layer().x).toBeCloseTo(0.5)
  })

  it('edits keys one at a time: ease, value, add, move, delete', () => {
    st().armProperty(X, { range: { min: -0.25, max: 1.25, step: 0.005 } })
    const id = track(X).id
    st().patchLayer('blue', { x: 0 })
    at(4)
    st().patchLayer('blue', { x: 1 })
    st().setKeyEase(id, 4, 'bounce')
    st().setKeyValue(id, 4, 0.5)
    expect(track(X).keys[1]).toEqual({ t: 4, value: 0.5, ease: 'bounce' })
    st().setKeyValue(id, 4, 'blue')
    expect(track(X).keys[1].value).toBe(0.5)

    st().setKeyEase(id, 0, 'linear')
    st().addKeyAt(id, 2)
    expect(track(X).keys.map((k) => [k.t, k.value])).toEqual([[0, 0], [2, 0.25], [4, 0.5]])
    st().addKeyAt(id, 2)
    expect(track(X).keys).toHaveLength(3)

    st().moveKey(id, 2, 4)
    expect(track(X).keys.map((k) => k.t)).toEqual([0, 4])
    st().deleteKey(id, 4)
    expect(track(X).keys.map((k) => k.t)).toEqual([0])
  })

  it('removing the last key turns the clock off', () => {
    st().armProperty(X)
    st().deleteKey(track(X).id, 0)
    expect(tl().tracks).toHaveLength(0)
  })

  it('removes the tracks of a deleted layer or effect, and brings them back on undo', () => {
    st().armProperty(X)
    st().armProperty({ owner: 'layer', id: 'red', field: 'x' })
    st().armProperty(GLOW)
    st().removeLayer('blue')
    expect(tl().tracks.map((t) => t.target.id)).toEqual(['red', 'fx-glow'])
    st().removeEffect('fx-glow')
    expect(tl().tracks.map((t) => t.target.id)).toEqual(['red'])
    st().undo()
    expect(tl().tracks).toHaveLength(2)
  })

  it('gives a duplicated layer or effect animations of its own', () => {
    st().armProperty(X)
    st().armProperty(GLOW)
    st().duplicateLayer('blue')
    st().duplicateEffect('fx-glow')
    const tracks = tl().tracks
    expect(tracks).toHaveLength(4)
    expect(new Set(tracks.map((t) => t.id)).size).toBe(4)
    const copyId = st().settings.layers[1].id
    const copy = tracks.find((t) => t.target.id === copyId)!
    expect(copy.target.field).toBe('x')
    expect(copy.keys).toEqual(track(X).keys)
    expect(copy.keys).not.toBe(track(X).keys)
  })

  it('starts a preset, a reset or a loaded document with the timeline it carries, and presets bring an empty one', () => {
    st().armProperty(X)
    st().replaceSettings(createDefaultSettings())
    expect(tl().tracks).toHaveLength(0)
    const animated: Settings = { ...createDefaultSettings(), timeline: { duration: 20, fps: 24, tracks: [] } }
    st().replaceSettings(animated)
    expect(tl()).toMatchObject({ duration: 20, fps: 24 })
  })

  it('takes the animations of the colours with them when Randomise replaces the colours, but not those of the effects', () => {
    st().armProperty(X)
    st().armProperty({ owner: 'layer', id: 'red', field: 'hex' })
    st().armProperty(GLOW)
    st().armProperty({ owner: 'effect', id: 'fx-warp', field: 'phase' })
    st().patchRoot(randomizeComposition(st().settings, 42), 'randomize')
    expect(tl().tracks.map((t) => t.target.owner + ':' + t.target.id)).toEqual(['effect:fx-glow', 'effect:fx-warp'])
    st().undo()
    expect(tl().tracks).toHaveLength(4)
  })

  it('never lets a duplicate push the timeline past the track limit', () => {
    const s = createDefaultSettings()
    s.timeline.tracks = Array.from({ length: MAX_TRACKS - 1 }, (_, i) => ({ id: `t${i}`, target: { owner: 'layer' as const, id: 'blue', field: `f${i}` }, keys: [{ t: 0, value: 0, ease: 'linear' as const }] }))
    useStore.setState({ settings: s })
    st().armProperty({ owner: 'layer', id: 'red', field: 'x' })
    expect(tl().tracks).toHaveLength(MAX_TRACKS)
    st().duplicateLayer('blue')
    expect(tl().tracks.length).toBeLessThanOrEqual(MAX_TRACKS)
    st().armProperty({ owner: 'layer', id: 'red', field: 'y' })
    expect(tl().tracks.length).toBeLessThanOrEqual(MAX_TRACKS)
  })

  it('carries an easing on to the next keyframe of that property only, and a new property starts linear', () => {
    st().armProperty(X, { range: { min: -0.25, max: 1.25, step: 0.005 } })
    st().armProperty(GLOW, { range })
    st().setKeyEase(track(X).id, 0, 'bounce')
    at(3)
    st().patchLayer('blue', { x: 0.3 })
    expect(track(X).keys.map((k) => k.ease)).toEqual(['bounce', 'bounce'])
    st().addKeyAt(track(X).id, 6)
    expect(track(X).keys.map((k) => k.ease)).toEqual(['bounce', 'bounce', 'bounce'])
    // Another property is its own thing.
    at(3)
    st().patchEffect('fx-glow', { intensity: 1.2 })
    expect(track(GLOW).keys.map((k) => k.ease)).toEqual(['linear', 'linear'])
    // And so is a property armed after that.
    st().armProperty({ owner: 'layer', id: 'red', field: 'y' })
    expect(track({ owner: 'layer', id: 'red', field: 'y' }).keys[0].ease).toBe('linear')
  })

  it('uses the easing of the key before a new one even when an earlier key was changed afterwards', () => {
    st().armProperty(X)
    at(2)
    st().patchLayer('blue', { x: 0.5 })
    st().setKeyEase(track(X).id, 2, 'circ')
    at(1)
    st().patchLayer('blue', { x: 0.2 })
    expect(track(X).keys.map((k) => [k.t, k.ease])).toEqual([[0, 'linear'], [1, 'linear'], [2, 'circ']])
  })

  it('opens the group of a property when its clock is turned on, so the new row is never hidden', () => {
    usePlayback.getState().setGroupCollapsed('layer:blue', true)
    st().armProperty(X)
    expect(usePlayback.getState().collapsedGroups['layer:blue']).toBe(false)
  })

  it('keeps the snapping preference valid', () => {
    st().setSnap({ enabled: false })
    expect(st().prefs.snap).toEqual({ enabled: false, perSecond: 10 })
    st().setSnap({ perSecond: 4 })
    expect(st().prefs.snap).toEqual({ enabled: false, perSecond: 4 })
    st().setSnap({ perSecond: 7 })
    expect(st().prefs.snap.perSecond).toBe(10)
    st().setSnap({ enabled: true })
  })

  it('keeps duration and frame rate in their ranges, and undoes quick typing as one step', () => {
    st().setDuration(30)
    expect(tl().duration).toBe(30)
    st().setDuration(0)
    expect(tl().duration).toBe(1)
    st().setDuration(5000)
    expect(tl().duration).toBe(120)
    st().setDuration(Number.NaN)
    expect(tl().duration).toBe(120)
    st().setFps(24.4)
    expect(tl().fps).toBe(24)
    st().setFps(0)
    expect(tl().fps).toBe(1)
    st().setFps(24)
    st().undo()
    expect(tl().fps).toBe(30)
    expect(tl().duration).toBe(120)
  })
})
