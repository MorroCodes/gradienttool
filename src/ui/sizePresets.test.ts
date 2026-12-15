import { describe, expect, it } from 'vitest'
import { clampSize } from '@/state/normalize'
import { ALL_PRESETS, SIZE_GROUPS, matchPreset } from './sizePresets'

describe('size presets', () => {
  it('has unique ids and non-empty groups', () => {
    expect(new Set(ALL_PRESETS.map((p) => p.id)).size).toBe(ALL_PRESETS.length)
    for (const g of SIZE_GROUPS) expect(g.presets.length).toBeGreaterThan(0)
  })

  it('only offers sizes the tool can actually render', () => {
    for (const p of ALL_PRESETS) expect(clampSize(p.width, p.height), p.id).toEqual({ width: p.width, height: p.height })
  })

  it('covers the platforms people ask for', () => {
    const ids = SIZE_GROUPS.map((g) => g.id)
    for (const id of ['linkedin', 'instagram', 'facebook', 'mobile']) expect(ids).toContain(id)
    const labels = SIZE_GROUPS.find((g) => g.id === 'instagram')!.presets.map((p) => p.label.toLowerCase())
    expect(labels.some((l) => l.includes('story'))).toBe(true)
    expect(labels.some((l) => l.includes('post'))).toBe(true)
  })

  it('includes the default canvas size so a fresh document shows a preset', () => {
    expect(matchPreset(1600, 1000)).toBeDefined()
  })
})

describe('matchPreset', () => {
  it('returns nothing for a custom size', () => {
    expect(matchPreset(1234, 567)).toBeUndefined()
  })

  it('keeps the preset the user picked when others share its size', () => {
    expect(matchPreset(1080, 1920, 'fb-story')?.id).toBe('fb-story')
    expect(matchPreset(1080, 1920, 'ig-story')?.id).toBe('ig-story')
  })

  it('falls back to the first match when the picked preset no longer fits', () => {
    expect(matchPreset(1080, 1920, 'li-banner')?.id).toBe('ig-story')
  })
})
