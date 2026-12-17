import { describe, expect, it } from 'vitest'
import { ease } from './easing'
import { EASINGS } from './types'

describe('ease', () => {
  it('starts at exactly 0 and ends at exactly 1 for every easing', () => {
    for (const name of EASINGS) {
      expect(ease(name, 0)).toBe(0)
      expect(ease(name, 1)).toBe(1)
    }
  })

  it('stays finite and treats out-of-range progress as the nearest end', () => {
    for (const name of EASINGS) {
      for (let i = 0; i <= 200; i++) expect(Number.isFinite(ease(name, i / 200))).toBe(true)
      expect(ease(name, -3)).toBe(0)
      expect(ease(name, 7)).toBe(1)
      expect(ease(name, Number.NaN)).toBe(0)
    }
  })

  it('has the expected shape for the plain curves', () => {
    expect(ease('linear', 0.3)).toBeCloseTo(0.3)
    expect(ease('ease-in', 0.5)).toBeCloseTo(0.125)
    expect(ease('ease-out', 0.5)).toBeCloseTo(0.875)
    expect(ease('ease-in-out', 0.5)).toBeCloseTo(0.5)
    expect(ease('circ', 0.5)).toBeCloseTo(0.5)
    for (const name of ['ease-in-out', 'circ'] as const) {
      for (const x of [0.1, 0.25, 0.4]) expect(ease(name, x) + ease(name, 1 - x)).toBeCloseTo(1)
    }
  })

  it('never goes backwards for the monotonic curves', () => {
    for (const name of ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'circ'] as const) {
      let prev = 0
      for (let i = 1; i <= 400; i++) {
        const v = ease(name, i / 400)
        expect(v).toBeGreaterThanOrEqual(prev - 1e-12)
        prev = v
      }
    }
  })

  it('bounces back from the end without passing it, and elastic overshoots it', () => {
    let backwards = 0
    let prev = 0
    let max = 0
    for (let i = 1; i < 400; i++) {
      const v = ease('bounce', i / 400)
      if (v < prev) backwards++
      prev = v
      max = Math.max(max, v)
    }
    expect(backwards).toBeGreaterThan(0)
    expect(max).toBeLessThanOrEqual(1)

    let elasticMax = 0
    for (let i = 1; i < 400; i++) elasticMax = Math.max(elasticMax, ease('elastic', i / 400))
    expect(elasticMax).toBeGreaterThan(1.05)
  })
})
