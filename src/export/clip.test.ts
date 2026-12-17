import { describe, expect, it } from 'vitest'
import { createDefaultSettings, createTimeline } from '@/state/defaults'
import { DEFAULT_MOTION, type MotionPrefs, type Settings } from '@/state/types'
import { bitrateFor, flattenAlpha, frameCount, gifDelays, gifSize, MAX_GIF_FRAMES, MAX_GIF_PIXELS, MAX_VIDEO_PIXELS, planMotion, videoSize } from './clip'

describe('videoSize', () => {
  it('scales the document and keeps both sides even, as H.264 needs', () => {
    expect(videoSize(1600, 1000, 1)).toEqual({ width: 1600, height: 1000, limited: false })
    expect(videoSize(1601, 1003, 1)).toEqual({ width: 1600, height: 1002, limited: false })
    expect(videoSize(1600, 1000, 0.5)).toEqual({ width: 800, height: 500, limited: false })
    expect(videoSize(1001, 1001, 0.5)).toEqual({ width: 500, height: 500, limited: false })
  })

  it('never makes a side smaller than two pixels', () => {
    expect(videoSize(64, 3, 0.5).height).toBeGreaterThanOrEqual(2)
  })

  it('holds a huge document to 4K and says it did, keeping the aspect ratio', () => {
    const s = videoSize(8000, 4000, 2)
    expect(s.limited).toBe(true)
    expect(s.width * s.height).toBeLessThanOrEqual(MAX_VIDEO_PIXELS)
    expect(s.width % 2).toBe(0)
    expect(s.height % 2).toBe(0)
    expect(s.width / s.height).toBeCloseTo(2, 1)
  })

  it('respects the GPU texture limit', () => {
    const s = videoSize(3000, 2000, 1, 2048)
    expect(Math.max(s.width, s.height)).toBeLessThanOrEqual(2048)
    expect(s.limited).toBe(true)
  })
})

describe('gifSize', () => {
  it('has no need for even sides, and is held to Full HD', () => {
    expect(gifSize(1601, 1001, 0.5)).toEqual({ width: 800, height: 500, limited: false })
    expect(gifSize(1600, 1000, 0.25)).toEqual({ width: 400, height: 250, limited: false })
    const big = gifSize(4000, 3000, 1)
    expect(big.limited).toBe(true)
    expect(big.width * big.height).toBeLessThanOrEqual(MAX_GIF_PIXELS)
  })
})

describe('frameCount', () => {
  it('is the length times the rate, and the end itself is not a frame', () => {
    expect(frameCount(10, 30)).toBe(300)
    expect(frameCount(2.5, 24)).toBe(60)
    expect(frameCount(0.01, 30)).toBe(1)
  })
})

describe('gifDelays', () => {
  const total = (frames: number, fps: number) => gifDelays(frames, fps).reduce((a, b) => a + b, 0)

  it('uses the exact delay when it is a whole number of hundredths', () => {
    expect(gifDelays(3, 25)).toEqual([4, 4, 4])
    expect(gifDelays(2, 10)).toEqual([10, 10])
  })

  it('spreads the remainder so the clip is as long as the timeline, instead of drifting', () => {
    expect(gifDelays(6, 15)).toEqual([7, 6, 7, 7, 6, 7])
    expect(total(150, 15)).toBe(1000) // 10 s
    expect(total(300, 30)).toBe(1000)
    expect(total(120, 12)).toBe(1000)
  })

  it('never goes below two hundredths, which browsers would stretch', () => {
    expect(Math.min(...gifDelays(50, 60))).toBeGreaterThanOrEqual(2)
  })
})

describe('bitrateFor', () => {
  it('follows size and frame rate, and quality moves it from lean to generous', () => {
    expect(bitrateFor(1000, 1000, 30, 0.1)).toBe(1_500_000)
    expect(bitrateFor(1000, 1000, 30, 1)).toBe(9_000_000)
    expect(Math.abs(bitrateFor(2000, 1000, 30, 0.5) - 2 * bitrateFor(1000, 1000, 30, 0.5))).toBeLessThanOrEqual(1)
    expect(Math.abs(bitrateFor(1000, 1000, 60, 0.5) - 2 * bitrateFor(1000, 1000, 30, 0.5))).toBeLessThanOrEqual(1)
    expect(bitrateFor(1000, 1000, 30, 0.8)).toBeGreaterThan(bitrateFor(1000, 1000, 30, 0.4))
  })

  it('clamps a quality outside the slider', () => {
    expect(bitrateFor(100, 100, 30, 5)).toBe(bitrateFor(100, 100, 30, 1))
    expect(bitrateFor(100, 100, 30, -1)).toBe(bitrateFor(100, 100, 30, 0.1))
  })
})

describe('planMotion', () => {
  const animated = (): Settings => {
    const s = createDefaultSettings()
    s.timeline = createTimeline({ duration: 4, fps: 24, tracks: [{ id: 't', target: { owner: 'layer', id: 'blue', field: 'x' }, keys: [{ t: 0, value: 0.1, ease: 'linear' }] }] })
    return s
  }
  const prefs = (over: Partial<MotionPrefs>): MotionPrefs => ({ ...DEFAULT_MOTION, ...over })

  it('plans a video at the timeline frame rate and the document size', () => {
    expect(planMotion(animated(), prefs({ format: 'mp4' }))).toMatchObject({ format: 'mp4', width: 1600, height: 1000, fps: 24, frames: 96, seconds: 4, problem: null, limited: false })
  })

  it('plans a GIF at its own frame rate and smaller size', () => {
    expect(planMotion(animated(), prefs({ format: 'gif', gifFps: 20, gifScale: 0.25 }))).toMatchObject({ format: 'gif', width: 400, height: 250, fps: 20, frames: 80, problem: null })
  })

  it('cannot export when nothing is animated, and says what to do', () => {
    expect(planMotion(createDefaultSettings(), prefs({ format: 'webm' })).problem).toMatch(/clock/i)
  })

  it('refuses a GIF with too many frames, but not a video with as many', () => {
    const s = animated()
    s.timeline.duration = 120
    expect(planMotion(s, prefs({ format: 'gif', gifFps: 30 })).frames).toBeGreaterThan(MAX_GIF_FRAMES)
    expect(planMotion(s, prefs({ format: 'gif', gifFps: 30 })).problem).toMatch(/frames/)
    expect(planMotion(s, prefs({ format: 'mp4' })).problem).toBeNull()
  })
})

describe('flattenAlpha', () => {
  it('puts transparent and half-transparent pixels on the background colour and leaves opaque ones alone', () => {
    const px = new Uint8ClampedArray([10, 20, 30, 255, 200, 100, 0, 0, 255, 255, 255, 128])
    flattenAlpha(px, '#000000')
    expect([...px.subarray(0, 4)]).toEqual([10, 20, 30, 255])
    expect([...px.subarray(4, 8)]).toEqual([0, 0, 0, 255])
    expect(px[8]).toBeGreaterThan(120)
    expect(px[8]).toBeLessThan(135)
    expect(px[11]).toBe(255)
  })

  it('uses the colour it is given', () => {
    const px = new Uint8ClampedArray([1, 2, 3, 0])
    flattenAlpha(px, '#ff8000')
    expect([...px]).toEqual([255, 128, 0, 255])
  })
})
