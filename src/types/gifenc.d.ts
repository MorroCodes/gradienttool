/** gifenc ships no types; this is the part of its API the app uses. */
declare module 'gifenc' {
  export interface WriteFrameOptions {
    palette?: number[][]
    /** Milliseconds; stored in hundredths of a second. */
    delay?: number
    /** -1 once, 0 forever, n times. Only read on the first frame. */
    repeat?: number
    transparent?: boolean
    transparentIndex?: number
    dispose?: number
  }

  export interface GifEncoder {
    writeFrame(index: Uint8Array, width: number, height: number, options?: WriteFrameOptions): void
    finish(): void
    /** A copy of the bytes written so far. */
    bytes(): Uint8Array
  }

  export function GIFEncoder(options?: { auto?: boolean; initialCapacity?: number }): GifEncoder
  export function quantize(rgba: Uint8Array | Uint8ClampedArray, maxColors: number, options?: { format?: 'rgb565' | 'rgb444' | 'rgba4444' }): number[][]
}
