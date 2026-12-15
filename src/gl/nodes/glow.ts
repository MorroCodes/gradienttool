import { HalfFloatType, NodeMaterial, NoBlending, QuadMesh, RenderTarget, Vector2, Vector3, type WebGPURenderer } from 'three/webgpu'
import type { Effect, Glow } from '@/state/types'
import { hexToLinear } from '../color'
import { Fn, max, min, smoothstep, texture, uniform, uv, vec2, vec3, vec4, type N } from '../tsl'
import type { EffectGetter, PassModule } from '../types'

/** Long side of the glow buffer. Blur extent is relative to this, so glow looks the same at any output size. */
const GLOW_BASE = 320
export const GLOW_LEVELS = 5
const LEVEL_FACTORS = [1, 0.8, 0.6, 0.4, 0.2]

const BLUR_OFFSETS = [0, 1.3846153846, 3.2307692308]
const BLUR_WEIGHTS = [0.227027027, 0.3162162162, 0.0702702703]

export const makeTarget = (w: number, h: number): RenderTarget =>
  new RenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { depthBuffer: false, type: HalfFloatType })

export const makeMaterial = (fragmentNode: N): NodeMaterial => {
  const m = new NodeMaterial()
  m.fragmentNode = fragmentNode
  m.depthTest = false
  m.depthWrite = false
  m.blending = NoBlending
  return m
}

interface Stage {
  target: RenderTarget
  material: NodeMaterial
  /** UV step size: source texel for downsample stages, target texel for blur stages. */
  texel: N
}

const emptyStage = (): Stage => ({ target: makeTarget(1, 1), material: makeMaterial(vec4(0)), texel: uniform(new Vector2(1, 1)) })

/**
 * Bright-pass, progressive 2x downsample, then a five-level blurred pyramid.
 * Intermediate sizes follow the output size, but the pyramid itself is always ~GLOW_BASE px wide.
 * Materials only rebuild when the number of downsample steps changes; plain resizes just update uniforms.
 */
export class GlowChain {
  /** Pyramid outputs (already blurred), consumed by the final composite. */
  readonly levelTextures: N[]
  readonly levelWeights = Array.from({ length: GLOW_LEVELS }, () => uniform(0))

  private readonly threshold = uniform(0.3)
  private readonly knee = uniform(0.2)
  private down: Stage[] = []
  private readonly base = emptyStage()
  private readonly blurH = Array.from({ length: GLOW_LEVELS }, emptyStage)
  private readonly blurV = Array.from({ length: GLOW_LEVELS }, emptyStage)
  private downCount = 0
  private readonly src: N

  constructor(src: N) {
    this.src = src
    this.levelTextures = this.blurV.map((s) => texture(s.target.texture))
  }

  /** Four taps half a source texel apart, each bilinear: an even 2x2 box per destination texel. */
  private boxMaterial(tex: N, texel: N, bright: boolean): NodeMaterial {
    return makeMaterial(
      Fn(() => {
        const uvN = uv()
        const o = texel.mul(0.5)
        const tap = (offset: N): N => {
          const c = tex.sample(uvN.add(offset))
          return bright ? c.mul(smoothstep(this.threshold, this.threshold.add(this.knee), max(max(c.r, c.g), c.b))) : c
        }
        return tap(vec2(o.x, o.y))
          .add(tap(vec2(o.x.negate(), o.y)))
          .add(tap(vec2(o.x, o.y.negate())))
          .add(tap(vec2(o.x.negate(), o.y.negate())))
          .mul(0.25)
      })(),
    )
  }

  private blurMaterial(source: RenderTarget, texel: N, horizontal: boolean): NodeMaterial {
    const tex = texture(source.texture)
    return makeMaterial(
      Fn(() => {
        const uvN = uv()
        const dir = horizontal ? vec2(texel.x, 0) : vec2(0, texel.y)
        let sum: N = tex.sample(uvN).mul(BLUR_WEIGHTS[0])
        for (let i = 1; i < BLUR_OFFSETS.length; i++) {
          const o = dir.mul(BLUR_OFFSETS[i])
          sum = sum.add(tex.sample(uvN.add(o)).add(tex.sample(uvN.sub(o))).mul(BLUR_WEIGHTS[i]))
        }
        return sum
      })(),
    )
  }

  private buildMaterials(downCount: number) {
    for (const s of this.down) {
      s.target.dispose()
      s.material.dispose()
    }
    this.down = Array.from({ length: downCount }, emptyStage)
    this.down.forEach((stage, i) => {
      stage.material =
        i === 0
          ? this.boxMaterial(this.src, stage.texel, true)
          : this.boxMaterial(texture(this.down[i - 1].target.texture), stage.texel, false)
    })
    this.base.material.dispose()
    this.base.material = this.boxMaterial(texture(this.down[downCount - 1].target.texture), this.base.texel, false)
    for (let i = 0; i < GLOW_LEVELS; i++) {
      const input = i === 0 ? this.base.target : this.blurV[i - 1].target
      this.blurH[i].material.dispose()
      this.blurV[i].material.dispose()
      this.blurH[i].material = this.blurMaterial(input, this.blurH[i].texel, true)
      this.blurV[i].material = this.blurMaterial(this.blurH[i].target, this.blurV[i].texel, false)
    }
    this.downCount = downCount
  }

  ensureSize(width: number, height: number) {
    const sizes: [number, number][] = [[Math.ceil(width / 2), Math.ceil(height / 2)]]
    while (Math.max(...sizes[sizes.length - 1]) > GLOW_BASE * 2) {
      const [w, h] = sizes[sizes.length - 1]
      sizes.push([Math.ceil(w / 2), Math.ceil(h / 2)])
    }
    if (sizes.length !== this.downCount) this.buildMaterials(sizes.length)

    const k = Math.min(1, GLOW_BASE / Math.max(width, height))
    const baseW = Math.max(4, Math.round(width * k))
    const baseH = Math.max(4, Math.round(height * k))

    this.down[0].texel.value.set(1 / width, 1 / height)
    sizes.forEach(([w, h], i) => {
      this.down[i].target.setSize(w, h)
      if (i > 0) this.down[i].texel.value.set(1 / sizes[i - 1][0], 1 / sizes[i - 1][1])
    })
    const [lastW, lastH] = sizes[sizes.length - 1]
    this.base.target.setSize(baseW, baseH)
    this.base.texel.value.set(1 / lastW, 1 / lastH)

    for (let i = 0; i < GLOW_LEVELS; i++) {
      const w = Math.max(2, Math.floor(baseW / 2 ** i))
      const h = Math.max(2, Math.floor(baseH / 2 ** i))
      this.blurH[i].target.setSize(w, h)
      this.blurV[i].target.setSize(w, h)
      this.blurH[i].texel.value.set(1 / w, 1 / h)
      this.blurV[i].texel.value.set(1 / w, 1 / h)
    }
  }

  update(g: Glow) {
    this.threshold.value = g.threshold
    this.knee.value = 0.02 + g.softness * 0.5
    LEVEL_FACTORS.forEach((f, i) => {
      this.levelWeights[i].value = f * (1 - g.radius) + (1.2 - f) * g.radius
    })
  }

  render(renderer: WebGPURenderer, quad: QuadMesh) {
    const pass = (stage: Stage) => {
      renderer.setRenderTarget(stage.target)
      quad.material = stage.material
      quad.render(renderer)
    }
    this.down.forEach(pass)
    pass(this.base)
    for (let i = 0; i < GLOW_LEVELS; i++) {
      pass(this.blurH[i])
      pass(this.blurV[i])
    }
  }

  dispose() {
    for (const s of [...this.down, this.base, ...this.blurH, ...this.blurV]) {
      s.target.dispose()
      s.material.dispose()
    }
    this.down = []
  }
}

/** Adds the blurred bright areas back onto the image. */
export function createGlowComposite(e: Effect<'glow'>, src: N, chain: GlowChain, get: EffectGetter<'glow'>): PassModule {
  const intensity = uniform(0.5)
  const tint = uniform(new Vector3(1, 1, 1))

  const node = Fn(() => {
    const uvN = uv()
    const c = src.sample(uvN)
    let glow: N = vec3(0)
    chain.levelTextures.forEach((t, i) => {
      glow = glow.add(t.sample(uvN).rgb.mul(chain.levelWeights[i]))
    })
    glow = glow.mul(tint).mul(intensity)
    const rgb = e.blend === 'screen' ? c.rgb.add(glow).sub(min(c.rgb, 1).mul(min(glow, 1))) : c.rgb.add(glow)
    return vec4(rgb, min(c.a.add(max(max(glow.r, glow.g), glow.b)), 1))
  })()

  return {
    node,
    update: (s) => {
      const g = get(s)
      if (!g) return
      chain.update(g)
      intensity.value = g.intensity
      const t = hexToLinear(g.tint)
      tint.value.set(t[0], t[1], t[2])
    },
  }
}
