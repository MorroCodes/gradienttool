import type { WebGPURenderer } from 'three/webgpu'
import type { Settings } from '@/state/types'
import type { RenderedImage } from './encode'
import { FrameRenderer } from './frames'

/** Renders the document, as it looks at `time` seconds, at an arbitrary size on a throwaway engine and reads the pixels back. */
export async function renderPixels(renderer: WebGPURenderer, settings: Settings, width: number, height: number, time = 0): Promise<RenderedImage> {
  const frames = new FrameRenderer(renderer, settings, width, height)
  try {
    return { width, height, data: await frames.frame(time) }
  } finally {
    frames.dispose()
  }
}
