import {
  LinearSRGBColorSpace,
  MirroredRepeatWrapping,
  NodeMaterial,
  NoToneMapping,
  QuadMesh,
  type RenderTarget,
  type WebGPURenderer,
} from 'three/webgpu'
import type { Effect, Settings } from '@/state/types'
import { createCtx } from './context'
import { texture } from './tsl'
import { createChromaticPass, createFlutedPass, createGlitchPass } from './nodes/distort'
import { createLensPass } from './nodes/lens'
import { GlowChain, createGlowComposite, makeMaterial, makeTarget } from './nodes/glow'
import { createBasePass } from './nodes/gradient'
import { createDitherPass, createGrainPass, createHalftonePass, createOutputPass, createVignettePass } from './nodes/post'
import { createTextPass } from './nodes/text'
import { createWarp2DPass, createWarp3DPass } from './nodes/warp'
import { COORDINATE_KINDS, enabledEffects } from '@/state/effects'
import { effectAt, type FrameInfo, type PassModule, type Updater } from './types'

export interface RenderOptions {
  /** `null` draws to the canvas. */
  target: RenderTarget | null
  width: number
  height: number
  /** Output premultiplied alpha (canvas) instead of straight alpha (readback). */
  premultiplied?: boolean
}

interface Step {
  target: RenderTarget
  material: NodeMaterial
  /** Runs before the pass is sized or drawn, e.g. to resize helper buffers. */
  prepare?: (width: number, height: number) => void
  /** Runs right before the pass is drawn, e.g. to render helper buffers. */
  before?: () => void
}

/** The parts of an effect that change the generated shader (everything else is a uniform). */
const effectKey = (e: Effect): unknown => {
  switch (e.kind) {
    case 'warp2d':
      return e.type
    case 'fluted':
      return [e.profile, e.frost > 0]
    case 'chromatic':
      return [e.mode, e.spectral]
    case 'glow':
    case 'vignette':
    case 'text':
      return e.blend
    case 'halftone':
      return [e.mode, e.shape]
    case 'dither':
      return [e.algorithm, e.mono]
    case 'grain':
      return e.mono
    default:
      return null
  }
}

/** Anything that changes the shader graph. Slider-style values are uniforms and are not part of the key. */
export const topologyKey = (s: Settings): string =>
  JSON.stringify([
    s.layers.filter((l) => l.visible).map((l) => [l.shape, l.blend]),
    s.blendSpace,
    enabledEffects(s).map((e) => [e.kind, effectKey(e)]),
  ])

export const configureRenderer = (renderer: WebGPURenderer) => {
  // The output pass writes sRGB-encoded values itself, so the renderer must not convert again.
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
  private steps: Step[] = []
  private updaters: Updater[] = []
  private glows: GlowChain[] = []
  private disposers: (() => void)[] = []
  private setPremultiplied: ((on: boolean) => void) | null = null
  private outputMaterial: NodeMaterial | null = null
  private readonly renderer: WebGPURenderer

  constructor(renderer: WebGPURenderer) {
    this.renderer = renderer
    // Mirrored edges keep warps and refraction from smearing the border pixels.
    for (const rt of [this.rt0, this.rt1]) {
      rt.texture.wrapS = MirroredRepeatWrapping
      rt.texture.wrapT = MirroredRepeatWrapping
    }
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
    for (const step of this.steps) step.material.dispose()
    this.outputMaterial?.dispose()
    for (const glow of this.glows) glow.dispose()
    for (const dispose of this.disposers) dispose()
    this.disposers = []
    this.steps = []
    this.updaters = []
    this.glows = []
    this.setPremultiplied = null
    this.outputMaterial = null
  }

  /**
   * One pass per enabled effect, ping-ponging between two targets. Warps at the very start of the
   * stack are the exception: they run inside the gradient shader (see createBasePass).
   */
  private build(s: Settings) {
    this.disposeGraph()
    const { ctx, rt0, rt1 } = this
    const enabled = enabledEffects(s)

    let leading = 0
    while (leading < enabled.length && COORDINATE_KINDS.includes(enabled[leading].kind)) leading++

    const base = createBasePass(ctx, s, enabled.slice(0, leading) as (Effect<'warp2d'> | Effect<'warp3d'> | Effect<'lens'>)[])
    this.steps.push({ target: rt0, material: makeMaterial(base.node) })
    this.updaters.push(base.update)

    let src = rt0
    enabled.forEach((e, i) => {
      if (i < leading) return
      const input = texture(src.texture)
      const dst = src === rt0 ? rt1 : rt0
      let pass: PassModule
      let extra: Pick<Step, 'prepare' | 'before'> = {}

      switch (e.kind) {
        case 'warp2d':
          pass = createWarp2DPass(ctx, e.type, input, effectAt<'warp2d'>(i))
          break
        case 'warp3d':
          pass = createWarp3DPass(ctx, input, effectAt<'warp3d'>(i))
          break
        case 'lens':
          pass = createLensPass(ctx, input, effectAt<'lens'>(i))
          break
        case 'fluted':
          pass = createFlutedPass(ctx, e, input, effectAt<'fluted'>(i))
          break
        case 'glitch':
          pass = createGlitchPass(ctx, input, effectAt<'glitch'>(i), i)
          break
        case 'chromatic':
          pass = createChromaticPass(ctx, e, input, effectAt<'chromatic'>(i))
          break
        case 'glow': {
          const chain = new GlowChain(texture(src.texture))
          this.glows.push(chain)
          pass = createGlowComposite(e, input, chain, effectAt<'glow'>(i))
          extra = { prepare: (w, h) => chain.ensureSize(w, h), before: () => chain.render(this.renderer, this.quad) }
          break
        }
        case 'vignette':
          pass = createVignettePass(ctx, e, input, effectAt<'vignette'>(i))
          break
        case 'halftone':
          pass = createHalftonePass(ctx, e, input, effectAt<'halftone'>(i))
          break
        case 'dither':
          pass = createDitherPass(ctx, e, input, effectAt<'dither'>(i), i)
          break
        case 'grain':
          pass = createGrainPass(ctx, e, input, effectAt<'grain'>(i), i)
          break
        case 'text':
          pass = createTextPass(ctx, e, input, effectAt<'text'>(i))
          break
      }
      if (pass.dispose) this.disposers.push(pass.dispose)
      this.steps.push({ target: dst, material: makeMaterial(pass.node), ...extra })
      this.updaters.push(pass.update)
      src = dst
    })

    const output = createOutputPass(texture(src.texture))
    this.outputMaterial = makeMaterial(output.node)
    this.setPremultiplied = output.setPremultiplied
  }

  private draw(target: RenderTarget | null, material: NodeMaterial) {
    this.renderer.setRenderTarget(target)
    this.quad.material = material
    this.quad.render(this.renderer)
  }

  render({ target, width, height, premultiplied = false }: RenderOptions) {
    const s = this.settings
    if (!s || !this.outputMaterial || !this.setPremultiplied) return
    configureRenderer(this.renderer)

    const w = Math.max(1, Math.round(width))
    const h = Math.max(1, Math.round(height))
    this.rt0.setSize(w, h)
    this.rt1.setSize(w, h)

    const { ctx } = this
    ctx.res.value.set(w, h)
    ctx.aspect.value = w / h
    ctx.seed.value = s.seed
    ctx.unit.value = h / 1000

    const frame: FrameInfo = { width: w, height: h, aspect: w / h }
    for (const update of this.updaters) update(s, frame)
    this.setPremultiplied(premultiplied)
    for (const step of this.steps) step.prepare?.(w, h)

    for (const step of this.steps) {
      step.before?.()
      this.draw(step.target, step.material)
    }
    this.draw(target, this.outputMaterial)
    this.renderer.setRenderTarget(null)
  }

  dispose() {
    this.disposeGraph()
    this.rt0.dispose()
    this.rt1.dispose()
  }
}
