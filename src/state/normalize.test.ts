import { describe, expect, it } from 'vitest'
import { createDefaultSettings } from './defaults'
import { clampSize, normalizeSettings, parseHex } from './normalize'
import { MAX_PIXELS, MAX_SIZE, MIN_SIZE } from './types'

describe('parseHex', () => {
  it('accepts 6-digit, 3-digit and prefix-less colours', () => {
    expect(parseHex('#FF2D3D')).toBe('#ff2d3d')
    expect(parseHex('0af')).toBe('#00aaff')
    expect(parseHex('  #abc ')).toBe('#aabbcc')
  })

  it('rejects invalid input', () => {
    expect(parseHex('#12')).toBeNull()
    expect(parseHex('#gggggg')).toBeNull()
    expect(parseHex('')).toBeNull()
  })
})

describe('clampSize', () => {
  it('keeps sizes within the per-side limits', () => {
    expect(clampSize(1, 99999)).toEqual({ width: MIN_SIZE, height: MAX_SIZE })
  })

  it('shrinks oversized canvases proportionally to the pixel budget', () => {
    const { width, height } = clampSize(MAX_SIZE, MAX_SIZE)
    expect(width * height).toBeLessThanOrEqual(MAX_PIXELS)
    expect(width).toBe(height)
  })
})

describe('normalizeSettings', () => {
  it('returns defaults for non-objects', () => {
    expect(normalizeSettings(null)).toEqual(createDefaultSettings())
    expect(normalizeSettings('nope')).toEqual(createDefaultSettings())
  })

  it('round-trips valid settings', () => {
    const s = createDefaultSettings()
    expect(normalizeSettings(JSON.parse(JSON.stringify(s)))).toEqual(s)
  })

  it('drops unknown keys and rejects wrong types or enum values', () => {
    const s = normalizeSettings({
      width: '100',
      blendSpace: 'cmyk',
      evil: true,
      glow: { enabled: 'yes', intensity: 2, blend: 'burn', tint: 'red' },
      layers: [{ id: 'x', hex: 'nope', shape: 'hexagon', size: 0.3, blend: 'multiply' }],
    })
    const d = createDefaultSettings()
    expect(s.width).toBe(d.width)
    expect(s.blendSpace).toBe(d.blendSpace)
    expect('evil' in s).toBe(false)
    expect(s.glow.enabled).toBe(d.glow.enabled)
    expect(s.glow.intensity).toBe(2)
    expect(s.glow.blend).toBe(d.glow.blend)
    expect(s.glow.tint).toBe(d.glow.tint)
    expect(s.layers).toHaveLength(1)
    expect(s.layers[0]).toMatchObject({ id: 'x', shape: 'radial', size: 0.3, blend: 'multiply' })
    expect(s.layers[0].hex).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('clamps imported canvas sizes', () => {
    const s = normalizeSettings({ width: 1e6, height: 2 })
    expect(s.width).toBe(MAX_SIZE)
    expect(s.height).toBe(MIN_SIZE)
  })

  it('assigns ids to layers that lack one', () => {
    const s = normalizeSettings({ layers: [{ hex: '#ffffff' }, { hex: '#000000' }] })
    expect(new Set(s.layers.map((l) => l.id)).size).toBe(2)
  })
})
