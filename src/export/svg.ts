import { svgFont } from '@/fonts/registry'
import { effectNames, enabledEffects } from '@/state/effects'
import type { BlendMode, ColorLayer, Settings } from '@/state/types'

const CSS_BLEND: Record<BlendMode, string> = {
  normal: 'normal',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  darken: 'darken',
  lighten: 'lighten',
  'color-dodge': 'color-dodge',
  'color-burn': 'color-burn',
  'soft-light': 'soft-light',
  'hard-light': 'hard-light',
  difference: 'difference',
  exclusion: 'exclusion',
  add: 'plus-lighter',
}

const n = (v: number) => Number(v.toFixed(3)).toString()
const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** `font-family` value for an SVG: the face's family, then a generic one in case the viewer lacks it. */
const svgFamily = (family: string, generic: string) => (family === generic ? family : `'${family.replace(/'/g, '')}', ${generic}`)
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** Alpha of a layer at distance t (0 = centre, 1 = edge); mirrors the shader's falloff. */
export const falloff = (t: number, feather: number): number => {
  const edge = Math.max(feather, 0.002)
  return 1 - smoothstep(Math.max(1 - edge, 0), 1, t)
}

const GRADIENT_STOPS = 16

/** Offsets 0..1 with the extra stops needed to keep the flat region and the sharp end of hard edges. */
const offsets = (feather: number): number[] => {
  const set = new Set<number>()
  for (let i = 0; i < GRADIENT_STOPS; i++) set.add(i / (GRADIENT_STOPS - 1))
  const edge = Math.max(feather, 0.002)
  set.add(Math.max(1 - edge, 0))
  return [...set].sort((a, b) => a - b)
}

const stops = (hex: string, feather: number, opacity: number): string =>
  offsets(feather)
    .map((o) => `<stop offset="${n(o)}" stop-color="${hex}" stop-opacity="${n(falloff(o, feather) * opacity)}"/>`)
    .join('')

export interface SvgResult {
  svg: string
  /** Features that can't be expressed as vectors and were left out. */
  dropped: string[]
}

const rad = (d: number) => (d * Math.PI) / 180

interface Ctx {
  W: number
  H: number
  defs: string[]
}

function radialLayer(l: ColorLayer, id: string, c: Ctx): string {
  const cx = l.x * c.W
  const cy = l.y * c.H
  const stretch = Math.sqrt(Math.max(l.aspect, 0.05))
  const rx = l.size * stretch * c.H
  const ry = (l.size / stretch) * c.H
  c.defs.push(
    `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${n(cx)} ${n(cy)}) rotate(${n(-l.angle)}) scale(${n(rx)} ${n(ry)})">${stops(l.hex, l.feather, l.opacity)}</radialGradient>`,
  )
  return `<rect x="-50%" y="-50%" width="200%" height="200%" fill="url(#${id})"/>`
}

function linearLayer(l: ColorLayer, id: string, c: Ctx): string {
  const cx = l.x * c.W
  const cy = l.y * c.H
  const dx = Math.cos(rad(l.angle)) * l.size * c.H
  const dy = -Math.sin(rad(l.angle)) * l.size * c.H
  c.defs.push(
    `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(cx)}" y1="${n(cy)}" x2="${n(cx + dx)}" y2="${n(cy + dy)}">${stops(l.hex, l.feather, l.opacity)}</linearGradient>`,
  )
  return `<rect x="-50%" y="-50%" width="200%" height="200%" fill="url(#${id})"/>`
}

function reflectedLayer(l: ColorLayer, id: string, c: Ctx): string {
  const cx = l.x * c.W
  const cy = l.y * c.H
  const dx = Math.cos(rad(l.angle)) * l.size * c.H
  const dy = -Math.sin(rad(l.angle)) * l.size * c.H
  const half = offsets(l.feather)
  // Mirror the one-sided profile so the gradient is symmetric about the centre line.
  const symmetric = [...half.map((o) => ({ at: 0.5 - o / 2, t: o })), ...half.map((o) => ({ at: 0.5 + o / 2, t: o }))].sort((a, b) => a.at - b.at)
  const body = symmetric
    .map(({ at, t }) => `<stop offset="${n(at)}" stop-color="${l.hex}" stop-opacity="${n(falloff(t, l.feather) * l.opacity)}"/>`)
    .join('')
  c.defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(cx - dx)}" y1="${n(cy - dy)}" x2="${n(cx + dx)}" y2="${n(cy + dy)}">${body}</linearGradient>`)
  return `<rect x="-50%" y="-50%" width="200%" height="200%" fill="url(#${id})"/>`
}

const RINGS = 28

/** SVG has no diamond gradient, so concentric diamonds are stacked and lightly blurred. */
function diamondLayer(l: ColorLayer, id: string, c: Ctx): string {
  const cx = l.x * c.W
  const cy = l.y * c.H
  const stretch = Math.sqrt(Math.max(l.aspect, 0.05))
  const ax = l.size * stretch * c.H
  const ay = (l.size / stretch) * c.H
  const blur = (Math.max(ax, ay) / RINGS) * 0.8
  c.defs.push(`<filter id="${id}b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${n(blur)}"/></filter>`)

  const polys: string[] = []
  let outer = 0
  for (let i = 0; i < RINGS; i++) {
    const t = 1 - i / RINGS
    const target = falloff(t - 0.5 / RINGS, l.feather)
    // Each ring is composited over the previous one, so its alpha is the increment needed to reach `target`.
    const alpha = outer >= 0.999 ? 0 : 1 - (1 - target) / (1 - outer)
    outer = target
    if (alpha <= 0.002) continue
    const pts = `${n(cx - t * ax)},${n(cy)} ${n(cx)},${n(cy - t * ay)} ${n(cx + t * ax)},${n(cy)} ${n(cx)},${n(cy + t * ay)}`
    polys.push(`<polygon points="${pts}" fill="${l.hex}" fill-opacity="${n(Math.min(1, alpha))}"/>`)
  }
  return `<g filter="url(#${id}b)" opacity="${n(l.opacity)}" transform="rotate(${n(-l.angle)} ${n(cx)} ${n(cy)})">${polys.join('')}</g>`
}

const WEDGES = 180

/**
 * SVG has no conic gradient either: thin wedges whose opacity follows the angular falloff.
 * Wedges abut exactly (overlap would double the alpha at the seams) and are drawn without
 * anti-aliasing; the blur then smooths both the steps and the jagged outer edge.
 */
function conicLayer(l: ColorLayer, id: string, c: Ctx): string {
  const cx = l.x * c.W
  const cy = l.y * c.H
  const R = Math.hypot(c.W, c.H) * 2
  const sweep = Math.max(l.sweep / 360, 0.001)
  const dir = rad(l.angle)
  c.defs.push(`<filter id="${id}b" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="${n(Math.max(c.W, c.H) / 450)}"/></filter>`)
  const wedges: string[] = []
  for (let i = 0; i < WEDGES; i++) {
    const a0 = -Math.PI + (i / WEDGES) * Math.PI * 2
    const a1 = -Math.PI + ((i + 1) / WEDGES) * Math.PI * 2
    const mid = (a0 + a1) / 2
    const alpha = falloff(Math.abs(mid) / Math.PI / sweep, l.feather) * l.opacity
    if (alpha <= 0.002) continue
    // Angles are measured from the layer direction, counter-clockwise on screen.
    const p = (a: number) => `${n(cx + Math.cos(dir + a) * R)} ${n(cy - Math.sin(dir + a) * R)}`
    wedges.push(`<path d="M${n(cx)} ${n(cy)}L${p(a0)}L${p(a1)}Z" fill="${l.hex}" fill-opacity="${n(alpha)}"/>`)
  }
  return `<g filter="url(#${id}b)" shape-rendering="crispEdges">${wedges.join('')}</g>`
}

const hexToRgb = (hex: string) => {
  const v = parseInt(hex.slice(1), 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}

const SVG_NATIVE_KINDS = new Set(['warp2d', 'glow', 'vignette', 'grain', 'text'])

/** Enabled effects that native SVG can't reproduce, named as in the effect list (the swirl warp is the one unsupported warp 2D mode). */
export function droppedByNativeSvg(s: Pick<Settings, 'effects'> & { effectsHidden?: boolean }): string[] {
  const enabled = enabledEffects(s)
  const names = effectNames(enabled)
  return enabled.flatMap((e, i) => {
    if (e.kind === 'warp2d' && e.type === 'swirl') return [`${names[i]} (swirl)`]
    return SVG_NATIVE_KINDS.has(e.kind) ? [] : [names[i]]
  })
}

/**
 * Builds an SVG that approximates the document using native gradients, blend modes and filters.
 * Shader-only effects (3D warp, fluted glass, glitch, chromatic aberration, halftone, dithering)
 * and the swirl warp have no vector equivalent and are reported in `dropped`.
 */
export function buildSvg(s: Settings, width: number, height: number): SvgResult {
  const W = s.width
  const H = s.height
  const c: Ctx = { W, H, defs: [] }
  const body = s.layers
    .filter((l) => l.visible)
    .map((l, i) => {
      const id = `l${i}`
      const art =
        l.shape === 'radial'
          ? radialLayer(l, id, c)
          : l.shape === 'linear'
            ? linearLayer(l, id, c)
            : l.shape === 'reflected'
              ? reflectedLayer(l, id, c)
              : l.shape === 'diamond'
                ? diamondLayer(l, id, c)
                : conicLayer(l, id, c)
      const blend = CSS_BLEND[l.blend]
      return blend === 'normal' ? `<g>${art}</g>` : `<g style="mix-blend-mode:${blend}">${art}</g>`
    })
    .join('\n    ')

  const bg = s.background.transparent ? '' : `<rect x="-50%" y="-50%" width="200%" height="200%" fill="${s.background.hex}"/>`
  let art = `<g style="isolation:isolate">\n    ${bg}\n    ${body}\n  </g>`

  // Each effect wraps everything below it, mirroring the order of the render pipeline.
  enabledEffects(s).forEach((e, i) => {
    const id = `fx${i}`
    switch (e.kind) {
      case 'warp2d': {
        if (e.type === 'swirl') break
        const freq = (e.scale * (e.type === 'sine' ? 1.6 : 0.9)) / H
        c.defs.push(
          `<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">` +
            `<feTurbulence type="fractalNoise" baseFrequency="${freq.toFixed(6)}" numOctaves="${Math.round(e.octaves)}" seed="${Math.round(s.seed)}" result="noise"/>` +
            `<feDisplacementMap in="SourceGraphic" in2="noise" scale="${n(e.amount * 2 * H)}" xChannelSelector="R" yChannelSelector="G"/></filter>`,
        )
        art = `<g filter="url(#${id})">${art}</g>`
        break
      }
      case 'glow': {
        const [tr, tg, tb] = hexToRgb(e.tint).map((v) => v / 255)
        const slope = 1 / Math.max(1 - e.threshold, 0.05)
        const intercept = -e.threshold * slope
        const blur = (0.01 + e.radius * 0.07) * H
        const ramp = `slope="${n(slope)}" intercept="${n(intercept)}"`
        c.defs.push(
          `<filter id="${id}" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB">` +
            `<feComponentTransfer in="SourceGraphic" result="bright"><feFuncR type="linear" ${ramp}/><feFuncG type="linear" ${ramp}/><feFuncB type="linear" ${ramp}/></feComponentTransfer>` +
            `<feGaussianBlur in="bright" stdDeviation="${n(blur)}" result="blur"/>` +
            `<feColorMatrix in="blur" type="matrix" values="${n(tr * e.intensity)} 0 0 0 0 0 ${n(tg * e.intensity)} 0 0 0 0 0 ${n(tb * e.intensity)} 0 0 0 0 0 1 0" result="tinted"/>` +
            (e.blend === 'screen'
              ? `<feBlend in="SourceGraphic" in2="tinted" mode="screen"/>`
              : `<feComposite in="SourceGraphic" in2="tinted" operator="arithmetic" k1="0" k2="1" k3="1" k4="0"/>`) +
            `</filter>`,
        )
        art = `<g filter="url(#${id})">${art}</g>`
        break
      }
      case 'vignette': {
        // Same elliptical-to-circular blend as the shader, expressed as the gradient's radii.
        const rx = e.radius / ((2 / W) * (1 - e.roundness) + (2 / H) * e.roundness)
        const ry = (e.radius * H) / 2
        const inner = Math.max(0, 1 - e.softness)
        const stopsXml = Array.from({ length: 9 }, (_, k) => {
          const t = k / 8
          return `<stop offset="${n(inner + (1 - inner) * t)}" stop-color="${e.hex}" stop-opacity="${n(smoothstep(0, 1, t) * e.intensity)}"/>`
        }).join('')
        c.defs.push(
          `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${n(e.cx * W)} ${n(e.cy * H)}) scale(${n(rx)} ${n(ry)})">${stopsXml}</radialGradient>`,
        )
        const blend = e.blend === 'multiply' ? ' style="mix-blend-mode:multiply"' : ''
        art = `<g style="isolation:isolate">${art}<rect width="${W}" height="${H}" fill="url(#${id})"${blend}/></g>`
        break
      }
      case 'grain': {
        c.defs.push(
          `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${n(0.8 / e.size)}" numOctaves="2" seed="${Math.round(s.seed) + i}"/><feColorMatrix type="saturate" values="${e.mono ? 0 : 1}"/></filter>`,
        )
        art = `<g style="isolation:isolate">${art}<rect width="${W}" height="${H}" filter="url(#${id})" opacity="${n(Math.min(1, e.amount * 2.2))}" style="mix-blend-mode:overlay"/></g>`
        break
      }
      case 'text': {
        if (!e.text.trim()) break
        // Live text: it needs the font on the machine that opens the SVG (an SVG can't carry one), and falls back to a generic family.
        const fontPx = e.size * (H / 1000)
        const step = fontPx * e.lineHeight
        const lines = e.text.split('\n')
        const font = svgFont(e.font)
        const cx = e.x * W
        const cy = e.y * H
        const tspans = lines
          .map((line, k) => (line ? `<tspan x="${n(cx)}" y="${n(cy + (k - (lines.length - 1) / 2) * step)}">${escapeXml(line)}</tspan>` : ''))
          .join('')
        const anchor = e.align === 'left' ? 'start' : e.align === 'right' ? 'end' : 'middle'
        const blend = CSS_BLEND[e.blend]
        art =
          `<g style="isolation:isolate">${art}<text xml:space="preserve" font-family="${escapeXml(svgFamily(font.family, font.generic))}" font-size="${n(fontPx)}" font-weight="${font.weight}"` +
          `${font.italic ? ' font-style="italic"' : ''} letter-spacing="${n(e.letterSpacing * fontPx)}" text-anchor="${anchor}" dominant-baseline="central" fill="${e.hex}" fill-opacity="${n(e.opacity)}"` +
          `${blend === 'normal' ? '' : ` style="mix-blend-mode:${blend}"`}>${tspans}</text></g>`
        break
      }
      default:
        // Reported by droppedByNativeSvg.
        break
    }
  })

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${W} ${H}">`,
    `  <defs>${c.defs.join('')}<clipPath id="frame"><rect width="${W}" height="${H}"/></clipPath></defs>`,
    `  <g clip-path="url(#frame)">`,
    `  ${art}`,
    `  </g>`,
    `</svg>`,
  ].join('\n')

  return { svg, dropped: droppedByNativeSvg(s) }
}

export function embedRasterSvg(dataUrl: string, width: number, height: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><image width="${width}" height="${height}" xlink:href="${dataUrl}" href="${dataUrl}"/></svg>`
}
