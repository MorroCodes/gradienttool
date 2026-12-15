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

/**
 * Builds an SVG that approximates the document using native gradients, blend modes and filters.
 * Shader-only effects (3D warp, fluted glass, glitch, chromatic aberration, halftone, dithering)
 * and the swirl warp have no vector equivalent and are reported in `dropped`.
 */
export function buildSvg(s: Settings, width: number, height: number): SvgResult {
  const W = s.width
  const H = s.height
  const c: Ctx = { W, H, defs: [] }
  const dropped: string[] = []
  if (s.warp3d.enabled) dropped.push('3D warp')
  if (s.fluted.enabled) dropped.push('Fluted glass')
  if (s.glitch.enabled) dropped.push('Glitch')
  if (s.chromatic.enabled) dropped.push('Chromatic aberration')
  if (s.halftone.enabled) dropped.push('Halftone')
  if (s.dither.enabled) dropped.push('Dithering')
  if (s.warp2d.enabled && s.warp2d.type === 'swirl') dropped.push('Swirl warp')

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

  const warp = s.warp2d.enabled && s.warp2d.type !== 'swirl' ? s.warp2d : null
  if (warp) {
    const freq = (warp.scale * (warp.type === 'sine' ? 1.6 : 0.9)) / H
    c.defs.push(
      `<filter id="warp" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">` +
        `<feTurbulence type="fractalNoise" baseFrequency="${freq.toFixed(6)}" numOctaves="${Math.round(warp.octaves)}" seed="${Math.round(s.seed)}" result="noise"/>` +
        `<feDisplacementMap in="SourceGraphic" in2="noise" scale="${n(warp.amount * 2 * H)}" xChannelSelector="R" yChannelSelector="G"/></filter>`,
    )
  }

  const g = s.glow
  if (g.enabled) {
    const [tr, tg, tb] = hexToRgb(g.tint).map((v) => v / 255)
    const slope = 1 / Math.max(1 - g.threshold, 0.05)
    const intercept = -g.threshold * slope
    const blur = (0.01 + g.radius * 0.07) * H
    c.defs.push(
      `<filter id="glow" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB">` +
        `<feComponentTransfer in="SourceGraphic" result="bright"><feFuncR type="linear" slope="${n(slope)}" intercept="${n(intercept)}"/><feFuncG type="linear" slope="${n(slope)}" intercept="${n(intercept)}"/><feFuncB type="linear" slope="${n(slope)}" intercept="${n(intercept)}"/></feComponentTransfer>` +
        `<feGaussianBlur in="bright" stdDeviation="${n(blur)}" result="blur"/>` +
        `<feColorMatrix in="blur" type="matrix" values="${n(tr * g.intensity)} 0 0 0 0 0 ${n(tg * g.intensity)} 0 0 0 0 0 ${n(tb * g.intensity)} 0 0 0 0 0 1 0" result="tinted"/>` +
        (g.blend === 'screen'
          ? `<feBlend in="SourceGraphic" in2="tinted" mode="screen"/>`
          : `<feComposite in="SourceGraphic" in2="tinted" operator="arithmetic" k1="0" k2="1" k3="1" k4="0"/>`) +
        `</filter>`,
    )
  }

  const v = s.vignette
  const vignette = v.enabled
    ? (() => {
        // Same elliptical-to-circular blend as the shader, expressed as the gradient's radii.
        const rx = v.radius / ((2 / W) * (1 - v.roundness) + (2 / H) * v.roundness)
        const ry = (v.radius * H) / 2
        const inner = Math.max(0, 1 - v.softness)
        const body = Array.from({ length: 9 }, (_, i) => {
          const t = i / 8
          const o = inner + (1 - inner) * t
          return `<stop offset="${n(o)}" stop-color="${v.hex}" stop-opacity="${n(smoothstep(0, 1, t) * v.intensity)}"/>`
        }).join('')
        c.defs.push(
          `<radialGradient id="vig" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${n(v.cx * W)} ${n(v.cy * H)}) scale(${n(rx)} ${n(ry)})">${body}</radialGradient>`,
        )
        const blend = v.blend === 'multiply' ? ' style="mix-blend-mode:multiply"' : ''
        return `<rect width="${W}" height="${H}" fill="url(#vig)"${blend}/>`
      })()
    : ''

  const gr = s.grain
  const grain = gr.enabled
    ? (() => {
        c.defs.push(
          `<filter id="grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${n(0.8 / gr.size)}" numOctaves="2" seed="${Math.round(s.seed)}"/><feColorMatrix type="saturate" values="${gr.mono ? 0 : 1}"/></filter>`,
        )
        return `<rect width="${W}" height="${H}" filter="url(#grain)" opacity="${n(Math.min(1, gr.amount * 2.2))}" style="mix-blend-mode:overlay"/>`
      })()
    : ''

  const bg = s.background.transparent ? '' : `<rect width="${W}" height="${H}" fill="${s.background.hex}"/>`
  const artFilter = [warp ? 'warp' : '', g.enabled ? 'glow' : ''].filter(Boolean)
  // Nested groups apply the warp first and the glow on top of the warped art, like the render pipeline.
  let art = `<g style="isolation:isolate">\n    ${body}\n  </g>`
  for (const f of artFilter) art = `<g filter="url(#${f})">${art}</g>`

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${W} ${H}">`,
    `  <defs>${c.defs.join('')}<clipPath id="frame"><rect width="${W}" height="${H}"/></clipPath></defs>`,
    `  <g clip-path="url(#frame)" style="isolation:isolate">`,
    `  ${bg}`,
    `  ${art}`,
    `  ${vignette}`,
    `  ${grain}`,
    `  </g>`,
    `</svg>`,
  ].join('\n')

  return { svg, dropped }
}

export function embedRasterSvg(dataUrl: string, width: number, height: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><image width="${width}" height="${height}" xlink:href="${dataUrl}" href="${dataUrl}"/></svg>`
}
