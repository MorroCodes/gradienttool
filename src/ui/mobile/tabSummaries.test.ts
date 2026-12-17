import { describe, expect, it } from 'vitest'
import { createDefaultSettings, makeEffect } from '@/state/defaults'
import { tabSummaries } from './tabSummaries'

describe('tabSummaries', () => {
  it('summarises the default document', () => {
    const s = createDefaultSettings()
    const out = tabSummaries(s, { format: 'png', scale: 2 })
    expect(out).toEqual({ colors: '3 colours', effects: '3 on', canvas: `${s.width}×${s.height}`, export: 'PNG 2×' })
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

  it('uses the singular for one colour and shows the export format and scale', () => {
    const s = createDefaultSettings()
    const out = tabSummaries({ ...s, layers: s.layers.slice(0, 1), width: 1080, height: 1350 }, { format: 'webp', scale: 4 })
    expect(out).toMatchObject({ colors: '1 colour', canvas: '1080×1350', export: 'WEBP 4×' })
  })
})
