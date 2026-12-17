import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Vector2, WebGPURenderer } from 'three/webgpu'
import { resolveSettings } from '@/state/animation'
import { usePlayback } from '@/state/playback'
import { useStore } from '@/state/store'
import { ensureFonts, restoreFonts, useFonts } from '@/fonts/registry'
import { runBenchmark, readDeviceHints } from './benchmark'
import { GradientEngine, configureRenderer } from './engine'
import { registerRenderer } from './renderer'
import { FrameRenderer } from '@/export/frames'
import { renderPixels } from '@/export/raster'
import { PRESETS, createDefaultSettings, makeEffect } from '@/state/defaults'
import { buildSvg } from '@/export/svg'

const forceWebGL = typeof location !== 'undefined' && new URLSearchParams(location.search).get('backend') === 'webgl'

async function createRenderer(props: unknown): Promise<WebGPURenderer> {
  const renderer = new WebGPURenderer({ ...(props as object), antialias: false, alpha: true, forceWebGL })
  await renderer.init()
  configureRenderer(renderer)
  return renderer
}

const deviceKey = (renderer: WebGPURenderer): string => {
  const h = readDeviceHints(renderer)
  return `${h.backend}|${h.software ? 'sw' : 'hw'}|${h.dpr}|${h.cores}|${h.memoryGb ?? '-'}`
}

const size = new Vector2()

function EngineDriver() {
  const gl = useThree((s) => s.gl) as unknown as WebGPURenderer
  const invalidate = useThree((s) => s.invalidate)
  const engine = useRef<GradientEngine | null>(null)
  const firstFrame = useRef(false)
  const quality = useStore((s) => s.prefs.quality)
  const nonce = useStore((s) => s.benchmarkNonce)

  useEffect(() => {
    const e = new GradientEngine(gl)
    engine.current = e
    registerRenderer(gl)
    if (import.meta.env.DEV) {
      ;(window as unknown as { __gt: unknown }).__gt = { gl, engine: e, store: useStore, playback: usePlayback, resolveSettings, renderPixels, FrameRenderer, defaults: createDefaultSettings, buildSvg, makeEffect, presets: PRESETS, fonts: { useFonts, ensureFonts } }
    }
    useStore.getState().setBackend(readDeviceHints(gl).backend)
    invalidate()
    return () => {
      e.dispose()
      engine.current = null
      registerRenderer(null)
    }
  }, [gl, invalidate])

  useEffect(
    () =>
      useStore.subscribe((s, prev) => {
        if (s.settings !== prev.settings || s.benchmark !== prev.benchmark) invalidate()
      }),
    [invalidate],
  )

  // A font that finished loading changes how text is drawn.
  useEffect(() => {
    void restoreFonts()
    return useFonts.subscribe((s, prev) => {
      if (s.version !== prev.version) invalidate()
    })
  }, [invalidate])

  useEffect(
    () =>
      usePlayback.subscribe((s, prev) => {
        if (s.playhead !== prev.playhead) invalidate()
      }),
    [invalidate],
  )

  useEffect(() => {
    if (quality !== 'auto') return
    const store = useStore.getState()
    const key = deviceKey(gl)
    if (store.prefs.benchmarkKey === key && nonce === 0) return
    let cancelled = false
    const start = () => {
      if (cancelled) return
      store.setBenchmark('running')
      runBenchmark(gl)
        .then((res) => {
          if (cancelled) return
          const s = useStore.getState()
          s.setResolvedQuality(res.tier)
          s.setBenchmarkKey(key)
          console.info('[benchmark]', res.tier, res.timings, res.hints)
        })
        .catch((err) => console.warn('[benchmark] failed', err))
        .finally(() => useStore.getState().setBenchmark('done'))
    }
    // Let the first real frame reach the screen before measuring.
    const id = window.setTimeout(start, 400)
    return () => {
      cancelled = true
      window.clearTimeout(id)
      if (useStore.getState().benchmark === 'running') useStore.getState().setBenchmark('idle')
    }
  }, [gl, quality, nonce])

  useFrame(() => {
    const e = engine.current
    if (!e) return
    const state = useStore.getState()
    // Frames would skew the benchmark, so hold the preview still while it runs.
    if (state.benchmark === 'running' && firstFrame.current) return
    e.setSettings(resolveSettings(state.settings, usePlayback.getState().playhead))
    gl.getDrawingBufferSize(size)
    e.render({ target: null, width: size.x, height: size.y, premultiplied: true })
    firstFrame.current = true
  }, 1)

  return null
}

interface Props {
  dpr: number
}

export function GradientCanvas({ dpr }: Props) {
  return (
    <Canvas
      className="block size-full"
      frameloop="demand"
      dpr={dpr}
      flat
      linear
      gl={createRenderer as never}
      resize={{ scroll: false, debounce: 0 }}
      data-testid="gradient-canvas"
    >
      <EngineDriver />
    </Canvas>
  )
}
