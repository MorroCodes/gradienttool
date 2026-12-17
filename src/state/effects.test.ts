import { describe, expect, it } from 'vitest'
import { dropIndex, effectNames, enabledEffects } from './effects'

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

describe('enabledEffects', () => {
  const effects = [{ kind: 'glow', enabled: true }, { kind: 'grain', enabled: false }, { kind: 'lens', enabled: true }] as never[]

  it('lists the enabled effects in stack order', () => {
    expect(enabledEffects({ effects }).map((e) => e.kind)).toEqual(['glow', 'lens'])
  })

  it('lists none while the whole stack is hidden, without touching the effects themselves', () => {
    expect(enabledEffects({ effects, effectsHidden: true })).toEqual([])
    expect(enabledEffects({ effects, effectsHidden: false })).toHaveLength(2)
    expect((effects[0] as { enabled: boolean }).enabled).toBe(true)
  })
})
