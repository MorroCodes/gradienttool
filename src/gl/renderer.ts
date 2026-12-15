import type { WebGPURenderer } from 'three/webgpu'

let current: WebGPURenderer | null = null
const waiters: Array<(r: WebGPURenderer) => void> = []

export const registerRenderer = (r: WebGPURenderer | null) => {
  current = r
  if (r) while (waiters.length) waiters.shift()!(r)
}

export const getRenderer = () => current

export const whenRenderer = (): Promise<WebGPURenderer> => (current ? Promise.resolve(current) : new Promise((res) => waiters.push(res)))

interface BackendLimits {
  isWebGPUBackend?: boolean
  device?: { limits: { maxTextureDimension2D: number } }
  gl?: WebGL2RenderingContext
}

export const isWebGPUBackend = (renderer: WebGPURenderer): boolean => !!(renderer as unknown as { backend: BackendLimits }).backend.isWebGPUBackend

/** Largest texture side the active backend supports. */
export function getMaxTextureSize(renderer: WebGPURenderer): number {
  const backend = (renderer as unknown as { backend: BackendLimits }).backend
  if (backend.isWebGPUBackend && backend.device) return backend.device.limits.maxTextureDimension2D
  if (backend.gl) return backend.gl.getParameter(backend.gl.MAX_TEXTURE_SIZE) as number
  return 4096
}
