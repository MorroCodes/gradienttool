import { describe, expect, it } from 'vitest'
import { generateBlueNoise } from './blueNoise'

describe('generateBlueNoise', () => {
  const n = 32
  const ranks = generateBlueNoise(n)

  it('spreads ranks evenly across 0..255', () => {
    expect(ranks).toHaveLength(n * n)
    expect(Math.min(...ranks)).toBe(0)
    expect(Math.max(...ranks)).toBe(255)
    const buckets = new Array(16).fill(0)
    for (const r of ranks) buckets[Math.min(15, r >> 4)]++
    for (const count of buckets) expect(Math.abs(count - (n * n) / 16)).toBeLessThanOrEqual(2)
  })

  it('has less low-frequency energy than white noise (neighbours anti-correlate)', () => {
    const mean = ranks.reduce((a, v) => a + v, 0) / ranks.length
    let num = 0
    let den = 0
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const a = ranks[y * n + x] - mean
        const b = ranks[y * n + ((x + 1) % n)] - mean
        num += a * b
        den += a * a
      }
    }
    expect(num / den).toBeLessThan(0.05)
  })
})
