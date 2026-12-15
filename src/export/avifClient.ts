import type { AvifJob } from './avif'
import type { AvifReply } from './avif.worker'

/** Encodes on a throwaway worker, so the page stays responsive and the WASM memory is freed afterwards. */
export function encodeAvifInWorker(job: AvifJob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./avif.worker.ts', import.meta.url), { type: 'module' })
    const finish = () => worker.terminate()
    worker.onmessage = (e: MessageEvent<AvifReply>) => {
      finish()
      if (e.data.ok) resolve(new Blob([e.data.bytes as BlobPart], { type: 'image/avif' }))
      else reject(new Error(`AVIF encoding failed: ${e.data.error}`))
    }
    worker.onerror = () => {
      finish()
      reject(new Error('The AVIF encoder could not be loaded'))
    }
    // Hand the pixels over instead of copying them (they can be hundreds of MB).
    worker.postMessage(job, [job.data.buffer])
  })
}
