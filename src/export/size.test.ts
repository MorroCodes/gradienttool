import { describe, expect, it } from 'vitest'
import { createDefaultSettings } from '@/state/defaults'
import { MAX_PIXELS } from '@/state/types'
import { exportSize } from './size'

describe('exportSize', () => {
  const s = createDefaultSettings()

  it('scales the document size', () => {
    expect(exportSize({ ...s, width: 1000, height: 500 }, 2)).toEqual({ width: 2000, height: 1000, limited: false })
  })

  it('respects the GPU texture limit and keeps the aspect ratio', () => {
    const r = exportSize({ ...s, width: 4000, height: 2000 }, 4, 8192)
    expect(r.limited).toBe(true)
    expect(Math.max(r.width, r.height)).toBeLessThanOrEqual(8192)
    expect(r.width / r.height).toBeCloseTo(2, 2)
  })

  it('respects the pixel budget', () => {
    const r = exportSize({ ...s, width: 8000, height: 8000 }, 1, 16384)
    expect(r.width * r.height).toBeLessThanOrEqual(MAX_PIXELS)
    expect(r.limited).toBe(true)
  })
})
