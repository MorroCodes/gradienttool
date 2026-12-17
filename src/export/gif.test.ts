import { describe, expect, it } from 'vitest'
import { BAYER_8, buildPalette, GifBuilder, mapToPalette } from './gif'

/** Reads just enough of a GIF to check what was written: size, loop, and each frame's delay and palette. */
function readGif(bytes: Uint8Array) {
  const text = (from: number, n: number) => String.fromCharCode(...bytes.subarray(from, from + n))
  const u16 = (at: number) => bytes[at] | (bytes[at + 1] << 8)
  const out = { header: text(0, 6), width: u16(6), height: u16(8), loop: null as number | null, frames: [] as { delay: number; localColors: number; width: number; height: number }[], ended: false }
  let p = 13
  if (bytes[10] & 0x80) p += 3 * (1 << ((bytes[10] & 7) + 1))
  let delay = 0
  const skipSubBlocks = () => {
    while (bytes[p] !== 0) p += bytes[p] + 1
    p++
  }
  while (p < bytes.length) {
    const b = bytes[p++]
    if (b === 0x3b) {
      out.ended = true
      break
    }
    if (b === 0x21) {
      const label = bytes[p++]
      if (label === 0xf9) delay = u16(p + 2)
      if (label === 0xff && text(p + 1, 11) === 'NETSCAPE2.0') out.loop = u16(p + 14)
      skipSubBlocks()
    } else if (b === 0x2c) {
      const flags = bytes[p + 8]
      const local = flags & 0x80 ? 1 << ((flags & 7) + 1) : 0
      out.frames.push({ delay, localColors: local, width: u16(p + 4), height: u16(p + 6) })
      p += 9
      if (local) p += 3 * local
      p++ // LZW minimum code size
      skipSubBlocks()
    } else throw new Error(`unexpected block 0x${b.toString(16)} at ${p - 1}`)
  }
  return out
}

/** A smooth diagonal ramp, the kind of thing that bands on a small palette. */
function ramp(width: number, height: number, from: [number, number, number], to: [number, number, number]) {
  const px = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const k = (x + y) / (width + height - 2)
      const o = (y * width + x) * 4
      for (let c = 0; c < 3; c++) px[o + c] = from[c] + (to[c] - from[c]) * k
      px[o + 3] = 255
    }
  }
  return px
}

describe('the Bayer matrix', () => {
  it('uses every level from 0 to 63 exactly once, so dithering has no bias', () => {
    expect([...BAYER_8].sort((a, b) => a - b)).toEqual(Array.from({ length: 64 }, (_, i) => i))
  })
})

describe('buildPalette', () => {
  it('makes at most 256 colours, and finds the few colours of a flat image', () => {
    const flat = new Uint8ClampedArray(40 * 30 * 4)
    for (let i = 0; i < flat.length; i += 4) flat.set([200, 40, 10, 255], i)
    const palette = buildPalette(flat, 40, 30)
    expect(palette.length).toBeLessThanOrEqual(256)
    expect(palette.some((c) => Math.abs(c[0] - 200) < 9 && Math.abs(c[1] - 40) < 9 && Math.abs(c[2] - 10) < 9)).toBe(true)
    expect(buildPalette(ramp(64, 64, [0, 0, 0], [255, 255, 255]), 64, 64).length).toBeLessThanOrEqual(256)
  })

  it('samples a large frame across all its columns, not just one (a stride equal to the width would pick a single column)', () => {
    // Left half red, right half blue. A single-column sample would miss one of them.
    const w = 600
    const h = 400
    const px = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(x < w / 2 ? [255, 0, 0, 255] : [0, 0, 255, 255], (y * w + x) * 4)
    const palette = buildPalette(px, w, h)
    expect(palette.some((c) => c[0] > 200 && c[2] < 60)).toBe(true)
    expect(palette.some((c) => c[2] > 200 && c[0] < 60)).toBe(true)
  })
})

describe('mapToPalette', () => {
  const palette = [
    [0, 0, 0],
    [255, 0, 0],
    [0, 255, 0],
    [0, 0, 255],
  ]

  it('maps each colour to its nearest palette entry', () => {
    const px = new Uint8ClampedArray([250, 8, 4, 255, 3, 240, 12, 255, 10, 5, 250, 255, 4, 3, 2, 255])
    expect([...mapToPalette(px, 4, 1, palette, false)]).toEqual([1, 2, 3, 0])
  })

  it('leaves flat areas of a palette colour alone even with dithering on', () => {
    const px = new Uint8ClampedArray(16 * 16 * 4)
    for (let i = 0; i < px.length; i += 4) px.set([255, 0, 0, 255], i)
    expect(new Set(mapToPalette(px, 16, 16, palette, true))).toEqual(new Set([1]))
  })

  it('turns a value between two palette colours into a fixed pattern of both, in the right proportion', () => {
    const two = [
      [0, 0, 0],
      [100, 100, 100],
    ]
    const px = new Uint8ClampedArray(64 * 64 * 4)
    for (let i = 0; i < px.length; i += 4) px.set([30, 30, 30, 255], i) // 30% of the way
    const plain = mapToPalette(px, 64, 64, two, false)
    expect(new Set(plain)).toEqual(new Set([0])) // without dithering the whole area is black
    const dithered = mapToPalette(px, 64, 64, two, true, 100)
    const share = dithered.reduce((n, v) => n + v, 0) / dithered.length
    expect(share).toBeGreaterThan(0.2)
    expect(share).toBeLessThan(0.4)
    // The pattern repeats every 8 pixels, so it doesn't change from frame to frame.
    expect([...dithered.subarray(0, 8)]).toEqual([...dithered.subarray(8, 16)])
  })

  it('is deterministic and only produces valid indices', () => {
    const px = ramp(50, 40, [10, 20, 30], [200, 220, 240])
    const pal = buildPalette(px, 50, 40)
    const a = mapToPalette(px, 50, 40, pal, true)
    const b = mapToPalette(px, 50, 40, pal, true)
    expect([...a]).toEqual([...b])
    expect(Math.max(...a)).toBeLessThan(pal.length)
  })

  it('reproduces a smooth ramp more faithfully with dithering than a coarse palette alone does', () => {
    // 8 grey levels cannot show a 256-step ramp; dithering mixes neighbours to get the in-between values back.
    const grey = Array.from({ length: 8 }, (_, i) => [i * 36, i * 36, i * 36])
    const w = 128
    const h = 16
    const px = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set([x * 2, x * 2, x * 2, 255], (y * w + x) * 4)
    const error = (indices: Uint8Array) => {
      // Compare each 8-pixel-wide column band's mean against the truth: dithering should get the average right.
      let e = 0
      for (let x0 = 0; x0 < w; x0 += 8) {
        let mean = 0
        for (let y = 0; y < h; y++) for (let x = x0; x < x0 + 8; x++) mean += grey[indices[y * w + x]][0]
        e += Math.abs(mean / (h * 8) - (x0 * 2 + 7))
      }
      return e / (w / 8)
    }
    expect(error(mapToPalette(px, w, h, grey, true, 36))).toBeLessThan(error(mapToPalette(px, w, h, grey, false)) / 2)
  })
})

describe('GifBuilder', () => {
  it('writes a GIF that loops forever, with a frame per call, the sizes and the delays asked for', () => {
    const w = 24
    const h = 16
    const gif = new GifBuilder(w, h, true)
    const delays = [7, 7, 6, 2]
    delays.forEach((d, i) => gif.addFrame(ramp(w, h, [i * 20, 0, 0], [255, 100 + i * 30, 50]), d))
    const info = readGif(gif.finish())
    expect(info.header).toBe('GIF89a')
    expect([info.width, info.height]).toEqual([w, h])
    expect(info.loop).toBe(0)
    expect(info.ended).toBe(true)
    expect(info.frames).toHaveLength(4)
    expect(info.frames.map((f) => f.delay)).toEqual(delays)
    expect(info.frames.every((f) => f.width === w && f.height === h)).toBe(true)
  })

  it('gives later frames a palette of their own, so a change of colours in the animation is not lost', () => {
    const gif = new GifBuilder(16, 16, false)
    gif.addFrame(ramp(16, 16, [255, 0, 0], [255, 60, 0]), 5)
    gif.addFrame(ramp(16, 16, [0, 0, 255], [0, 60, 255]), 5)
    const info = readGif(gif.finish())
    expect(info.frames[0].localColors).toBe(0) // the first uses the global palette
    expect(info.frames[1].localColors).toBeGreaterThan(0)
  })
})
