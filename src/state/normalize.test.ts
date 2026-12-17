import { describe, expect, it } from 'vitest'
import { createDefaultSettings } from './defaults'
import { clampSize, DEFAULT_EXPORT_PREFS, normalizeExportPrefs, normalizeSettings, parseHex } from './normalize'
import { MAX_PIXELS, MAX_SIZE, MIN_SIZE, type Effect } from './types'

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
      effects: [{ id: 'g', kind: 'glow', enabled: 'yes', intensity: 2, blend: 'burn', tint: 'red', evil: 1 }],
      layers: [{ id: 'x', hex: 'nope', shape: 'hexagon', size: 0.3, blend: 'multiply' }],
    })
    const d = createDefaultSettings()
    const defaultGlow = d.effects.find((e) => e.kind === 'glow') as Effect<'glow'>
    expect(s.width).toBe(d.width)
    expect(s.blendSpace).toBe(d.blendSpace)
    expect('evil' in s).toBe(false)
    expect(s.effects).toHaveLength(1)
    const glow = s.effects[0] as Effect<'glow'>
    expect(glow.id).toBe('g')
    expect(glow.enabled).toBe(true)
    expect(glow.intensity).toBe(2)
    expect(glow.blend).toBe(defaultGlow.blend)
    expect(glow.tint).toBe(defaultGlow.tint)
    expect('evil' in glow).toBe(false)
    expect(s.layers).toHaveLength(1)
    expect(s.layers[0]).toMatchObject({ id: 'x', shape: 'radial', size: 0.3, blend: 'multiply' })
    expect(s.layers[0].hex).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('keeps effect order and allows the same effect several times', () => {
    const s = normalizeSettings({
      effects: [
        { id: 'a', kind: 'fluted', count: 12 },
        { id: 'b', kind: 'warp2d', type: 'swirl' },
        { id: 'c', kind: 'fluted', count: 40 },
      ],
    })
    expect(s.effects.map((e) => e.kind)).toEqual(['fluted', 'warp2d', 'fluted'])
    expect((s.effects[1] as Effect<'warp2d'>).type).toBe('swirl')
    expect((s.effects[2] as Effect<'fluted'>).count).toBe(40)
  })

  it('keeps the effects switch, and treats anything but true as off', () => {
    expect(normalizeSettings({ effectsHidden: true }).effectsHidden).toBe(true)
    expect(normalizeSettings({}).effectsHidden).toBe(false)
    expect(normalizeSettings({ effectsHidden: 'yes' }).effectsHidden).toBe(false)
    expect(normalizeSettings({ effects: [{ id: 'g', kind: 'glow' }], effectsHidden: true }).effects).toHaveLength(1)
  })

  it('fills in missing lens fields from the defaults and keeps valid ones', () => {
    const s = normalizeSettings({ effects: [{ id: 'l', kind: 'lens', amount: -0.6, cx: 'left', repeat: false }] })
    expect(s.effects).toHaveLength(1)
    expect(s.effects[0]).toMatchObject({ id: 'l', kind: 'lens', enabled: true, amount: -0.6, zoom: 1, repeat: false, cx: 0.5, cy: 0.5 })
  })

  it('discards unknown effect kinds and repairs duplicate or missing ids', () => {
    const s = normalizeSettings({ effects: [{ id: 'same', kind: 'glow' }, { id: 'same', kind: 'grain' }, { kind: 'laser' }, { kind: 'vignette' }, 'junk'] })
    expect(s.effects.map((e) => e.kind)).toEqual(['glow', 'grain', 'vignette'])
    expect(new Set(s.effects.map((e) => e.id)).size).toBe(3)
  })

  it('migrates the old fixed-slot format, keeping only enabled effects in pipeline order', () => {
    const s = normalizeSettings({
      version: 1,
      grain: { enabled: true, amount: 0.2 },
      fluted: { enabled: true, count: 9 },
      glow: { enabled: false, intensity: 3 },
      warp2d: { enabled: true, type: 'noise' },
    })
    expect(s.effects.map((e) => e.kind)).toEqual(['warp2d', 'fluted', 'grain'])
    expect((s.effects[0] as Effect<'warp2d'>).type).toBe('noise')
    expect((s.effects[1] as Effect<'fluted'>).count).toBe(9)
    expect((s.effects[2] as Effect<'grain'>).amount).toBe(0.2)
    expect(s.version).toBe(2)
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

describe('normalizeExportPrefs', () => {
  it('returns defaults for missing or malformed data', () => {
    expect(normalizeExportPrefs(undefined)).toEqual(DEFAULT_EXPORT_PREFS)
    expect(normalizeExportPrefs('nope')).toEqual(DEFAULT_EXPORT_PREFS)
  })

  it('keeps valid choices, including AVIF', () => {
    const p = normalizeExportPrefs({ format: 'avif', quality: 0.5, scale: 3, svgMode: 'embedded' })
    expect(p).toEqual({ format: 'avif', quality: 0.5, scale: 3, svgMode: 'embedded' })
  })

  it('replaces the retired svg image format with PNG', () => {
    expect(normalizeExportPrefs({ format: 'svg', scale: 2 })).toMatchObject({ format: 'png', scale: 2 })
  })

  it('clamps out-of-range numbers and rejects unknown values', () => {
    const p = normalizeExportPrefs({ format: 'gif', quality: 9, scale: 40, svgMode: 'fancy' })
    expect(p).toEqual({ ...DEFAULT_EXPORT_PREFS, quality: 1, scale: 4 })
    expect(normalizeExportPrefs({ quality: -3, scale: 0 })).toMatchObject({ quality: 0.1, scale: 1 })
  })
})
