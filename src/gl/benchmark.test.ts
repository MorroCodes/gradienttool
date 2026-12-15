import { describe, expect, it } from 'vitest'
import { pickTier, startingCeiling, type DeviceHints } from './benchmark'

describe('benchmark tier selection', () => {
  const measure = (ms: Record<string, number>) => async (t: string) => ms[t]

  it('picks the highest tier that fits its frame budget', async () => {
    const r = await pickTier('extreme', measure({ low: 2, medium: 5, high: 12, extreme: 30 }))
    expect(r.tier).toBe('high')
    expect(Object.keys(r.timings)).toEqual(['low', 'medium', 'high', 'extreme'])
  })

  it('stops measuring after the first failing tier', async () => {
    const r = await pickTier('extreme', measure({ low: 5, medium: 40, high: 1, extreme: 1 }))
    expect(r.tier).toBe('low')
    expect(r.timings.high).toBeUndefined()
  })

  it('never exceeds the hint-based ceiling', async () => {
    const r = await pickTier('medium', measure({ low: 1, medium: 1, high: 1, extreme: 1 }))
    expect(r.tier).toBe('medium')
  })

  it('falls back to low even when low is too slow', async () => {
    expect((await pickTier('extreme', measure({ low: 500 }))).tier).toBe('low')
  })

  it('uses cheap hints to cap the search', () => {
    const hw: DeviceHints = { backend: 'webgpu', software: false, dpr: 2, cores: 8, memoryGb: 16 }
    expect(startingCeiling(hw)).toBe('extreme')
    expect(startingCeiling({ ...hw, software: true })).toBe('low')
    expect(startingCeiling({ ...hw, backend: 'webgl', cores: 4 })).toBe('high')
    expect(startingCeiling({ ...hw, memoryGb: 2 })).toBe('medium')
  })
})
