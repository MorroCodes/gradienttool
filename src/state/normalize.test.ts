import { describe, expect, it } from 'vitest'
import { createDefaultSettings, createTimeline } from './defaults'
import { clampSize, DEFAULT_EXPORT_PREFS, normalizeExportPrefs, normalizeMotionPrefs, normalizeSettings, normalizeSnapPrefs, parseHex, sanitizeFontName, sanitizeText } from './normalize'
import { DEFAULT_MOTION, MAX_PIXELS, MAX_SIZE, MAX_TRACKS, MIN_SIZE, type Effect, type Settings, type Track } from './types'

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

  it('drops the old speed fields and starts the new phase parameters at rest', () => {
    const s = normalizeSettings({
      effects: [
        { id: 'a', kind: 'warp2d', amount: 0.3, speed: 1.5 },
        { id: 'b', kind: 'warp3d', speed: 2 },
        { id: 'c', kind: 'glitch', speed: 3 },
      ],
    })
    const [warp2d, warp3d, glitch] = s.effects as [Effect<'warp2d'>, Effect<'warp3d'>, Effect<'glitch'>]
    expect(warp2d.amount).toBe(0.3)
    expect(warp2d.phase).toBe(0)
    expect(warp3d.phase).toBe(0)
    expect(glitch.shuffle).toBe(0)
    for (const e of s.effects) expect('speed' in e).toBe(false)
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

describe('text effects', () => {
  const text = (over: object = {}) => normalizeSettings({ effects: [{ id: 't', kind: 'text', ...over }] }).effects[0] as Effect<'text'>

  it('fills in defaults and keeps valid fields', () => {
    expect(text({ text: 'Hi', font: 'Erode', align: 'right', size: 300, letterSpacing: 0.1, blend: 'multiply' })).toMatchObject({
      id: 't',
      kind: 'text',
      enabled: true,
      text: 'Hi',
      font: 'Erode',
      align: 'right',
      size: 300,
      letterSpacing: 0.1,
      blend: 'multiply',
      lineHeight: 1.1,
    })
  })

  it('falls back for an unknown alignment or blend mode and for a missing font', () => {
    expect(text({ align: 'justify', blend: 'disco', font: '   ' })).toMatchObject({ align: 'center', blend: 'normal', font: 'Satoshi Bold' })
  })

  it('clamps numbers that would break the layout or run the renderer out of memory', () => {
    expect(text({ size: 1e9, letterSpacing: -50, lineHeight: 0, opacity: 4, x: 1e6, y: -1e6 })).toMatchObject({ size: 2000, letterSpacing: -1, lineHeight: 0.2, opacity: 1, x: 11, y: -10 })
  })

  it('cleans up the text: no control characters, capped length and line count', () => {
    expect(sanitizeText('a\r\nb\u0000\u0007c\td')).toBe('a\nbcd')
    expect(sanitizeText('x'.repeat(5000))).toHaveLength(500)
    expect(sanitizeText(Array.from({ length: 50 }, () => 'l').join('\n')).split('\n')).toHaveLength(12)
    expect(text({ text: 123 as never }).text).toBe('Gradient')
  })

  it('keeps a font name to one short printable line', () => {
    expect(sanitizeFontName('  Foo\nBar\u0000  ')).toBe('FooBar')
    expect(sanitizeFontName('n'.repeat(500))).toHaveLength(120)
  })

  it('never animates text or font, even when they look like a colour', () => {
    const t = [{ id: 'a', target: { owner: 'effect', id: 't', field: 'text' }, keys: [{ t: 0, value: '#ff0000', ease: 'linear' }] }, { id: 'b', target: { owner: 'effect', id: 't', field: 'font' }, keys: [{ t: 0, value: '#00ff00', ease: 'linear' }] }, { id: 'c', target: { owner: 'effect', id: 't', field: 'size' }, keys: [{ t: 0, value: 200, ease: 'linear' }] }, { id: 'd', target: { owner: 'effect', id: 't', field: 'hex' }, keys: [{ t: 0, value: '#00ff00', ease: 'linear' }] }]
    const s = normalizeSettings({ effects: [{ id: 't', kind: 'text', text: '#ff0000' }], timeline: { duration: 5, fps: 30, tracks: t } })
    expect(s.timeline.tracks.map((x) => x.id)).toEqual(['c', 'd'])
    expect((s.effects[0] as Effect<'text'>).text).toBe('#ff0000')
  })
})

describe('normalizeExportPrefs', () => {
  it('returns defaults for missing or malformed data', () => {
    expect(normalizeExportPrefs(undefined)).toEqual(DEFAULT_EXPORT_PREFS)
    expect(normalizeExportPrefs('nope')).toEqual(DEFAULT_EXPORT_PREFS)
  })

  it('keeps valid choices, including AVIF', () => {
    const p = normalizeExportPrefs({ format: 'avif', quality: 0.5, scale: 3, svgMode: 'embedded' })
    expect(p).toEqual({ format: 'avif', quality: 0.5, scale: 3, svgMode: 'embedded', motion: DEFAULT_MOTION })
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

describe('normalizeSettings: timeline', () => {
  const withTracks = (tracks: unknown[], extra: object = {}) => normalizeSettings({ ...createDefaultSettings(), timeline: { duration: 10, fps: 30, tracks, ...extra } })
  const x = (over: object = {}) => ({ id: 't1', target: { owner: 'layer', id: 'blue', field: 'x' }, range: { min: 0, max: 1, step: 0.01 }, keys: [{ t: 0, value: 0.2, ease: 'linear' }, { t: 2, value: 0.8, ease: 'bounce' }], ...over })

  it('gives old documents an empty 10 second timeline at 30 fps', () => {
    expect(normalizeSettings({}).timeline).toEqual({ duration: 10, fps: 30, tracks: [] })
    expect(normalizeSettings({ layers: [] }).timeline).toEqual(createTimeline())
    expect(normalizeSettings({ timeline: 'soon' }).timeline).toEqual(createTimeline())
  })

  it('keeps a valid animated document exactly as it is, also through JSON', () => {
    const s: Settings = { ...createDefaultSettings(), timeline: createTimeline({ duration: 20, fps: 24, tracks: [x() as Track] }) }
    expect(normalizeSettings(s)).toEqual(s)
    expect(normalizeSettings(JSON.parse(JSON.stringify(s)))).toEqual(s)
  })

  it('drops tracks that point at nothing, at a field that cannot be animated, or at the wrong kind of value', () => {
    const tracks = [
      x({ id: 'ok' }),
      x({ id: 'no-layer', target: { owner: 'layer', id: 'ghost', field: 'x' } }),
      x({ id: 'no-field', target: { owner: 'layer', id: 'blue', field: 'wobble' } }),
      x({ id: 'enum', target: { owner: 'layer', id: 'blue', field: 'shape' } }),
      x({ id: 'kind', target: { owner: 'effect', id: 'fx-glow', field: 'kind' } }),
      x({ id: 'flag', target: { owner: 'effect', id: 'fx-glow', field: 'enabled' } }),
      x({ id: 'bad-owner', target: { owner: 'root', id: 'blue', field: 'x' } }),
      x({ id: 'junk' , target: null }),
      'nonsense',
    ]
    expect(withTracks(tracks).timeline.tracks.map((t) => t.id)).toEqual(['ok'])
  })

  it('sorts keys, lets the later of two keys at one time win, clamps times, and falls back to linear', () => {
    const t = withTracks([
      x({ keys: [{ t: 3, value: 0.3, ease: 'wobbly' }, { t: 1, value: 0.1, ease: 'circ' }, { t: 1, value: 0.9, ease: 'linear' }, { t: -4, value: 0.5, ease: 'linear' }, { t: 5000, value: 0.6, ease: 'linear' }] }),
    ]).timeline.tracks[0]
    expect(t.keys.map((k) => [k.t, k.value, k.ease])).toEqual([
      [0, 0.5, 'linear'],
      [1, 0.9, 'linear'],
      [3, 0.3, 'linear'],
      [120, 0.6, 'linear'],
    ])
  })

  it('drops keys with the wrong kind of value, clamps numbers to the range, and drops a track left with no keys', () => {
    const t = withTracks([x({ keys: [{ t: 0, value: 'red' }, { t: 1, value: 7 }, { t: 2, value: Number.NaN }, { t: 'soon', value: 0.2 }] }), x({ id: 'empty', target: { owner: 'layer', id: 'red', field: 'x' }, keys: [] })]).timeline.tracks
    expect(t).toHaveLength(1)
    expect(t[0].keys).toEqual([{ t: 1, value: 1, ease: 'linear' }])
  })

  it('normalises colour keys and refuses numbers on colour tracks', () => {
    const t = withTracks([{ id: 'c', target: { owner: 'layer', id: 'blue', field: 'hex' }, keys: [{ t: 0, value: '#ABC' }, { t: 1, value: 4 }, { t: 2, value: 'nope' }, { t: 3, value: '#FF0000' }] }]).timeline.tracks[0]
    expect(t.keys.map((k) => k.value)).toEqual(['#aabbcc', '#ff0000'])
    expect(t.range).toBeUndefined()
  })

  it('keeps a short label and drops anything that is not text', () => {
    expect(withTracks([x({ label: '  Position X ' })]).timeline.tracks[0].label).toBe('Position X')
    expect(withTracks([x({ label: 'y'.repeat(99) })]).timeline.tracks[0].label).toHaveLength(40)
    expect(withTracks([x({ label: 7 })]).timeline.tracks[0]).not.toHaveProperty('label')
    expect(withTracks([x({ label: '   ' })]).timeline.tracks[0]).not.toHaveProperty('label')
  })

  it('discards a nonsensical range but keeps the keys', () => {
    const t = withTracks([x({ range: { min: 5, max: 1, step: 0 } })]).timeline.tracks[0]
    expect(t.range).toBeUndefined()
    expect(t.keys).toHaveLength(2)
  })

  it('allows one track per property and repairs duplicate or missing track ids', () => {
    const tracks = withTracks([x({ id: 'same' }), x({ id: 'same', target: { owner: 'layer', id: 'red', field: 'x' } }), x({ id: undefined, target: { owner: 'layer', id: 'red', field: 'y' } }), x({ id: 'twin' })]).timeline.tracks
    expect(tracks).toHaveLength(3)
    expect(new Set(tracks.map((t) => t.id)).size).toBe(3)
  })

  it('clamps duration and frame rate, and caps the number of tracks', () => {
    expect(withTracks([], { duration: 0.2, fps: 0 }).timeline).toMatchObject({ duration: 1, fps: 1 })
    expect(withTracks([], { duration: 99999, fps: 1000 }).timeline).toMatchObject({ duration: 120, fps: 120 })
    expect(withTracks([], { duration: 'long', fps: null }).timeline).toMatchObject({ duration: 10, fps: 30 })
    const many = Array.from({ length: MAX_TRACKS + 50 }, (_, i) => x({ id: `t${i}`, target: { owner: 'layer', id: 'blue', field: i % 2 ? 'x' : 'y' } }))
    expect(withTracks(many).timeline.tracks.length).toBeLessThanOrEqual(2)
  })
})

describe('normalizeSnapPrefs', () => {
  it('starts with snapping on, ten times a second', () => {
    expect(normalizeSnapPrefs(undefined)).toEqual({ enabled: true, perSecond: 10 })
    expect(normalizeSnapPrefs('nope')).toEqual({ enabled: true, perSecond: 10 })
  })

  it('keeps valid saved choices and drops anything else', () => {
    expect(normalizeSnapPrefs({ enabled: false, perSecond: 4 })).toEqual({ enabled: false, perSecond: 4 })
    expect(normalizeSnapPrefs({ enabled: 'no', perSecond: 7 })).toEqual({ enabled: true, perSecond: 10 })
    expect(normalizeSnapPrefs({ perSecond: 1000 }).perSecond).toBe(10)
  })
})

describe('normalizeMotionPrefs', () => {
  it('starts with MP4 at the document size, and GIFs at half size, 15 fps, dithered', () => {
    expect(normalizeMotionPrefs(undefined)).toEqual({ format: 'mp4', quality: 0.8, videoScale: 1, gifScale: 0.5, gifFps: 15, gifDither: true })
    expect(normalizeMotionPrefs(7)).toEqual(DEFAULT_MOTION)
  })

  it('keeps what the panel offers and drops everything else', () => {
    expect(normalizeMotionPrefs({ format: 'gif', quality: 0.4, videoScale: 2, gifScale: 0.25, gifFps: 25, gifDither: false })).toEqual({ format: 'gif', quality: 0.4, videoScale: 2, gifScale: 0.25, gifFps: 25, gifDither: false })
    const bad = normalizeMotionPrefs({ format: 'avi', quality: 'high', videoScale: 3, gifScale: 2, gifFps: 17, gifDither: 'yes' })
    expect(bad).toEqual(DEFAULT_MOTION)
  })

  it('clamps the quality', () => {
    expect(normalizeMotionPrefs({ quality: 9 }).quality).toBe(1)
    expect(normalizeMotionPrefs({ quality: -1 }).quality).toBe(0.1)
  })

  it('is what old saved export preferences, which have no motion section, get', () => {
    expect(normalizeExportPrefs({ format: 'webp', quality: 0.7, scale: 2, svgMode: 'native' }).motion).toEqual(DEFAULT_MOTION)
  })
})
