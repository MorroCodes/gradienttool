import { describe, expect, it } from 'vitest'
import { dropIndex, effectNames } from './effects'

describe('effectNames', () => {
  it('uses plain labels for unique effects and counts repeated ones', () => {
    expect(effectNames([{ kind: 'glow' }, { kind: 'fluted' }, { kind: 'glow' }, { kind: 'glow' }])).toEqual(['Glow 1', 'Fluted glass', 'Glow 2', 'Glow 3'])
    expect(effectNames([{ kind: 'warp2d' }, { kind: 'grain' }])).toEqual(['Warp 2D', 'Grain'])
  })
})

describe('dropIndex', () => {
  it('moves an item down past the target', () => {
    expect(dropIndex(0, 2, 'after')).toBe(2)
    expect(dropIndex(0, 2, 'before')).toBe(1)
  })

  it('moves an item up before or after the target', () => {
    expect(dropIndex(3, 1, 'before')).toBe(1)
    expect(dropIndex(3, 1, 'after')).toBe(2)
  })

  it('is a no-op when dropped next to itself', () => {
    expect(dropIndex(2, 2, 'before')).toBe(2)
    expect(dropIndex(2, 2, 'after')).toBe(2)
    expect(dropIndex(2, 3, 'before')).toBe(2)
    expect(dropIndex(2, 1, 'after')).toBe(2)
  })
})
