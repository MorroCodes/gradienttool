import type { GifReply, GifRequest } from './gif.worker'

/** Frames the main thread may have handed over but the worker has not finished: enough to keep both busy, few enough to bound memory. */
const IN_FLIGHT = 3

export interface GifSession {
  /** Hands a frame over (the array is transferred, not copied) and resolves when the worker is no more than a few frames behind. */
  addFrame(rgba: Uint8ClampedArray): Promise<void>
  finish(): Promise<Blob>
  cancel(): void
}

/**
 * Encodes a GIF on a throwaway worker: the quantizer is plain JavaScript and takes a noticeable
 * time per frame, which would freeze the page if it ran here. `delays` are the frames' lengths in
 * hundredths of a second.
 */
export function startGifSession(options: { width: number; height: number; dither: boolean; delays: number[] }): GifSession {
  const worker = new Worker(new URL('./gif.worker.ts', import.meta.url), { type: 'module' })
  let sent = 0
  let acked = 0
  let failure: Error | null = null
  let waiting: (() => void) | null = null
  let finished: { resolve: (b: Blob) => void; reject: (e: Error) => void } | null = null

  const wake = () => {
    waiting?.()
    waiting = null
  }
  const fail = (error: Error) => {
    failure = error
    finished?.reject(error)
    wake()
  }

  worker.onmessage = (e: MessageEvent<GifReply>) => {
    const msg = e.data
    if (msg.type === 'ack') {
      acked++
      wake()
    } else if (msg.type === 'done') {
      worker.terminate()
      finished?.resolve(new Blob([msg.bytes as BlobPart], { type: 'image/gif' }))
    } else fail(new Error(`GIF encoding failed: ${msg.message}`))
  }
  worker.onerror = () => fail(new Error('The GIF encoder could not be loaded'))

  const post = (message: GifRequest, transfer: Transferable[] = []) => worker.postMessage(message, transfer)
  post({ type: 'start', width: options.width, height: options.height, dither: options.dither, delays: options.delays })

  return {
    async addFrame(rgba) {
      while (!failure && sent - acked >= IN_FLIGHT) await new Promise<void>((resolve) => (waiting = resolve))
      if (failure) throw failure
      sent++
      post({ type: 'frame', data: rgba }, [rgba.buffer])
    },
    finish() {
      return new Promise<Blob>((resolve, reject) => {
        if (failure) return reject(failure)
        finished = { resolve, reject }
        post({ type: 'finish' })
      })
    },
    cancel() {
      worker.terminate()
    },
  }
}
