import { describe, expect, it } from 'vitest'
import { dropOrphanTracks, easeForNewKey, evaluateTrack, moveKey, resolveSettings, roundToStep, snapToGrid, writeKey } from './animation'
import { createDefaultSettings, createTimeline, makeEffect } from './defaults'
import { hexToOklab, mixHex, oklabToHex } from './oklab'
import type { Easing, Keyframe, Settings, Track } from './types'

const key = (t: number, value: number | string, ease: Easing = 'linear'): Keyframe => ({ t, value, ease })
const track = (keys: Keyframe[], extra: Partial<Track> = {}): Track => ({ id: 'tr', target: { owner: 'layer', id: 'blue', field: 'x' }, keys, ...extra })

describe('evaluateTrack', () => {
  it('has nothing to say without keys', () => {
    expect(evaluateTrack(track([]), 1)).toBeUndefined()
  })

  it('holds the first value before the first key and the last value after the last', () => {
    const tr = track([key(2, 10), key(4, 20)])
    expect(evaluateTrack(tr, 0)).toBe(10)
    expect(evaluateTrack(tr, 2)).toBe(10)
    expect(evaluateTrack(tr, 4)).toBe(20)
    expect(evaluateTrack(tr, 99)).toBe(20)
    expect(evaluateTrack(track([key(3, 7)]), 0)).toBe(7)
  })

  it('interpolates between keys, picking the segment by time', () => {
    const tr = track([key(0, 0), key(2, 10), key(4, 0)])
    expect(evaluateTrack(tr, 1)).toBeCloseTo(5)
    expect(evaluateTrack(tr, 2)).toBe(10)
    expect(evaluateTrack(tr, 3)).toBeCloseTo(5)
  })

  it('shapes each segment with the easing of the key it starts at', () => {
    const tr = track([key(0, 0, 'ease-in'), key(2, 10, 'linear'), key(4, 0, 'linear')])
    expect(evaluateTrack(tr, 1)).toBeCloseTo(1.25) // ease-in at 0.5 is 0.125 of the way
    expect(evaluateTrack(tr, 3)).toBeCloseTo(5) // the second segment is linear
  })

  it('keeps overshooting easings inside the slider range, but only when there is one', () => {
    const keys = [key(0, 0, 'elastic'), key(1, 1)]
    let over = 0
    for (let i = 1; i < 100; i++) over = Math.max(over, evaluateTrack(track(keys), i / 100) as number)
    expect(over).toBeGreaterThan(1)
    for (let i = 0; i <= 100; i++) {
      const v = evaluateTrack(track(keys, { range: { min: 0, max: 1, step: 0.01 } }), i / 100) as number
      expect(v).toBeLessThanOrEqual(1)
      expect(v).toBeGreaterThanOrEqual(0)
    }
  })

  it('mixes colours in OKLab and returns the end colours exactly', () => {
    const tr = track([key(0, '#000000'), key(1, '#ffffff')], { target: { owner: 'layer', id: 'blue', field: 'hex' } })
    expect(evaluateTrack(tr, 0)).toBe('#000000')
    expect(evaluateTrack(tr, 1)).toBe('#ffffff')
    // Half way in OKLab is #636363, darker than the #808080 an average of sRGB values would give.
    expect(evaluateTrack(tr, 0.5)).toBe('#636363')
  })

  it('does not blow up on a segment with no length or mixed value types', () => {
    expect(Number.isFinite(evaluateTrack(track([key(0, 0), key(1, 5), key(1, 9), key(2, 2)]), 1) as number)).toBe(true)
    expect(evaluateTrack(track([key(0, 5), key(1, '#ffffff')]), 0.5)).toBe(5)
  })
})

describe('colours', () => {
  it('round-trips through OKLab', () => {
    for (const hex of ['#000000', '#ffffff', '#ff2d3d', '#2f52ff', '#ffd23f', '#12e0a8', '#808080']) expect(oklabToHex(hexToOklab(hex))).toBe(hex)
  })

  it('clamps the mix factor, so overshooting easings stay on the two colours', () => {
    expect(mixHex('#ff0000', '#0000ff', -2)).toBe('#ff0000')
    expect(mixHex('#ff0000', '#0000ff', 3)).toBe('#0000ff')
    expect(mixHex('#ff0000', '#ff0000', 0.5)).toBe('#ff0000')
  })
})

describe('writeKey and moveKey', () => {
  it('inserts new keys in time order, linear unless the property already has another easing', () => {
    const keys = writeKey(writeKey([], 4, 1, 0.01), 2, 5, 0.01)
    expect(keys.map((k) => [k.t, k.value, k.ease])).toEqual([
      [2, 5, 'linear'],
      [4, 1, 'linear'],
    ])
  })

  it('gives a new key the easing of the key before it, so a chosen easing carries on', () => {
    const keys = [key(0, 0, 'linear'), key(3, 1, 'bounce')]
    expect(writeKey(keys, 6, 2, 0.01).at(-1)?.ease).toBe('bounce')
    expect(writeKey(keys, 1, 2, 0.01)[1].ease).toBe('linear')
    expect(writeKey(keys, 4.5, 2, 0.01).find((k) => k.t === 4.5)?.ease).toBe('bounce')
  })

  it('takes a key placed before all the others from the first one, and an explicit easing over both', () => {
    expect(easeForNewKey([key(2, 0, 'circ'), key(4, 1, 'linear')], 1)).toBe('circ')
    expect(easeForNewKey([], 3)).toBe('linear')
    expect(writeKey([key(0, 0, 'bounce')], 5, 1, 0.01, 'elastic').at(-1)?.ease).toBe('elastic')
  })

  it('leaves the easing of a key that is only updated alone', () => {
    expect(writeKey([key(0, 0, 'bounce'), key(2, 1, 'circ')], 2, 9, 0.01)[1]).toEqual(key(2, 9, 'circ'))
  })

  it('updates the key already at the playhead instead of adding another, keeping its easing and time', () => {
    const keys = writeKey([key(2, 1, 'bounce')], 2.01, 9, 0.02)
    expect(keys).toEqual([key(2, 9, 'bounce')])
  })

  it('moves a key, replacing one that is already there', () => {
    const keys = moveKey([key(0, 0), key(1, 1), key(2, 2)], 1, 2)
    expect(keys.map((k) => [k.t, k.value])).toEqual([
      [0, 0],
      [2, 1],
    ])
  })

  it('keeps moved keys inside 0 and the longest timeline, and ignores a key that is not there', () => {
    expect(moveKey([key(1, 1)], 1, -5)[0].t).toBe(0)
    expect(moveKey([key(1, 1)], 1, 9999)[0].t).toBe(120)
    expect(moveKey([key(1, 1)], 3, 2)).toEqual([key(1, 1)])
  })
})

describe('roundToStep', () => {
  it('rounds to the slider grid and trims float noise', () => {
    const range = { min: 0, max: 1, step: 0.01 }
    expect(roundToStep(0.30000000004, range)).toBe(0.3)
    expect(roundToStep(0.4567, range)).toBe(0.46)
    expect(roundToStep(0.001, range)).toBe(0)
    expect(roundToStep(5, range)).toBe(1)
    expect(roundToStep(0.123, undefined)).toBe(0.123)
  })

  it('measures steps from the slider minimum', () => {
    expect(roundToStep(0.27, { min: 0.2, max: 2, step: 0.05 })).toBeCloseTo(0.25)
  })
})

describe('resolveSettings', () => {
  const animated = (): Settings => {
    const s = createDefaultSettings()
    s.timeline = createTimeline({
      tracks: [
        track([key(0, 0.2), key(2, 0.8)], { id: 'a', target: { owner: 'layer', id: 'blue', field: 'x' } }),
        track([key(0, 0.5), key(2, 1.5)], { id: 'b', target: { owner: 'effect', id: 'fx-glow', field: 'intensity' } }),
        track([key(0, '#000000'), key(2, '#ffffff')], { id: 'c', target: { owner: 'layer', id: 'red', field: 'hex' } }),
      ],
    })
    return s
  }

  it('is the very same object when nothing is animated, so it costs nothing', () => {
    const s = createDefaultSettings()
    expect(resolveSettings(s, 3)).toBe(s)
  })

  it('sets every animated field to its value at that time, leaving the document untouched', () => {
    const s = animated()
    const before = JSON.stringify(s)
    const r = resolveSettings(s, 1)
    expect(r.layers.find((l) => l.id === 'blue')?.x).toBeCloseTo(0.5)
    expect((r.effects.find((e) => e.id === 'fx-glow') as { intensity: number }).intensity).toBeCloseTo(1)
    expect(r.layers.find((l) => l.id === 'red')?.hex).toMatch(/^#[0-9a-f]{6}$/)
    expect(r.layers.find((l) => l.id === 'red')?.hex).not.toBe(s.layers.find((l) => l.id === 'red')?.hex)
    expect(JSON.stringify(s)).toBe(before)
  })

  it('shares every layer and effect it did not change', () => {
    const s = animated()
    const r = resolveSettings(s, 1)
    expect(r.layers.find((l) => l.id === 'yellow')).toBe(s.layers.find((l) => l.id === 'yellow'))
    expect(r.effects.find((e) => e.id === 'fx-warp')).toBe(s.effects.find((e) => e.id === 'fx-warp'))
    const onlyEffects = { ...s, timeline: { ...s.timeline, tracks: [s.timeline.tracks[1]] } }
    expect(resolveSettings(onlyEffects, 1).layers).toBe(s.layers)
  })

  it('ignores tracks whose target is gone or whose type no longer fits', () => {
    const s = createDefaultSettings()
    s.timeline = createTimeline({
      tracks: [
        track([key(0, 1)], { id: 'gone', target: { owner: 'layer', id: 'nope', field: 'x' } }),
        track([key(0, 1)], { id: 'nofield', target: { owner: 'layer', id: 'blue', field: 'nothing' } }),
        track([key(0, 1)], { id: 'wrongtype', target: { owner: 'layer', id: 'blue', field: 'hex' } }),
      ],
    })
    expect(resolveSettings(s, 0)).toBe(s)
  })

  it('never lets frost reach 0, which would switch a shader branch off in the middle of playback', () => {
    const s = createDefaultSettings()
    s.effects = [makeEffect('fluted', { frost: 0.4 }, 'fx-fluted')]
    s.timeline = createTimeline({ tracks: [track([key(0, 0), key(1, 0.4)], { target: { owner: 'effect', id: 'fx-fluted', field: 'frost' } })] })
    expect((resolveSettings(s, 0).effects[0] as { frost: number }).frost).toBeGreaterThan(0)
    expect((resolveSettings(s, 1).effects[0] as { frost: number }).frost).toBeCloseTo(0.4)
  })
})

describe('dropOrphanTracks', () => {
  const withTracks = (...ids: [owner: 'layer' | 'effect', id: string][]): Settings => {
    const s = createDefaultSettings()
    s.timeline = createTimeline({ tracks: ids.map(([owner, id], i) => ({ id: `t${i}`, target: { owner, id, field: owner === 'layer' ? 'x' : 'amount' }, keys: [{ t: 0, value: 0.5, ease: 'linear' as const }] })) })
    return s
  }

  it('is the same object when every track still has its layer or effect', () => {
    const s = withTracks(['layer', 'blue'], ['effect', 'fx-warp'])
    expect(dropOrphanTracks(s)).toBe(s)
    const none = createDefaultSettings()
    expect(dropOrphanTracks(none)).toBe(none)
  })

  it('drops the tracks of layers and effects that are gone, and keeps the rest', () => {
    const s = withTracks(['layer', 'blue'], ['layer', 'ghost'], ['effect', 'fx-warp'], ['effect', 'ghost'])
    expect(dropOrphanTracks(s).timeline.tracks.map((t) => t.id)).toEqual(['t0', 't2'])
  })

  it('does not mix up a layer and an effect that share an id', () => {
    const s = withTracks(['effect', 'blue'], ['layer', 'fx-warp'])
    expect(dropOrphanTracks(s).timeline.tracks).toHaveLength(0)
  })
})

describe('snapToGrid', () => {
  it('lands on the nearest snap point, and on the millisecond when snapping is off', () => {
    expect(snapToGrid(1.234, { enabled: true, perSecond: 10 })).toBe(1.2)
    expect(snapToGrid(1.26, { enabled: true, perSecond: 10 })).toBe(1.3)
    expect(snapToGrid(1.4, { enabled: true, perSecond: 2 })).toBe(1.5)
    expect(snapToGrid(0.04, { enabled: true, perSecond: 10 })).toBe(0)
    expect(snapToGrid(1.2345678, { enabled: false, perSecond: 10 })).toBe(1.235)
  })

  it('has no float noise on the grid', () => {
    for (let i = 0; i <= 300; i++) {
      const t = snapToGrid(i / 37, { enabled: true, perSecond: 10 })
      expect(Math.abs(t * 10 - Math.round(t * 10))).toBeLessThan(1e-9)
    }
  })
})
