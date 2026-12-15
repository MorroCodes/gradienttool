import { LinearSRGBColorSpace, NodeMaterial, NoToneMapping, QuadMesh, type RenderTarget, type WebGPURenderer } from 'three/webgpu'
import type { Settings } from '@/state/types'
import { createCtx } from './context'
import { texture } from './tsl'
import { createChromaticPass, createDistortPass } from './nodes/distort'
import { createFinalPass, type FinalModule } from './nodes/final'
import { GlowChain, makeMaterial, makeTarget } from './nodes/glow'
import { createBasePass } from './nodes/gradient'
import type { FrameInfo, Updater } from './types'

export interface RenderOptions {
  /** `null` draws to the canvas. */
  target: RenderTarget | null
  width: number
  height: number
  /** Seconds. Stills use 0; every time-dependent effect reads only this value. */
  time?: number
  /** Output premultiplied alpha (canvas) instead of straight alpha (readback). */
  premultiplied?: boolean
}

interface Pass {
  target: RenderTarget
  material: NodeMaterial
}

/** Anything that changes the shader graph. Slider-style values are uniforms and are not part of the key. */
export const topologyKey = (s: Settings): string =>
  JSON.stringify([
    s.layers.filter((l) => l.visible).map((l) => [l.shape, l.blend]),
    s.blendSpace,
    s.warp2d.enabled && s.warp2d.type,
    s.warp3d.enabled,
    s.fluted.enabled && [s.fluted.profile, s.fluted.frost > 0],
    s.glitch.enabled,
    s.chromatic.enabled && [s.chromatic.mode, s.chromatic.spectral],
    s.glow.enabled && s.glow.blend,
    s.vignette.enabled && s.vignette.blend,
    s.halftone.enabled && [s.halftone.mode, s.halftone.shape],
    s.dither.enabled && [s.dither.algorithm, s.dither.mono],
    s.grain.enabled && s.grain.mono,
  ])

export const configureRenderer = (renderer: WebGPURenderer) => {
  // The final pass writes sRGB-encoded values itself, so the renderer must not convert again.
  renderer.outputColorSpace = LinearSRGBColorSpace
  renderer.toneMapping = NoToneMapping
}

export class GradientEngine {
  private readonly quad = new QuadMesh(new NodeMaterial())
  private readonly ctx = createCtx()
  private readonly rt0 = makeTarget(1, 1)
  private readonly rt1 = makeTarget(1, 1)
  private settings: Settings | null = null
  private key = ''
  private passes: Pass[] = []
  private updaters: Updater[] = []
  private glow: GlowChain | null = null
  private final: FinalModule | null = null
  private finalMaterial: NodeMaterial | null = null
  private readonly renderer: WebGPURenderer

  constructor(renderer: WebGPURenderer) {
    this.renderer = renderer
  }

  setSettings(settings: Settings) {
    this.settings = settings
    const key = topologyKey(settings)
    if (key !== this.key) {
      this.key = key
      this.build(settings)
    }
  }

  private disposeGraph() {
    for (const p of this.passes) p.material.dispose()
    this.finalMaterial?.dispose()
    this.glow?.dispose()
    this.passes = []
    this.updaters = []
    this.glow = null
    this.final = null
    this.finalMaterial = null
  }

  private build(s: Settings) {
    this.disposeGraph()
    const { ctx, rt0, rt1 } = this

    const base = createBasePass(ctx, s)
    this.passes.push({ target: rt0, material: makeMaterial(base.node) })
    this.updaters.push(base.update)

    let src = rt0
    if (s.fluted.enabled || s.glitch.enabled) {
      const m = createDistortPass(ctx, s, texture(src.texture))
      this.passes.push({ target: rt1, material: makeMaterial(m.node) })
      this.updaters.push(m.update)
      src = rt1
    }
    if (s.chromatic.enabled) {
      const dst = src === rt0 ? rt1 : rt0
      const m = createChromaticPass(ctx, s, texture(src.texture))
      this.passes.push({ target: dst, material: makeMaterial(m.node) })
      this.updaters.push(m.update)
      src = dst
    }

    this.glow = s.glow.enabled ? new GlowChain(texture(src.texture)) : null
    this.final = createFinalPass(ctx, s, texture(src.texture), this.glow)
    this.finalMaterial = makeMaterial(this.final.node)
    this.updaters.push(this.final.update)
  }

  private draw(target: RenderTarget | null, material: NodeMaterial) {
    this.renderer.setRenderTarget(target)
    this.quad.material = material
    this.quad.render(this.renderer)
  }

  render({ target, width, height, time = 0, premultiplied = false }: RenderOptions) {
    const s = this.settings
    if (!s || !this.final || !this.finalMaterial) return
    configureRenderer(this.renderer)

    const w = Math.max(1, Math.round(width))
    const h = Math.max(1, Math.round(height))
    this.rt0.setSize(w, h)
    this.rt1.setSize(w, h)

    const { ctx } = this
    ctx.res.value.set(w, h)
    ctx.aspect.value = w / h
    ctx.time.value = time
    ctx.seed.value = s.seed
    ctx.unit.value = h / 1000

    const frame: FrameInfo = { width: w, height: h, aspect: w / h, time }
    for (const update of this.updaters) update(s, frame)
    this.final.setPremultiplied(premultiplied)
    this.glow?.ensureSize(w, h)

    for (const p of this.passes) this.draw(p.target, p.material)
    this.glow?.render(this.renderer, this.quad)
    this.draw(target, this.finalMaterial)
    this.renderer.setRenderTarget(null)
  }

  dispose() {
    this.disposeGraph()
    this.rt0.dispose()
    this.rt1.dispose()
  }
}
