import { describe, expect, it } from 'vitest'
import { autoScrollSpeed, shiftFor, targetIndex } from './reorder'

const centres = [20, 70, 120, 170] // four 40px rows with a 10px gap

describe('targetIndex', () => {
  it('stays put until the row passes a neighbour', () => {
    expect(targetIndex(centres, 1, 70)).toBe(1)
    expect(targetIndex(centres, 1, 90)).toBe(1)
  })

  it('moves down past neighbours whose centre it crosses', () => {
    expect(targetIndex(centres, 0, 121)).toBe(2)
    expect(targetIndex(centres, 0, 400)).toBe(3)
  })

  it('moves up and is clamped at the top', () => {
    expect(targetIndex(centres, 3, 69)).toBe(1)
    expect(targetIndex(centres, 3, -500)).toBe(0)
  })
})

describe('shiftFor', () => {
  it('opens a gap by sliding the rows between the start and the target', () => {
    const shifts = (from: number, to: number) => centres.map((_, i) => shiftFor(i, from, to, 50))
    expect(shifts(0, 2)).toEqual([0, -50, -50, 0])
    expect(shifts(3, 1)).toEqual([0, 50, 50, 0])
    expect(shifts(1, 1)).toEqual([0, 0, 0, 0])
  })

  it('agrees with targetIndex: the shifted rows plus the dragged row form the new order', () => {
    for (const from of [0, 1, 2, 3]) {
      for (const to of [0, 1, 2, 3]) {
        const order = centres.map((c, i) => ({ i, y: i === from ? centres[to] : c + shiftFor(i, from, to, 50) }))
        order.sort((a, b) => a.y - b.y)
        const expected = centres.map((_, i) => i).filter((i) => i !== from)
        expected.splice(to, 0, from)
        expect(order.map((o) => o.i)).toEqual(expected)
      }
    }
  })
})

describe('autoScrollSpeed', () => {
  it('scrolls only near the edges, faster the closer the pointer gets', () => {
    expect(autoScrollSpeed(300, 100, 500)).toBe(0)
    expect(autoScrollSpeed(100, 100, 500)).toBe(-14)
    expect(autoScrollSpeed(124, 100, 500)).toBeCloseTo(-7)
    expect(autoScrollSpeed(500, 100, 500)).toBe(14)
    expect(autoScrollSpeed(40, 100, 500)).toBe(-14)
  })
})
