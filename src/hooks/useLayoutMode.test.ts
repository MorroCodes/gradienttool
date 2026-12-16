import { describe, expect, it } from 'vitest'
import { layoutMode } from './useLayoutMode'

const phone = (width: number, height: number, coarse = true) => ({ width, screenWidth: width, screenHeight: height, coarsePointer: coarse })

describe('layoutMode', () => {
  it('uses the desktop layout from 1024px up and the bottom sheet below', () => {
    expect(layoutMode(phone(1440, 900, false))).toBe('desktop')
    expect(layoutMode(phone(1024, 768, false))).toBe('desktop')
    expect(layoutMode(phone(1023, 768, false))).toBe('bottom')
    expect(layoutMode(phone(390, 844))).toBe('bottom')
    expect(layoutMode(phone(768, 1024))).toBe('bottom')
  })

  it('docks to the side on a phone held in landscape', () => {
    expect(layoutMode(phone(844, 390))).toBe('side')
    expect(layoutMode(phone(667, 375))).toBe('side')
  })

  it('does not flip to the side layout when the keyboard shrinks a portrait phone', () => {
    // Portrait phone with the keyboard open: the viewport is short and wide-ish, the screen is not.
    expect(layoutMode({ width: 390, screenWidth: 390, screenHeight: 844, coarsePointer: true })).toBe('bottom')
  })

  it('keeps tablets and narrow desktop windows on the bottom sheet', () => {
    expect(layoutMode(phone(1000, 700))).toBe('bottom') // landscape tablet: short side above the phone limit
    expect(layoutMode({ width: 800, screenWidth: 1920, screenHeight: 500, coarsePointer: false })).toBe('bottom')
  })
})
