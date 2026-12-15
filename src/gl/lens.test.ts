import { describe, expect, it } from 'vitest'
import { frameMargin, lensParams, lensSample } from './lens'

const frame = (aspect: number): [number, number][] => [
  [-aspect / 2, -0.5],
  [aspect / 2, -0.5],
  [-aspect / 2, 0.5],
  [aspect / 2, 0.5],
]
const base = { amount: 0, zoom: 1, cx: 0.5, cy: 0.5, repeat: true }
const inside = (q: [number, number], aspect: number) => frameMargin(q, aspect) >= -1e-9

describe('lensParams / lensSample', () => {
  it('is the identity at amount 0 and zoom 1', () => {
    const q = lensParams(base, 1.6)
    for (const p of [[0.2, -0.1], [-0.7, 0.4], [0, 0]] as [number, number][]) {
      const [x, y] = lensSample(p, q)
      expect(x).toBeCloseTo(p[0])
      expect(y).toBeCloseTo(p[1])
    }
  })

  it('never moves the optical centre', () => {
    for (const amount of [-1, 0.7]) {
      const q = lensParams({ amount, zoom: 1.3, cx: 0.3, cy: 0.8, repeat: true }, 1.5)
      const [x, y] = lensSample(q.centre, q)
      expect(x).toBeCloseTo(q.centre[0])
      expect(y).toBeCloseTo(q.centre[1])
    }
  })

  it('puts the centre where the artboard fraction says (y flips because positions are y-up)', () => {
    expect(lensParams({ ...base, cx: 0, cy: 0 }, 2).centre).toEqual([-1, 0.5])
    expect(lensParams({ ...base, cx: 1, cy: 1 }, 2).centre).toEqual([1, -0.5])
  })

  it('samples further out for a barrel and closer in for a pincushion, with the corner as the reference', () => {
    const corner: [number, number] = [0.5, 0.5]
    const reach = (amount: number) => {
      // Zoom 1 with repeat off, so only the lens itself acts.
      const [x, y] = lensSample(corner, lensParams({ ...base, amount, repeat: false }, 1))
      return Math.hypot(x, y) / Math.hypot(...corner)
    }
    expect(reach(1)).toBeGreaterThan(3)
    expect(reach(-1)).toBeLessThan(1 / 3)
    expect(reach(0.5)).toBeGreaterThan(1)
    expect(reach(-0.5)).toBeLessThan(1)
    // Both directions are exactly mirrored in log space.
    expect(reach(1) * reach(-1)).toBeCloseTo(1)
    // Near the centre almost nothing happens.
    expect(lensSample([0.01, 0], lensParams({ ...base, amount: -1 }, 1))[0]).toBeCloseTo(0.01, 2)
  })

  it('never samples outside the frame when zoom >= 1 and the background repeats, whatever the amount, aspect and centre', () => {
    for (const aspect of [0.5, 1, 1.78, 3]) {
      for (const amount of [-1, -0.4, 0.3, 1]) {
        for (const [cx, cy] of [[0.5, 0.5], [0, 0], [1, 0.2], [0.15, 0.9]]) {
          const q = lensParams({ amount, zoom: 1, cx, cy, repeat: true }, aspect)
          for (const p of frame(aspect)) expect(inside(lensSample(p, q), aspect)).toBe(true)
          for (let i = 0; i <= 20; i++) expect(inside(lensSample([(i / 10 - 1) * (aspect / 2), 0.5], q), aspect)).toBe(true)
        }
      }
    }
  })

  it('stays strictly increasing along any ray at any strength, so the image never folds over itself', () => {
    for (const amount of [-1, -0.6, 0.6, 1]) {
      const q = lensParams({ ...base, amount, cx: 0.1, cy: 0.9 }, 1.6)
      let prev = -Infinity
      // Well past the far corner: unlike the classic polynomial, there is no turning point.
      for (let i = 0; i <= 300; i++) {
        const t = i / 100
        const [x, y] = lensSample([q.centre[0] + t * 0.8, q.centre[1] + t * 0.5], q)
        const r = Math.hypot(x - q.centre[0], y - q.centre[1])
        expect(r).toBeGreaterThan(prev)
        prev = r
      }
    }
  })

  describe('with the background not repeating', () => {
    it('clips instead of filling, so the barrel leaves its corners empty and the globe appears', () => {
      const q = lensParams({ ...base, amount: 0.8, repeat: false }, 1.5)
      expect(q.clip).toBe(true)
      expect(q.scale).toBe(1)
      for (const p of frame(1.5)) expect(inside(lensSample(p, q), 1.5)).toBe(false)
      expect(inside(lensSample([0, 0], q), 1.5)).toBe(true)
      expect(lensParams({ ...base, amount: 0.8 }, 1.5).clip).toBe(false)
    })

    it('leaves nothing empty for a pincushion at zoom 1, and shrinks into a smaller globe as the zoom drops', () => {
      const pin = lensParams({ ...base, amount: -0.8, repeat: false }, 1.5)
      for (const p of frame(1.5)) expect(inside(lensSample(p, pin), 1.5)).toBe(true)
      const empty = (zoom: number) => {
        const q = lensParams({ ...base, amount: 0.8, zoom, repeat: false }, 1)
        let n = 0
        for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) if (!inside(lensSample([i / 39 - 0.5, j / 39 - 0.5], q), 1)) n++
        return n
      }
      expect(empty(0.5)).toBeGreaterThan(empty(1))
      expect(empty(1)).toBeGreaterThan(0)
    })
  })

  it('zooming in magnifies about the centre and zooming out samples past the frame', () => {
    expect(lensSample([0.25, 0.1], lensParams({ ...base, zoom: 2 }, 1))[0]).toBeCloseTo(0.125)
    expect(lensSample([0.5, 0], lensParams({ ...base, zoom: 0.5 }, 1))[0]).toBeCloseTo(1)
  })

  it('clamps out-of-range input instead of exploding or dividing by zero', () => {
    const wild = lensParams({ ...base, amount: -50, zoom: 0 }, 1)
    expect(Number.isFinite(wild.scale)).toBe(true)
    expect(wild.strength).toBe(lensParams({ ...base, amount: -1 }, 1).strength)
    expect(lensParams({ ...base, amount: 50 }, 1).strength).toBe(lensParams({ ...base, amount: 1 }, 1).strength)
  })
})

describe('frameMargin', () => {
  it('is positive inside, zero on the edge and negative outside, for any aspect', () => {
    expect(frameMargin([0, 0], 2)).toBeCloseTo(0.5)
    expect(frameMargin([1, 0], 2)).toBeCloseTo(0)
    expect(frameMargin([0, 0.5], 2)).toBeCloseTo(0)
    expect(frameMargin([1.2, 0], 2)).toBeLessThan(0)
    expect(frameMargin([0, -0.7], 2)).toBeLessThan(0)
  })
})
