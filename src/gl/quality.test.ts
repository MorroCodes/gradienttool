import { describe, expect, it } from 'vitest'
import { TIERS, previewPixelRatio } from './quality'

describe('previewPixelRatio', () => {
  it('orders the tiers by resolution on a typical artboard', () => {
    const r = (t: keyof typeof TIERS) => previewPixelRatio(t, 900, 560, 2)
    expect(r('low')).toBeLessThan(r('medium'))
    expect(r('medium')).toBeLessThan(r('high'))
    expect(r('high')).toBeLessThanOrEqual(r('extreme'))
  })

  it('caps the rendered pixels at the tier budget', () => {
    const w = 3000
    const h = 2000
    for (const tier of Object.keys(TIERS) as (keyof typeof TIERS)[]) {
      const ratio = previewPixelRatio(tier, w, h, 3)
      expect(w * ratio * h * ratio).toBeLessThanOrEqual(TIERS[tier].budget * 1.001)
    }
  })

  it('applies the interaction scale', () => {
    expect(previewPixelRatio('medium', 500, 500, 1, 0.5)).toBeCloseTo(0.5)
  })
})
