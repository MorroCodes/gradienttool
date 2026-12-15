import type { RasterFormat } from '@/state/types'
import { encodeAvifInWorker } from './avifClient'

export interface RenderedImage {
  width: number
  height: number
  /** Straight (non-premultiplied) RGBA, top row first. */
  data: Uint8ClampedArray
}

/** Formats the browser can encode from a canvas. AVIF is not one of them (see avif.ts). */
const CANVAS_MIME = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
} as const

export const extensionFor = (format: RasterFormat) => (format === 'jpeg' ? 'jpg' : format)

/** Formats that can't hold transparency; it is flattened onto the background colour. */
export const FLATTENS_ALPHA: readonly RasterFormat[] = ['jpeg']

const canvasToBlob = (canvas: HTMLCanvasElement, mime: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Encoding failed'))), mime, quality))

const hexToBytes = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Encodes pixels as PNG/JPEG/WebP (canvas) or AVIF (WASM worker). JPEG has no alpha, so transparent areas are flattened onto the background colour. */
export async function encodeImage(image: RenderedImage, format: RasterFormat, quality: number, flattenHex: string): Promise<Blob> {
  if (format === 'avif') {
    // The worker takes ownership of the buffer, so give it a copy; callers may still use `image`.
    return encodeAvifInWorker({ data: image.data.slice(), width: image.width, height: image.height, quality })
  }

  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')

  const pixels = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)
  if (FLATTENS_ALPHA.includes(format)) {
    const [r, g, b] = hexToBytes(flattenHex)
    const d = pixels.data
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3] / 255
      d[i] = d[i] * a + r * (1 - a)
      d[i + 1] = d[i + 1] * a + g * (1 - a)
      d[i + 2] = d[i + 2] * a + b * (1 - a)
      d[i + 3] = 255
    }
  }
  ctx.putImageData(pixels, 0, 0)

  const mime = CANVAS_MIME[format]
  const blob = await canvasToBlob(canvas, mime, format === 'png' ? undefined : quality)
  canvas.width = canvas.height = 0
  // Browsers silently fall back to PNG for formats they can't encode.
  if (blob.type !== mime) throw new Error(`This browser can't encode ${format.toUpperCase()}`)
  return blob
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
