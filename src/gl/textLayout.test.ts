import { describe, expect, it } from 'vitest'
import { fitScale, layoutBlock, visibleWindow, type BlockInput } from './textLayout'

const base: BlockInput = { widths: [200], ascent: 80, descent: 20, fontPx: 100, lineHeight: 1, align: 'left', x: 500, y: 300 }

describe('layoutBlock', () => {
  it('puts the anchor at the left edge, the middle or the right edge of a line', () => {
    expect(layoutBlock({ ...base, align: 'left' }).lines[0].left).toBe(500)
    expect(layoutBlock({ ...base, align: 'center' }).lines[0].left).toBe(400)
    expect(layoutBlock({ ...base, align: 'right' }).lines[0].left).toBe(300)
  })

  it('aligns every line of a block to the same anchor', () => {
    const b = layoutBlock({ ...base, widths: [100, 300, 200], align: 'center' })
    expect(b.lines.map((l) => l.left + [100, 300, 200][b.lines.indexOf(l)] / 2)).toEqual([500, 500, 500])
    expect(b.box.left).toBe(350)
    expect(b.box.right).toBe(650)
  })

  it('centres the block vertically on y, whatever the line height', () => {
    for (const lineHeight of [0.8, 1, 1.5]) {
      const b = layoutBlock({ ...base, widths: [10, 10, 10], lineHeight })
      expect((b.box.top + b.box.bottom) / 2).toBeCloseTo(300)
      expect(b.box.bottom - b.box.top).toBeCloseTo(3 * 100 * lineHeight)
    }
  })

  it('spaces baselines by font size times line height', () => {
    const b = layoutBlock({ ...base, widths: [10, 10, 10], lineHeight: 1.4 })
    expect(b.lines[1].baseline - b.lines[0].baseline).toBeCloseTo(140)
    expect(b.lines[2].baseline - b.lines[1].baseline).toBeCloseTo(140)
  })

  it('centres a line\'s content area in its line box, so the glyphs sit around y', () => {
    // One line: the content area (ascent + descent = 100) is centred on y, so the baseline is y + (ascent - descent) / 2.
    expect(layoutBlock(base).lines[0].baseline).toBeCloseTo(300 + (80 - 20) / 2)
  })

  it('gives empty text a box that is just its anchor, not NaN', () => {
    const b = layoutBlock({ ...base, widths: [0] })
    expect(b.box.left).toBe(500)
    expect(b.box.right).toBe(500)
  })
})

describe('visibleWindow', () => {
  const box = { left: 100.4, top: 50.2, right: 300.6, bottom: 150.1 }

  it('rounds outward to whole pixels and adds the padding', () => {
    expect(visibleWindow(box, 10, 1000, 1000)).toEqual({ x: 90, y: 40, w: 221, h: 121 })
  })

  it('is cut to the frame', () => {
    const w = visibleWindow({ left: -500, top: -500, right: 5000, bottom: 5000 }, 10, 800, 600)
    expect(w).toEqual({ x: 0, y: 0, w: 800, h: 600 })
  })

  it('is null when the text lies entirely off the artboard', () => {
    expect(visibleWindow({ left: 2000, top: 10, right: 2200, bottom: 100 }, 10, 800, 600)).toBeNull()
    expect(visibleWindow({ left: 10, top: -400, right: 100, bottom: -200 }, 10, 800, 600)).toBeNull()
  })

  it('keeps a window that only the padding reaches into the frame', () => {
    expect(visibleWindow({ left: 805, top: 10, right: 900, bottom: 100 }, 20, 800, 600)).toEqual({ x: 785, y: 0, w: 15, h: 120 })
  })
})

describe('fitScale', () => {
  it('leaves ordinary windows alone', () => {
    expect(fitScale(1600, 1000)).toBe(1)
  })

  it('shrinks a huge one to the pixel budget', () => {
    const s = fitScale(8000, 8000, 16_000_000)
    expect(s).toBeLessThan(1)
    expect(8000 * s * 8000 * s).toBeCloseTo(16_000_000)
  })
})
