import { GifBuilder } from './gif'

export type GifRequest =
  | { type: 'start'; width: number; height: number; dither: boolean; delays: number[] }
  | { type: 'frame'; data: Uint8ClampedArray }
  | { type: 'finish' }

export type GifReply = { type: 'ack' } | { type: 'done'; bytes: Uint8Array } | { type: 'error'; message: string }

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<GifRequest>) => void) | null
  postMessage: (message: GifReply, transfer?: Transferable[]) => void
}

let builder: GifBuilder | null = null
let delays: number[] = []

scope.onmessage = (e) => {
  try {
    const msg = e.data
    if (msg.type === 'start') {
      builder = new GifBuilder(msg.width, msg.height, msg.dither)
      delays = msg.delays
    } else if (msg.type === 'frame') {
      if (!builder) throw new Error('The GIF encoder was not started')
      builder.addFrame(msg.data, delays[builder.frames] ?? 4)
      scope.postMessage({ type: 'ack' })
    } else {
      if (!builder) throw new Error('The GIF encoder was not started')
      const bytes = builder.finish()
      scope.postMessage({ type: 'done', bytes }, [bytes.buffer])
    }
  } catch (err) {
    scope.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) })
  }
}
