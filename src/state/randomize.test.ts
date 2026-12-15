import { describe, expect, it } from 'vitest'
import { createDefaultSettings } from './defaults'
import { randomizeComposition } from './randomize'

describe('randomizeComposition', () => {
  const s = createDefaultSettings()

  it('is deterministic for a seed', () => {
    const a = randomizeComposition(s, 42)
    const b = randomizeComposition(s, 42)
    expect(a.layers!.map((l) => ({ ...l, id: '' }))).toEqual(b.layers!.map((l) => ({ ...l, id: '' })))
    expect(a.background).toEqual(b.background)
  })

  it('produces 3-5 valid colours', () => {
    for (let seed = 1; seed < 30; seed++) {
      const r = randomizeComposition(s, seed)
      expect(r.layers!.length).toBeGreaterThanOrEqual(3)
      expect(r.layers!.length).toBeLessThanOrEqual(5)
      for (const l of r.layers!) expect(l.hex).toMatch(/^#[0-9a-f]{6}$/)
      expect(r.background!.hex).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('keeps the transparency choice', () => {
    expect(randomizeComposition({ ...s, background: { hex: '#000000', transparent: true } }, 5).background!.transparent).toBe(true)
  })
})
