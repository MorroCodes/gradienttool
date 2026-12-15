import { RenderTarget, UnsignedByteType, type WebGPURenderer } from 'three/webgpu'
import { createDefaultSettings, makeLayer } from '@/state/defaults'
import { PREVIEW_QUALITIES, type PreviewQuality, type Settings } from '@/state/types'
import { GradientEngine } from './engine'
import { TIERS, previewPixelRatio } from './quality'

/** On-screen artboard size the benchmark assumes (CSS pixels). */
const REFERENCE_CSS = { width: 1100, height: 700 }
const WARMUP_FRAMES = 2
const MEASURED_FRAMES = 6

/** A demanding but realistic stack: more layers and most effects on. */
export function benchmarkSettings(): Settings {
  const s = createDefaultSettings()
  return {
    ...s,
    width: REFERENCE_CSS.width,
    height: REFERENCE_CSS.height,
    layers: [
      ...s.layers,
      makeLayer({ hex: '#ff5ad1', x: 0.6, y: 0.4, size: 0.4, shape: 'conic', blend: 'overlay', opacity: 0.6 }),
      makeLayer({ hex: '#3affc8', x: 0.3, y: 0.2, size: 0.5, shape: 'diamond', blend: 'screen', opacity: 0.5 }),
    ],
    warp3d: { ...s.warp3d, enabled: true },
    fluted: { ...s.fluted, enabled: true },
    chromatic: { ...s.chromatic, enabled: true },
    vignette: { ...s.vignette, enabled: true },
  }
}

export interface DeviceHints {
  backend: 'webgpu' | 'webgl'
  software: boolean
  dpr: number
  cores: number
  memoryGb: number | null
}

interface BackendLike {
  isWebGPUBackend?: boolean
  device?: { adapterInfo?: { isFallbackAdapter?: boolean; vendor?: string; architecture?: string; description?: string } }
  gl?: WebGLRenderingContext | WebGL2RenderingContext
}

const SOFTWARE = /swiftshader|llvmpipe|software|softpipe|basic render/i

export function readDeviceHints(renderer: WebGPURenderer): DeviceHints {
  const backend = (renderer as unknown as { backend: BackendLike }).backend
  const isGpu = !!backend.isWebGPUBackend
  let software = false
  if (isGpu) {
    const info = backend.device?.adapterInfo
    software = !!info?.isFallbackAdapter || SOFTWARE.test(`${info?.vendor} ${info?.architecture} ${info?.description}`)
  } else if (backend.gl) {
    const ext = backend.gl.getExtension('WEBGL_debug_renderer_info')
    const name = ext ? String(backend.gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''
    software = SOFTWARE.test(name)
  }
  const nav = navigator as Navigator & { deviceMemory?: number }
  return {
    backend: isGpu ? 'webgpu' : 'webgl',
    software,
    dpr: window.devicePixelRatio || 1,
    cores: navigator.hardwareConcurrency || 4,
    memoryGb: nav.deviceMemory ?? null,
  }
}

/** Tiers the cheap hints rule out before spending any time measuring. */
export function startingCeiling(h: DeviceHints): PreviewQuality {
  if (h.software) return 'low'
  if (h.backend === 'webgl' && h.cores <= 4) return 'high'
  if (h.memoryGb !== null && h.memoryGb <= 2) return 'medium'
  return 'extreme'
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]

async function measureTier(renderer: WebGPURenderer, engine: GradientEngine, tier: PreviewQuality, dpr: number): Promise<number> {
  const ratio = previewPixelRatio(tier, REFERENCE_CSS.width, REFERENCE_CSS.height, dpr)
  const w = Math.round(REFERENCE_CSS.width * ratio)
  const h = Math.round(REFERENCE_CSS.height * ratio)
  const target = new RenderTarget(w, h, { depthBuffer: false, type: UnsignedByteType })
  const times: number[] = []
  try {
    for (let i = 0; i < WARMUP_FRAMES + MEASURED_FRAMES; i++) {
      const t0 = performance.now()
      engine.render({ target, width: w, height: h })
      // Reading a pixel back forces the GPU to finish, so the elapsed time is the real frame cost.
      await renderer.readRenderTargetPixelsAsync(target, 0, 0, 1, 1)
      if (i >= WARMUP_FRAMES) times.push(performance.now() - t0)
    }
  } finally {
    target.dispose()
  }
  return median(times)
}

export interface BenchmarkResult {
  tier: PreviewQuality
  hints: DeviceHints
  /** Median frame time in ms per tier that was actually measured. */
  timings: Partial<Record<PreviewQuality, number>>
}

/**
 * Walks the tiers from cheapest to most expensive and keeps the highest one whose measured
 * frame time fits its budget. Stops at the first tier that doesn't fit or the hint-based ceiling.
 */
export async function pickTier(
  ceiling: PreviewQuality,
  measure: (tier: PreviewQuality) => Promise<number>,
): Promise<{ tier: PreviewQuality; timings: BenchmarkResult['timings'] }> {
  const timings: BenchmarkResult['timings'] = {}
  let chosen: PreviewQuality = 'low'
  for (let i = 0; i <= PREVIEW_QUALITIES.indexOf(ceiling); i++) {
    const tier = PREVIEW_QUALITIES[i]
    const ms = await measure(tier)
    timings[tier] = ms
    if (ms > TIERS[tier].frameBudgetMs) break
    chosen = tier
  }
  return { tier: chosen, timings }
}

export async function runBenchmark(renderer: WebGPURenderer): Promise<BenchmarkResult> {
  const hints = readDeviceHints(renderer)
  // Software rasterisers can't hit any budget, so skip measuring and stay on the cheapest tier.
  if (hints.software) return { tier: 'low', hints, timings: {} }

  const engine = new GradientEngine(renderer)
  engine.setSettings(benchmarkSettings())
  try {
    const { tier, timings } = await pickTier(startingCeiling(hints), (t) => measureTier(renderer, engine, t, hints.dpr))
    return { tier, hints, timings }
  } finally {
    engine.dispose()
  }
}
