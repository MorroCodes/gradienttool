import { RenderTarget, UnsignedByteType, type WebGPURenderer } from 'three/webgpu'
import { resolveSettings } from '@/state/animation'
import type { Settings } from '@/state/types'
import { GradientEngine } from '@/gl/engine'
import { isWebGPUBackend } from '@/gl/renderer'
import type { RenderedImage } from './encode'

/** Renders the document, as it looks at `time` seconds, at an arbitrary size on a throwaway engine and reads the pixels back. */
export async function renderPixels(renderer: WebGPURenderer, settings: Settings, width: number, height: number, time = 0): Promise<RenderedImage> {
  const engine = new GradientEngine(renderer)
  const target = new RenderTarget(width, height, { depthBuffer: false, type: UnsignedByteType })
  try {
    engine.setSettings(resolveSettings(settings, time))
    engine.render({ target, width, height, premultiplied: false })
    const raw = (await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height)) as Uint8Array | Uint8ClampedArray
    const data = new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength)
    // WebGL reads rows bottom-up; WebGPU reads them top-down.
    return { width, height, data: isWebGPUBackend(renderer) ? data : flipRows(data, width, height) }
  } finally {
    target.dispose()
    engine.dispose()
  }
}

function flipRows(data: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const stride = width * 4
  const out = new Uint8ClampedArray(data.length)
  for (let y = 0; y < height; y++) out.set(data.subarray(y * stride, (y + 1) * stride), (height - 1 - y) * stride)
  return out
}
