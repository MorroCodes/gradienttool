import { DataTexture, LinearFilter, RedFormat, UnsignedByteType, Vector2, Vector3 } from 'three/webgpu'
import { isFontReady, requestFont } from '@/fonts/registry'
import type { Effect } from '@/state/types'
import { blendColors, hexToSrgb } from '../color'
import type { Ctx } from '../context'
import { Fn, max, mix, step, texture, uniform, uv, type N } from '../tsl'
import { rasterizeText, textParams, type TextRaster } from '../textRaster'
import type { EffectGetter, PassModule } from '../types'
import { fromDisplay, toDisplay } from './post'

const makeTexture = (r: TextRaster | null): DataTexture => {
  const tex = new DataTexture(r ? r.data : new Uint8Array(1), r ? r.width : 1, r ? r.height : 1, RedFormat, UnsignedByteType)
  tex.minFilter = LinearFilter
  tex.magFilter = LinearFilter
  tex.generateMipmaps = false
  tex.unpackAlignment = 1
  tex.needsUpdate = true
  return tex
}

/**
 * Text over the image. The glyphs are drawn by the browser (a 2D canvas) at the real render size, so
 * they are as crisp as page text and the same font engine does the shaping and kerning; the shader
 * only blends that coverage in. The bitmap is redrawn when something that shapes it changes (the text,
 * font, size, spacing, alignment or position), never for colour, opacity or blend.
 */
export function createTextPass(ctx: Ctx, e: Effect<'text'>, src: N, get: EffectGetter<'text'>): PassModule {
  let current = makeTexture(null)
  const coverage = texture(current)
  const origin = uniform(new Vector2())
  const texSize = uniform(new Vector2(1, 1))
  const scale = uniform(1)
  const color = uniform(new Vector3(1, 1, 1))
  const opacity = uniform(1)
  const blend = e.blend

  const node = Fn(() => {
    const uvN = uv()
    const base = toDisplay(src.sample(uvN))
    // The bitmap sits on whole render pixels, so this lands on texel centres: no resampling blur.
    const t = uvN.mul(ctx.res).sub(origin).mul(scale).div(texSize)
    const inside = step(0, t.x).mul(step(t.x, 1)).mul(step(0, t.y)).mul(step(t.y, 1))
    const a = coverage.sample(t).r.mul(inside).mul(opacity)
    // W3C compositing: the blend only applies where there is a backdrop to blend with.
    const blended = mix(color, blendColors(blend, base.rgb, color), base.a)
    const outA = a.add(base.a.mul(a.oneMinus()))
    const k = a.div(max(outA, 1e-5))
    return fromDisplay(mix(base.rgb, blended, k), outA)
  })()

  let signature = ''
  const upload = (r: TextRaster | null) => {
    const old = current
    current = makeTexture(r)
    coverage.value = current
    old.dispose()
    texSize.value.set(current.image.width, current.image.height)
    scale.value = r ? r.scale : 1
    origin.value.set(r ? r.originX : 0, r ? r.originY : 0)
  }

  return {
    node,
    update: (s, f) => {
      const t = get(s)
      if (!t) return
      const c = hexToSrgb(t.hex)
      color.value.set(c[0], c[1], c[2])
      opacity.value = t.opacity

      requestFont(t.font)
      const ready = isFontReady(t.font)
      const params = textParams(t, f.width, f.height)
      const sig = JSON.stringify([params, ready])
      if (sig === signature) return
      signature = sig
      upload(params.text.trim() ? rasterizeText(params) : null)
    },
    dispose: () => current.dispose(),
  }
}
