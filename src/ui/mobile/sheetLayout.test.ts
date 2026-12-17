import { describe, expect, it } from 'vitest'
import { canvasShare, clampSheetHeight, dockWidth, MIN_CANVAS_SHARE, RAIL_WIDTH, sheetHeights, snapTo, STRIP_HEIGHT } from './sheetLayout'

describe('sheetHeights', () => {
  it('never lets the sheet take more than its share, so the canvas keeps at least 40%, at any screen height', () => {
    for (let available = 120; available <= 1600; available++) {
      const h = sheetHeights(available)
      for (const snap of ['closed', 'half', 'tall'] as const) {
        expect(canvasShare(available, h[snap])).toBeGreaterThanOrEqual(MIN_CANVAS_SHARE)
      }
      expect(h.closed).toBe(0)
      expect(h.half).toBeLessThanOrEqual(h.tall)
      expect(h.half).toBeGreaterThanOrEqual(0)
    }
  })

  it('still leaves the canvas 40% when the scrub strip takes its own space out of the shared area', () => {
    for (let available = 120; available <= 1600; available++) {
      const h = sheetHeights(available, STRIP_HEIGHT)
      for (const snap of ['closed', 'half', 'tall'] as const) {
        expect(canvasShare(available, h[snap], STRIP_HEIGHT)).toBeGreaterThanOrEqual(MIN_CANVAS_SHARE)
        expect(h[snap]).toBeGreaterThanOrEqual(0)
      }
      expect(h.half).toBeLessThanOrEqual(h.tall)
    }
  })

  it('gives up exactly the strip from the tall state, and from half only when that gets too big', () => {
    expect(sheetHeights(700, STRIP_HEIGHT)).toEqual({ closed: 0, half: 308, tall: 420 - STRIP_HEIGHT })
    expect(sheetHeights(400, STRIP_HEIGHT).half).toBeLessThanOrEqual(sheetHeights(400, STRIP_HEIGHT).tall)
    expect(sheetHeights(60, 500)).toEqual({ closed: 0, half: 0, tall: 0 })
  })

  it('has a taller state that is meaningfully bigger than half on real screens', () => {
    const h = sheetHeights(700)
    expect(h).toEqual({ closed: 0, half: 308, tall: 420 })
    expect(h.tall - h.half).toBeGreaterThan(80)
  })

  it('copes with a collapsed or negative space', () => {
    expect(sheetHeights(0)).toEqual({ closed: 0, half: 0, tall: 0 })
    expect(sheetHeights(-50)).toEqual({ closed: 0, half: 0, tall: 0 })
    expect(canvasShare(0, 0)).toBe(1)
  })
})

describe('dockWidth', () => {
  it('leaves the canvas at least 40% of the width, next to the tab rail, on every landscape phone', () => {
    for (let w = 560; w <= 1000; w++) {
      const dock = dockWidth(w)
      expect((w - dock - RAIL_WIDTH) / w).toBeGreaterThanOrEqual(MIN_CANVAS_SHARE)
    }
  })

  it('is capped so a wide screen does not get an oversized panel', () => {
    expect(dockWidth(2000)).toBe(400)
    expect(dockWidth(844)).toBe(354)
  })
})

describe('snapTo', () => {
  const heights = sheetHeights(700)

  it('settles on the nearest snap when released without speed', () => {
    expect(snapTo(10, 0, heights)).toBe('closed')
    expect(snapTo(150, 0, heights)).toBe('closed') // 154 is the midpoint
    expect(snapTo(160, 0, heights)).toBe('half')
    expect(snapTo(300, 0, heights)).toBe('half')
    expect(snapTo(400, 0, heights)).toBe('tall')
  })

  it('follows a flick: fast upwards goes taller, fast downwards goes smaller', () => {
    expect(snapTo(250, 1.2, heights)).toBe('tall')
    expect(snapTo(250, -1.5, heights)).toBe('closed')
    expect(snapTo(330, -0.6, heights)).toBe('half')
  })

  it('never returns a snap that does not exist for tiny sheets', () => {
    expect(snapTo(5, 3, sheetHeights(0))).toBe('closed')
  })
})

describe('clampSheetHeight', () => {
  it('stops a drag at zero and at the maximum', () => {
    const heights = sheetHeights(700)
    expect(clampSheetHeight(-20, heights)).toBe(0)
    expect(clampSheetHeight(999, heights)).toBe(heights.tall)
    expect(clampSheetHeight(200, heights)).toBe(200)
  })
})
