import { encodeAvif, type AvifJob } from './avif'

export type AvifReply = { ok: true; bytes: Uint8Array } | { ok: false; error: string }

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<AvifJob>) => void) | null
  postMessage: (message: AvifReply, transfer?: Transferable[]) => void
}

scope.onmessage = async (e) => {
  try {
    const bytes = await encodeAvif(e.data)
    scope.postMessage({ ok: true, bytes }, [bytes.buffer])
  } catch (err) {
    scope.postMessage({ ok: false, error: err instanceof Error ? err.message : String(err) })
  }
}
