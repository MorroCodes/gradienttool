import { RenderTarget, UnsignedByteType, type WebGPURenderer } from 'three/webgpu'
import { ensureFonts, fontsUsed } from '@/fonts/registry'
import { resolveSettings } from '@/state/animation'
import type { Settings } from '@/state/types'
import { GradientEngine } from '@/gl/engine'
import { isWebGPUBackend } from '@/gl/renderer'

/**
 * Renders one document, at one size, at any number of times: the engine and the target are built
 * once, then each `frame(t)` resolves the animation at `t`, renders and reads the pixels back.
 * It is the single path for every picture that leaves the app (a still is one frame), so a frame of
 * a video is exactly what the same still would have been.
 *
 * The animation never changes the shader graph (invariant 16), so `setSettings` per frame only
 * updates uniforms.
 */
export class FrameRenderer {
  private readonly renderer: WebGPURenderer
  private readonly settings: Settings
  private readonly engine: GradientEngine
  private readonly target: RenderTarget
  readonly width: number
  readonly height: number

  constructor(renderer: WebGPURenderer, settings: Settings, width: number, height: number) {
    this.renderer = renderer
    this.settings = settings
    this.width = width
    this.height = height
    this.engine = new GradientEngine(renderer)
    this.target = new RenderTarget(width, height, { depthBuffer: false, type: UnsignedByteType })
  }

  /** Straight (non-premultiplied) RGBA, top row first. A fresh array each time, so it stays valid after later frames. */
  async frame(time = 0): Promise<Uint8ClampedArray> {
    const { engine, target, width, height } = this
    // Text is drawn with whatever face is ready, so wait for the ones this document uses.
    await ensureFonts(fontsUsed(this.settings))
    engine.setSettings(resolveSettings(this.settings, time))
    engine.render({ target, width, height, premultiplied: false })
    const raw = (await this.renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height)) as Uint8Array | Uint8ClampedArray
    const data = new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength)
    // WebGL reads rows bottom-up; WebGPU reads them top-down.
    return isWebGPUBackend(this.renderer) ? data : flipRows(data, width, height)
  }

  dispose() {
    this.target.dispose()
    this.engine.dispose()
  }
}

function flipRows(data: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const stride = width * 4
  const out = new Uint8ClampedArray(data.length)
  for (let y = 0; y < height; y++) out.set(data.subarray(y * stride, (y + 1) * stride), (height - 1 - y) * stride)
  return out
}
