import { GIFEncoder, quantize } from 'gifenc'

/**
 * GIF frames: a palette per frame (gifenc's PNN quantizer) and an ordered-dither mapping of the
 * pixels onto it. gifenc has no dithering, and a smooth gradient on 256 colours bands badly
 * without it; ordered dithering (rather than error diffusion) keeps the pattern fixed from frame to
 * frame, so it doesn't shimmer as the picture moves, and it compresses better.
 *
 * Kept free of imports from the app so it runs unchanged in node, in the tests and in the worker.
 */

type Rgba = Uint8ClampedArray | Uint8Array

/** The classic 8x8 Bayer matrix, 0..63. */
export const BAYER_8 = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63,
  31, 55, 23, 61, 29, 53, 21,
]
/** Thresholds centred on 0, in (-0.5, 0.5). */
const THRESHOLD = Float32Array.from(BAYER_8, (v) => (v + 0.5) / 64 - 0.5)

/**
 * How far, in 0-255 levels, ordered dithering pushes a channel (peak to peak). Chosen by eye on real frames at 800x500: 6 still
 * shows contour bands in a smooth gradient and 14 turns into a uniform texture; 10 reads as a smooth gradient.
 */
export const DITHER_AMPLITUDE = 10

/** Pixels the palette is computed from; more is slower and no better on smooth content. */
const PALETTE_SAMPLE = 120_000

export type Palette = number[][]

/** A 256-colour palette for the frame, computed from an even sample of its pixels. */
export function buildPalette(rgba: Rgba, width: number, height: number): Palette {
  const pixels = width * height
  let stride = Math.max(1, Math.floor(pixels / PALETTE_SAMPLE))
  // A stride that divides the width would sample a single column.
  if (stride > 1) while (width % stride === 0) stride++
  if (stride === 1) return quantize(rgba, 256, { format: 'rgb565' })
  const sample = new Uint8Array(Math.ceil(pixels / stride) * 4)
  for (let i = 0, j = 0; i < pixels; i += stride, j += 4) {
    sample[j] = rgba[i * 4]
    sample[j + 1] = rgba[i * 4 + 1]
    sample[j + 2] = rgba[i * 4 + 2]
    sample[j + 3] = 255
  }
  return quantize(sample, 256, { format: 'rgb565' })
}

/**
 * Maps every pixel to the index of its nearest palette colour. With `dither`, each pixel is first
 * nudged by the Bayer threshold at its position, so values between two palette colours come out as a
 * fixed pattern of both.
 */
export function mapToPalette(rgba: Rgba, width: number, height: number, palette: Palette, dither: boolean, amplitude = DITHER_AMPLITUDE): Uint8Array {
  const out = new Uint8Array(width * height)
  const n = palette.length
  const pr = new Int32Array(n)
  const pg = new Int32Array(n)
  const pb = new Int32Array(n)
  palette.forEach((c, i) => {
    pr[i] = c[0]
    pg[i] = c[1]
    pb[i] = c[2]
  })

  // Colours are first reduced to 5-6-5 bits, so there are only 65536 distinct nearest-colour searches to do.
  const lut = new Int16Array(65536).fill(-1)
  const nearest = (key: number): number => {
    const r = ((key >> 11) << 3) | 4
    const g = (((key >> 5) & 63) << 2) | 2
    const b = ((key & 31) << 3) | 4
    let best = 0
    let bestD = Infinity
    for (let i = 0; i < n; i++) {
      const dr = pr[i] - r
      const dg = pg[i] - g
      const db = pb[i] - b
      const d = dr * dr + dg * dg + db * db
      if (d < bestD) {
        bestD = d
        best = i
      }
    }
    return best
  }

  let p = 0
  for (let y = 0; y < height; y++) {
    const row = (y & 7) * 8
    for (let x = 0; x < width; x++, p++) {
      const o = p * 4
      let r = rgba[o]
      let g = rgba[o + 1]
      let b = rgba[o + 2]
      if (dither) {
        const t = THRESHOLD[row + (x & 7)] * amplitude
        r += t
        g += t
        b += t
        r = r < 0 ? 0 : r > 255 ? 255 : r
        g = g < 0 ? 0 : g > 255 ? 255 : g
        b = b < 0 ? 0 : b > 255 ? 255 : b
      }
      const key = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)
      let idx = lut[key]
      if (idx < 0) idx = lut[key] = nearest(key)
      out[p] = idx
    }
  }
  return out
}

/** Writes frames one at a time and returns the finished file. */
export class GifBuilder {
  private readonly gif = GIFEncoder()
  private readonly width: number
  private readonly height: number
  private readonly dither: boolean
  frames = 0

  constructor(width: number, height: number, dither: boolean) {
    this.width = width
    this.height = height
    this.dither = dither
  }

  /** `rgba` is opaque straight RGBA, `width * height` pixels. `delayCs` is the frame's length in hundredths of a second. */
  addFrame(rgba: Rgba, delayCs: number) {
    const palette = buildPalette(rgba, this.width, this.height)
    const index = mapToPalette(rgba, this.width, this.height, palette, this.dither)
    // gifenc takes milliseconds and stores hundredths of a second.
    this.gif.writeFrame(index, this.width, this.height, { palette, delay: delayCs * 10, repeat: 0 })
    this.frames++
  }

  finish(): Uint8Array {
    this.gif.finish()
    return this.gif.bytes()
  }
}
