import { Vector2, Vector3 } from 'three/webgpu'
import type { ColorLayer, Effect, Settings } from '@/state/types'
import { posFromUv, type Ctx } from '../context'
import { blendColors, hexToLinear, hexToSrgb, linearToOklab, linearToSrgbNode, oklabToLinear, srgbToLinearNode } from '../color'
import { Fn, atan, float, max, mix, smoothstep, uniform, uv, vec2, vec3, vec4, abs, length, type N } from '../tsl'
import { effectAt, type FrameInfo, type Updater } from '../types'
import { createLens, type LensModule } from './lens'
import { createWarp2D, createWarp3D, type Warp2DModule, type Warp3DModule } from './warp'

const rad = (d: number) => (d * Math.PI) / 180

interface LayerUniforms {
  center: N
  dir: N
  size: N
  feather: N
  opacity: N
  stretch: N
  sweep: N
  color: N
}

function layerAlpha(layer: ColorLayer, u: LayerUniforms, p: N): N {
  const d = p.sub(u.center)
  const q = vec2(d.x.mul(u.dir.x).add(d.y.mul(u.dir.y)), d.y.mul(u.dir.x).sub(d.x.mul(u.dir.y)))
  let t: N
  switch (layer.shape) {
    case 'radial':
      t = length(vec2(q.x.div(u.size.mul(u.stretch)), q.y.mul(u.stretch).div(u.size)))
      break
    case 'diamond':
      t = abs(q.x).div(u.size.mul(u.stretch)).add(abs(q.y).mul(u.stretch).div(u.size))
      break
    case 'linear':
      t = q.x.div(u.size)
      break
    case 'reflected':
      t = abs(q.x).div(u.size)
      break
    case 'conic':
      // Symmetric around the direction so a full sweep has no seam.
      t = abs(atan(q.y, q.x)).div(Math.PI).div(u.sweep)
      break
  }
  const edge = max(u.feather, 0.002)
  return smoothstep(max(edge.oneMinus(), 0), 1, t).oneMinus().mul(u.opacity)
}

export interface BasePassModule {
  node: N
  update: Updater
}

type LeadingWarp =
  | { kind: '2d'; module: Warp2DModule; index: number }
  | { kind: '3d'; module: Warp3DModule; index: number }
  | { kind: 'lens'; module: LensModule; index: number }

/**
 * Renders the colour layers. `warps` are the coordinate effects (warps, lens) at the start of the stack:
 * they only move coordinates, so they are evaluated inside the gradient instead of resampling an image,
 * which keeps them sharp. They sit at positions 0..n-1 of the enabled effects.
 */
export function createBasePass(ctx: Ctx, s: Settings, warps: (Effect<'warp2d'> | Effect<'warp3d'> | Effect<'lens'>)[]): BasePassModule {
  const layers = s.layers.filter((l) => l.visible)
  const accInLinear = s.blendSpace === 'linear'
  const bgColor = uniform(new Vector3())
  const bgAlpha = uniform(1)

  const leading: LeadingWarp[] = warps.map((w, index): LeadingWarp => {
    if (w.kind === 'warp3d') return { kind: '3d', module: createWarp3D(ctx), index }
    if (w.kind === 'lens') return { kind: 'lens', module: createLens(ctx), index }
    return { kind: '2d', module: createWarp2D(ctx, w.type), index }
  })

  // Where a lens with `repeat` off leaves the frame, the document background shows instead of the gradient.
  const firstLens = leading.find((w) => w.kind === 'lens')

  const layerUniforms: LayerUniforms[] = layers.map(() => ({
    center: uniform(new Vector2()),
    dir: uniform(new Vector2(1, 0)),
    size: uniform(0.5),
    feather: uniform(0.5),
    opacity: uniform(1),
    stretch: uniform(1),
    sweep: uniform(1),
    color: uniform(new Vector3()),
  }))

  const mixSpace = (cb: N, cs: N, k: N): N => {
    if (s.blendSpace !== 'oklab') return mix(cb, cs, k)
    const a = linearToOklab(srgbToLinearNode(cb))
    const b = linearToOklab(srgbToLinearNode(cs))
    return linearToSrgbNode(oklabToLinear(mix(a, b, k)))
  }

  const node = Fn(() => {
    let p: N = posFromUv(ctx, uv())
    let gain: N = float(1)
    let spec: N = float(0)
    let cover: N = float(1)
    // A chain of warp passes samples the previous result, so the *last* warp moves the coordinate first.
    for (const w of [...leading].reverse()) {
      if (w.kind === '3d') {
        const r = w.module.apply(p)
        p = r.p
        spec = r.spec.mul(gain).add(spec)
        gain = r.gain.mul(gain)
      } else if (w.kind === 'lens') {
        const r = w.module.apply(p)
        p = r.p
        cover = cover.mul(r.cover)
      } else p = w.module.apply(p)
    }

    const acc = vec4(bgColor, bgAlpha).toVar('acc')
    layers.forEach((layer, i) => {
      const u = layerUniforms[i]
      const alpha = layerAlpha(layer, u, p).toVar()
      const cb = acc.rgb
      const ab = acc.a
      const cs = mix(u.color, blendColors(layer.blend, cb, u.color), ab)
      const ao = alpha.add(ab.mul(alpha.oneMinus()))
      const k = alpha.div(max(ao, 1e-5))
      acc.assign(vec4(mixSpace(cb, cs, k), ao))
    })

    const linear = accInLinear ? acc.rgb : srgbToLinearNode(acc.rgb)
    const premult = linear.mul(acc.a)
    const result = vec4(premult.mul(gain).add(vec3(spec).mul(acc.a)), acc.a)
    return firstLens ? mix(firstLens.module.outside, result, cover) : result
  })()

  const update: Updater = (st: Settings, f: FrameInfo) => {
    const toSpace = accInLinear ? hexToLinear : hexToSrgb
    const bg = toSpace(st.background.hex)
    bgColor.value.set(bg[0], bg[1], bg[2])
    bgAlpha.value = st.background.transparent ? 0 : 1

    st.layers
      .filter((l) => l.visible)
      .forEach((l, i) => {
        const u = layerUniforms[i]
        if (!u) return
        u.center.value.set((l.x - 0.5) * f.aspect, 0.5 - l.y)
        u.dir.value.set(Math.cos(rad(l.angle)), Math.sin(rad(l.angle)))
        u.size.value = Math.max(l.size, 0.001)
        u.feather.value = l.feather
        u.opacity.value = l.opacity
        u.stretch.value = Math.sqrt(Math.max(l.aspect, 0.05))
        u.sweep.value = Math.max(l.sweep / 360, 0.001)
        const c = toSpace(l.hex)
        u.color.value.set(c[0], c[1], c[2])
      })
    for (const w of leading) {
      const e = effectAt(w.index)(st)
      if (!e) continue
      if (w.kind === '3d') w.module.setParams(e as Effect<'warp3d'>)
      else if (w.kind === 'lens') w.module.setParams(e as Effect<'lens'>, f.aspect, st.background)
      else w.module.setParams(e as Effect<'warp2d'>)
    }
  }

  return { node, update }
}
