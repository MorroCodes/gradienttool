import { describe, expect, it } from 'vitest'
import { createDefaultSettings, makeLayer } from '@/state/defaults'
import { SHAPES, type Settings } from '@/state/types'
import { buildSvg, embedRasterSvg, falloff } from './svg'

const plain = (): Settings => {
  const s = createDefaultSettings()
  s.warp2d.enabled = false
  s.glow.enabled = false
  s.grain.enabled = false
  return s
}

describe('falloff', () => {
  it('is opaque in the middle and transparent at the edge', () => {
    expect(falloff(0, 0.5)).toBe(1)
    expect(falloff(1, 0.5)).toBe(0)
  })

  it('stays flat until the feather region starts', () => {
    expect(falloff(0.5, 0.5)).toBe(1)
    expect(falloff(0.75, 0.5)).toBeGreaterThan(0)
    expect(falloff(0.75, 0.5)).toBeLessThan(1)
  })

  it('has a hard edge when feather is zero', () => {
    expect(falloff(0.99, 0)).toBe(1)
    expect(falloff(1, 0)).toBe(0)
  })
})

describe('buildSvg', () => {
  it('emits a root svg with the document size as viewBox', () => {
    const { svg } = buildSvg(plain(), 800, 500)
    expect(svg).toContain('width="800" height="500"')
    expect(svg).toContain('viewBox="0 0 1600 1000"')
  })

  it('creates the right primitive for every shape', () => {
    for (const shape of SHAPES) {
      const s = plain()
      s.layers = [makeLayer({ shape })]
      const { svg } = buildSvg(s, 100, 100)
      const expected = { radial: '<radialGradient', linear: '<linearGradient', reflected: '<linearGradient', diamond: '<polygon', conic: '<path' }[shape]
      expect(svg, shape).toContain(expected)
      expect(svg, shape).not.toMatch(/NaN|undefined|Infinity/)
    }
  })

  it('maps blend modes to CSS and skips the property for normal', () => {
    const s = plain()
    s.layers = [makeLayer({ blend: 'normal' }), makeLayer({ blend: 'add' }), makeLayer({ blend: 'soft-light' })]
    const { svg } = buildSvg(s, 100, 100)
    expect(svg).toContain('mix-blend-mode:plus-lighter')
    expect(svg).toContain('mix-blend-mode:soft-light')
    expect(svg.match(/mix-blend-mode:normal/g)).toBeNull()
  })

  it('leaves out hidden layers', () => {
    const s = plain()
    s.layers = [makeLayer({ visible: false }), makeLayer()]
    const { svg } = buildSvg(s, 100, 100)
    expect(svg.match(/<radialGradient id="l\d"/g)).toHaveLength(1)
  })

  it('omits the background rect for transparent documents', () => {
    const s = plain()
    s.background.transparent = true
    expect(buildSvg(s, 10, 10).svg).not.toContain(`fill="${s.background.hex}"`)
  })

  it('reports features that cannot be vectorised', () => {
    const s = plain()
    s.warp3d.enabled = true
    s.fluted.enabled = true
    s.glitch.enabled = true
    s.chromatic.enabled = true
    s.halftone.enabled = true
    s.dither.enabled = true
    s.warp2d = { ...s.warp2d, enabled: true, type: 'swirl' }
    expect(buildSvg(s, 10, 10).dropped).toEqual(['3D warp', 'Fluted glass', 'Glitch', 'Chromatic aberration', 'Halftone', 'Dithering', 'Swirl warp'])
  })

  it('approximates 2D warp, glow and grain with filters', () => {
    const s = createDefaultSettings()
    const { svg, dropped } = buildSvg(s, 10, 10)
    expect(svg).toContain('feDisplacementMap')
    expect(svg).toContain('id="glow"')
    expect(svg).toContain('id="grain"')
    expect(dropped).toEqual([])
  })
})

describe('embedRasterSvg', () => {
  it('wraps a data URL in an image element', () => {
    expect(embedRasterSvg('data:image/png;base64,AAAA', 40, 20)).toContain('<image width="40" height="20"')
  })
})
