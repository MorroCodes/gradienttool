/// <reference types="node" />
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { AVIF_SPEED, avifQuality, encodeAvif, isAvif } from './avif'

// Browsers load the .wasm with fetch; Node can't fetch a file:// URL, so hand the encoder a compiled module.
beforeAll(async () => {
  const { init } = await import('@jsquash/avif/encode.js')
  const file = fileURLToPath(new URL('../../node_modules/@jsquash/avif/codec/enc/avif_enc.wasm', import.meta.url))
  await init(await WebAssembly.compile(await readFile(file)))
}, 30_000)

const gradient = (w: number, h: number): Uint8ClampedArray => {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) data.set([(x / w) * 255, (y / h) * 255, 128, 255], (y * w + x) * 4)
  }
  return data
}

describe('AVIF encoding', () => {
  it('produces a real AVIF file, smaller than the raw pixels', async () => {
    const w = 96
    const h = 64
    const bytes = await encodeAvif({ data: gradient(w, h), width: w, height: h, quality: 0.8 })
    expect(isAvif(bytes)).toBe(true)
    expect(bytes.length).toBeLessThan(w * h * 4)
  }, 30_000)

  it('keeps an alpha channel', async () => {
    const w = 32
    const h = 32
    const data = gradient(w, h)
    for (let i = 3; i < data.length; i += 4) data[i] = 100
    const bytes = await encodeAvif({ data, width: w, height: h, quality: 0.9 })
    expect(isAvif(bytes)).toBe(true)
    // An alpha plane is stored as a separate auxiliary image, flagged in the file by its URN.
    expect(new TextDecoder('latin1').decode(bytes)).toContain('urn:mpeg:mpegB:cicp:systems:auxiliary:alpha')
  }, 30_000)

  it('encodes pixels given as a view into a larger buffer (the library ignores byteOffset)', async () => {
    const w = 32
    const h = 32
    const pixels = gradient(w, h)
    const padded = new Uint8ClampedArray(pixels.length + 64)
    padded.set(pixels, 64)
    const view = padded.subarray(64)
    expect(view.byteOffset).toBe(64)
    const fromView = await encodeAvif({ data: view, width: w, height: h, quality: 0.7 })
    const fromCopy = await encodeAvif({ data: pixels.slice(), width: w, height: h, quality: 0.7 })
    expect(Array.from(fromView)).toEqual(Array.from(fromCopy))
  }, 30_000)

  it('recognises non-AVIF data', () => {
    expect(isAvif(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]))).toBe(false)
    expect(isAvif(new Uint8Array())).toBe(false)
  })
})

describe('AVIF settings', () => {
  it('maps the 0..1 quality slider to the encoder scale and clamps it', () => {
    expect(avifQuality(0.92)).toBe(92)
    expect(avifQuality(-1)).toBe(0)
    expect(avifQuality(5)).toBe(100)
  })

  it('stays out of the very slow effort levels (5 and below take minutes on large images)', () => {
    expect(AVIF_SPEED).toBeGreaterThanOrEqual(7)
    expect(AVIF_SPEED).toBeLessThanOrEqual(10)
  })
})
