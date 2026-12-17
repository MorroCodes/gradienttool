import { describe, expect, it } from 'vitest'
import { createDefaultSettings, makeEffect } from '@/state/defaults'
import { tabSummaries } from './tabSummaries'

describe('tabSummaries', () => {
  it('summarises the default document', () => {
    const s = createDefaultSettings()
    const out = tabSummaries(s, { format: 'png', scale: 2 })
    expect(out).toEqual({ colors: '3 colours', effects: '3 on', timeline: '10 s', canvas: `${s.width}×${s.height}`, export: 'PNG 2×' })
  })

  it('counts only enabled effects and says when some are off', () => {
    const s = { ...createDefaultSettings(), effects: [makeEffect('glow'), makeEffect('grain', { enabled: false }), makeEffect('lens')] }
    expect(tabSummaries(s, { format: 'avif', scale: 1 }).effects).toBe('2/3 on')
    expect(tabSummaries({ ...s, effects: [] }, { format: 'avif', scale: 1 }).effects).toBe('none')
  })

  it('says so when the whole stack is hidden, but not when there is nothing to hide', () => {
    const s = createDefaultSettings()
    expect(tabSummaries({ ...s, effectsHidden: true }, { format: 'png', scale: 1 }).effects).toBe('hidden')
    expect(tabSummaries({ ...s, effects: [], effectsHidden: true }, { format: 'png', scale: 1 }).effects).toBe('none')
  })

  it('shows the length of the timeline, and how many properties are animated', () => {
    const s = createDefaultSettings()
    const track = { id: 't', target: { owner: 'layer' as const, id: 'blue', field: 'x' }, keys: [{ t: 0, value: 0.1, ease: 'linear' as const }] }
    expect(tabSummaries({ ...s, timeline: { ...s.timeline, duration: 2.5 } }, { format: 'png', scale: 1 }).timeline).toBe('2.5 s')
    expect(tabSummaries({ ...s, timeline: { ...s.timeline, tracks: [track, { ...track, id: 'u' }] } }, { format: 'png', scale: 1 }).timeline).toBe('2 · 10 s')
  })

  it('uses the singular for one colour and shows the export format and scale', () => {
    const s = createDefaultSettings()
    const out = tabSummaries({ ...s, layers: s.layers.slice(0, 1), width: 1080, height: 1350 }, { format: 'webp', scale: 4 })
    expect(out).toMatchObject({ colors: '1 colour', canvas: '1080×1350', export: 'WEBP 4×' })
  })
})
