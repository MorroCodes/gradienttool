/**
 * AVIF encoding. No browser can encode AVIF from a canvas (Chrome silently hands back a PNG), so this
 * uses libavif compiled to WebAssembly (@jsquash/avif). It is loaded only when an AVIF is exported,
 * and runs in a worker (avif.worker.ts) because the encoder is synchronous and slow.
 */

export interface AvifJob {
  /** Straight (non-premultiplied) RGBA. Must own its buffer: only the buffer is read, not the view's offset. */
  data: Uint8ClampedArray
  width: number
  height: number
  /** 0..1 */
  quality: number
}

/**
 * Encoder effort, 0 (slowest) to 10 (fastest). Measured on grainy 1.6-6.4 MP gradients: file size is the
 * same from 6 to 10 (within 2%), but 6 takes ~4x longer than 8 and 5 or lower is dramatically slower
 * (60 s for 6.4 MP). 8 encodes 25 MP in about 6 s.
 */
export const AVIF_SPEED = 8

export const avifQuality = (quality: number): number => Math.round(Math.min(1, Math.max(0, quality)) * 100)

export async function encodeAvif(job: AvifJob): Promise<Uint8Array> {
  const { default: encode } = await import('@jsquash/avif/encode.js')
  let data = job.data
  if (data.byteOffset !== 0 || data.byteLength !== data.buffer.byteLength) data = data.slice()
  const out = await encode({ data, width: job.width, height: job.height } as ImageData, {
    quality: avifQuality(job.quality),
    speed: AVIF_SPEED,
  })
  return new Uint8Array(out)
}

export const isAvif = (bytes: Uint8Array): boolean =>
  bytes.length > 12 && String.fromCharCode(...bytes.subarray(4, 8)) === 'ftyp' && ['avif', 'avis'].includes(String.fromCharCode(...bytes.subarray(8, 12)))
