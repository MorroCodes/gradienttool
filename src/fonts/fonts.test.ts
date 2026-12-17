import { describe, expect, it } from 'vitest'
import { EFFECT_DEFAULTS } from '@/state/defaults'
import { createDefaultSettings, makeEffect } from '@/state/defaults'
import { BUNDLED_FACES, fontFileName } from './bundled'
import { canvasFont, findFont, fontsUsed, isFontReady, svgFont, SYSTEM_FONTS } from './registry'
import { fontShorthand, parseFontStyle, quoteFamily } from './style'

describe('parseFontStyle', () => {
  it('reads weight and slant from a style name', () => {
    expect(parseFontStyle('Regular')).toEqual({ weight: 400, italic: false })
    expect(parseFontStyle('Bold Italic')).toEqual({ weight: 700, italic: true })
    expect(parseFontStyle('Semibold')).toEqual({ weight: 600, italic: false })
    expect(parseFontStyle('Demi Bold')).toEqual({ weight: 600, italic: false })
    expect(parseFontStyle('ExtraLight')).toEqual({ weight: 200, italic: false })
    expect(parseFontStyle('Extra Bold')).toEqual({ weight: 800, italic: false })
    expect(parseFontStyle('Black Oblique')).toEqual({ weight: 900, italic: true })
    expect(parseFontStyle('Medium')).toEqual({ weight: 500, italic: false })
  })

  it('does not mistake a lighter weight for a bolder one', () => {
    expect(parseFontStyle('Light').weight).toBe(300)
    expect(parseFontStyle('Hairline').weight).toBe(100)
  })
})

describe('CSS helpers', () => {
  it('quotes family names, escaping quotes and backslashes', () => {
    expect(quoteFamily('Satoshi Bold')).toBe('"Satoshi Bold"')
    expect(quoteFamily('A"B\\C')).toBe('"A\\"B\\\\C"')
  })

  it('writes a font shorthand', () => {
    expect(fontShorthand({ css: '"X", sans-serif', weight: 700, italic: true }, 40)).toBe('italic 700 40px "X", sans-serif')
    expect(fontShorthand({ css: '"X", sans-serif', weight: 400, italic: false }, 12.5)).toBe('400 12.5px "X", sans-serif')
  })
})

describe('bundled fonts', () => {
  it('has unique names and unique files', () => {
    expect(new Set(BUNDLED_FACES.map((f) => f.name)).size).toBe(BUNDLED_FACES.length)
    expect(new Set(BUNDLED_FACES.map(fontFileName)).size).toBe(BUNDLED_FACES.length)
  })

  it('includes the font a new text effect starts with', () => {
    expect(findFont(EFFECT_DEFAULTS.text.font)?.source).toBe('bundled')
  })

  it('does not collide with the system entries', () => {
    for (const s of SYSTEM_FONTS) expect(BUNDLED_FACES.some((f) => f.name === s.name)).toBe(false)
  })
})

describe('font lookup', () => {
  it('draws a known face under its own alias with its weight and slant', () => {
    expect(canvasFont('Gambetta Italic', 50)).toBe('italic 400 50px "Gambetta Italic", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif')
  })

  it('hands an unknown name to the browser as a family, so an installed font still works', () => {
    expect(canvasFont('Comic Sans MS', 20)).toContain('"Comic Sans MS"')
    expect(isFontReady('Comic Sans MS')).toBe(true)
    expect(isFontReady('Sans-serif')).toBe(true)
  })

  it('waits for a bundled face until it has loaded', () => {
    expect(isFontReady('Satoshi Bold')).toBe(false)
  })

  it('names the real family for SVG, with a generic fallback by kind', () => {
    expect(svgFont('Satoshi Bold')).toEqual({ family: 'Satoshi', weight: 700, italic: false, generic: 'sans-serif' })
    expect(svgFont('Gambetta Italic')).toEqual({ family: 'Gambetta', weight: 400, italic: true, generic: 'serif' })
    expect(svgFont('Serif')).toMatchObject({ family: 'serif', generic: 'serif' })
    expect(svgFont('Nope')).toEqual({ family: 'Nope', weight: 400, italic: false, generic: 'sans-serif' })
  })
})

describe('fontsUsed', () => {
  it('lists each font of the enabled, non-empty text effects once', () => {
    const s = createDefaultSettings()
    s.effects = [
      makeEffect('text', { font: 'Satoshi Bold' }),
      makeEffect('text', { font: 'Satoshi Bold' }),
      makeEffect('text', { font: 'Erode' }),
      makeEffect('text', { font: 'Boska', enabled: false }),
      makeEffect('text', { font: 'Zodiak', text: '  ' }),
      makeEffect('glow'),
    ]
    expect(fontsUsed(s)).toEqual(['Satoshi Bold', 'Erode'])
    expect(fontsUsed({ ...s, effectsHidden: true })).toEqual([])
  })
})
