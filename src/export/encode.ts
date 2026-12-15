import type { ExportFormat } from '@/state/types'

export interface RenderedImage {
  width: number
  height: number
  /** Straight (non-premultiplied) RGBA, top row first. */
  data: Uint8ClampedArray
}

const MIME: Record<Exclude<ExportFormat, 'svg'>, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
}

export const extensionFor = (format: ExportFormat) => (format === 'jpeg' ? 'jpg' : format)

const canvasToBlob = (canvas: HTMLCanvasElement, mime: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Encoding failed'))), mime, quality))

const hexToBytes = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Encodes pixels as PNG/JPEG/WebP. JPEG has no alpha, so transparent areas are flattened onto the background colour. */
export async function encodeImage(
  image: RenderedImage,
  format: Exclude<ExportFormat, 'svg'>,
  quality: number,
  flattenHex: string,
): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')

  const pixels = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)
  if (format === 'jpeg') {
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

  const blob = await canvasToBlob(canvas, MIME[format], format === 'png' ? undefined : quality)
  canvas.width = canvas.height = 0
  if (blob.type !== MIME[format]) throw new Error(`This browser can't encode ${format.toUpperCase()}`)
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
