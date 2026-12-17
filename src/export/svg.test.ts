import { describe, expect, it } from 'vitest'
import { createDefaultSettings, makeEffect, makeLayer } from '@/state/defaults'
import { SHAPES, type Settings } from '@/state/types'
import { buildSvg, droppedByNativeSvg, embedRasterSvg, falloff } from './svg'

const plain = (): Settings => {
  const s = createDefaultSettings()
  s.effects = []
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

  it('reports features that cannot be vectorised, in stack order', () => {
    const s = plain()
    s.effects = [
      makeEffect('warp3d'),
      makeEffect('fluted'),
      makeEffect('glitch'),
      makeEffect('chromatic'),
      makeEffect('halftone'),
      makeEffect('dither'),
      makeEffect('warp2d', { type: 'swirl' }),
    ]
    expect(buildSvg(s, 10, 10).dropped).toEqual(['Warp 3D', 'Fluted glass', 'Glitch', 'Chromatic aberration', 'Halftone', 'Dithering', 'Warp 2D (swirl)'])
  })

  it('writes text as live SVG text and does not report it as dropped', () => {
    const s = plain()
    s.width = 1000
    s.height = 500
    s.effects = [makeEffect('text', { text: 'A & <B>\nsecond', font: 'Gambetta Italic', align: 'right', size: 100, letterSpacing: 0.1, lineHeight: 1.2, x: 0.9, y: 0.5, hex: '#ff8800', opacity: 0.5, blend: 'multiply' })]
    const { svg, dropped } = buildSvg(s, 100, 50)
    expect(dropped).toEqual([])
    expect(svg).toContain('A &amp; &lt;B&gt;')
    expect(svg).toContain('text-anchor="end"')
    expect(svg).toContain("font-family=\"'Gambetta', serif\"")
    expect(svg).toContain('font-style="italic"')
    // 100 px on a 1000 px tall reference is 50 user units on this 500 px tall document, so spacing is 0.1 em = 5.
    expect(svg).toContain('font-size="50"')
    expect(svg).toContain('letter-spacing="5"')
    expect(svg).toContain('fill="#ff8800"')
    expect(svg).toContain('fill-opacity="0.5"')
    expect(svg).toContain('mix-blend-mode:multiply')
    // Two lines are centred on y = 250, 60 apart.
    expect(svg).toContain('x="900" y="220"')
    expect(svg).toContain('x="900" y="280"')
  })

  it('skips empty text and disabled text', () => {
    const s = plain()
    s.effects = [makeEffect('text', { text: '  ' }), makeEffect('text', { enabled: false })]
    expect(buildSvg(s, 10, 10).svg).not.toContain('<text')
  })

  it('ignores disabled effects', () => {
    const s = plain()
    s.effects = [makeEffect('fluted', { enabled: false }), makeEffect('glow', { enabled: false })]
    const { svg, dropped } = buildSvg(s, 10, 10)
    expect(dropped).toEqual([])
    expect(svg).not.toContain('<filter')
  })

  it('approximates 2D warp, glow and grain with filters', () => {
    const { svg, dropped } = buildSvg(createDefaultSettings(), 10, 10)
    expect(svg).toContain('feDisplacementMap')
    expect(svg).toContain('feGaussianBlur')
    expect(svg).toContain('feTurbulence')
    expect(dropped).toEqual([])
  })

  it('applies effects in stack order, each wrapping the ones before it', () => {
    const filterFor = (svg: string, id: string) => svg.match(new RegExp(`<filter id="${id}".*?</filter>`))?.[0] ?? ''
    const a = plain()
    a.effects = [makeEffect('warp2d'), makeEffect('glow')]
    const b = plain()
    b.effects = [makeEffect('glow'), makeEffect('warp2d')]
    const svgA = buildSvg(a, 10, 10).svg
    const svgB = buildSvg(b, 10, 10).svg
    expect(filterFor(svgA, 'fx0')).toContain('feDisplacementMap')
    expect(filterFor(svgB, 'fx0')).toContain('feComponentTransfer')
    // The last effect is the outermost group.
    expect(svgA).toContain('<g filter="url(#fx1)"><g filter="url(#fx0)">')
  })

  it('emits a separate filter for each copy of a repeated effect', () => {
    const s = plain()
    s.effects = [makeEffect('glow', { intensity: 0.5 }), makeEffect('glow', { intensity: 1.5 })]
    const { svg } = buildSvg(s, 10, 10)
    expect(svg.match(/<filter id="fx\d"/g)).toHaveLength(2)
    expect(svg).toMatch(/values="0\.5\d* 0/)
  })
})

describe('droppedByNativeSvg', () => {
  it('lists only enabled effects the native export cannot draw, with repeat numbering', () => {
    const s = plain()
    s.effects = [makeEffect('glow'), makeEffect('fluted'), makeEffect('fluted'), makeEffect('halftone', { enabled: false }), makeEffect('warp2d', { type: 'swirl' })]
    expect(droppedByNativeSvg(s)).toEqual(['Fluted glass 1', 'Fluted glass 2', 'Warp 2D (swirl)'])
  })

  it('lists nothing while the effects are hidden, and buildSvg agrees', () => {
    const s = plain()
    s.effects = [makeEffect('glow'), makeEffect('fluted')]
    s.effectsHidden = true
    expect(droppedByNativeSvg(s)).toEqual([])
    const out = buildSvg(s, 10, 10)
    expect(out.dropped).toEqual([])
    expect(out.svg).not.toMatch(/<filter id="fx\d"/)
  })

  it('cannot draw a lens', () => {
    const s = plain()
    s.effects = [makeEffect('lens'), makeEffect('glow')]
    expect(droppedByNativeSvg(s)).toEqual(['Lens distortion'])
  })

  it('agrees with what buildSvg reports', () => {
    const s = plain()
    s.effects = [makeEffect('chromatic'), makeEffect('vignette')]
    expect(droppedByNativeSvg(s)).toEqual(buildSvg(s, 10, 10).dropped)
  })
})

describe('embedRasterSvg', () => {
  it('wraps a data URL in an image element', () => {
    expect(embedRasterSvg('data:image/png;base64,AAAA', 40, 20)).toContain('<image width="40" height="20"')
  })
})
