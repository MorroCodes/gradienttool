/**
 * Render-level checks that need no human eye:
 *   1. WebGPU and WebGL2 produce (almost) identical pixels for a spread of effect stacks.
 *   2. Effect order and repeats actually change the picture.
 *   3. A warp or lens at the top of the stack (folded into the gradient) matches the same effect run as a post-pass.
 *   4. A hidden effect stack renders exactly like an empty one (also when its first effects would have been folded).
 *
 *   node parity.mjs [--out DIR] [--sheet]
 * With --out, every render is written as a PNG; with --sheet a contact sheet per backend is built too.
 * Renders go through `window.__gt.renderPixels`, the same path as export. See ../../docs/testing.md.
 */
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { createChecker, launch, openApp } from './lib.mjs'

const args = process.argv.slice(2)
const outDir = args.includes('--out') ? args[args.indexOf('--out') + 1] : null
const wantSheet = args.includes('--sheet')
const W = 640
const H = 400

/** name -> { preset?, effects?: [kind, overrides?][] }. No `effects` means "the preset's own stack". */
const CASES = {
  default: { preset: 'Sunset Glow' },
  'preset-aurora': { preset: 'Aurora Glass' },
  'preset-swirled-glass': { preset: 'Swirled Glass' },
  'preset-halftone': { preset: 'Pop Halftone' },
  'preset-dither': { preset: 'Dream Dither' },
  empty: { effects: [] },
  warp2d: { effects: [['warp2d', { type: 'noise', amount: 0.25 }]] },
  warp3d: { effects: [['warp3d']] },
  fluted: { effects: [['fluted']] },
  glitch: { effects: [['glitch', { amount: 0.6 }]] },
  chromatic: { effects: [['chromatic', { amount: 0.03 }]] },
  glow: { effects: [['glow', { intensity: 1.6, threshold: 0.1, radius: 0.9 }]] },
  vignette: { effects: [['vignette']] },
  'halftone-cmyk': { effects: [['halftone', { mode: 'cmyk', size: 7 }]] },
  'dither-blue': { effects: [['dither', { algorithm: 'blue', levels: 3, pixelSize: 2 }]] },
  'dither-noise': { effects: [['dither', { algorithm: 'noise', levels: 4 }]] },
  grain: { effects: [['grain', { amount: 0.2, mono: false }]] },
  'fluted-then-swirl': { effects: [['fluted', { count: 24, strength: 1 }], ['warp2d', { type: 'swirl', amount: 0.3, speed: 0 }]] },
  'swirl-then-fluted': { effects: [['warp2d', { type: 'swirl', amount: 0.3, speed: 0 }], ['fluted', { count: 24, strength: 1 }]] },
  'one-glow': { effects: [['glow', { intensity: 0.8 }]] },
  'two-glows': { effects: [['glow', { intensity: 0.8 }], ['glow', { intensity: 0.8 }]] },
  // A pass-through grain in front makes the warp a post-pass instead of folding it into the gradient.
  'fold-liquid': { effects: [['warp2d', { type: 'liquid' }]] },
  'post-liquid': { effects: [['grain', { amount: 0 }], ['warp2d', { type: 'liquid' }]] },
  'fold-swirl': { effects: [['warp2d', { type: 'swirl', amount: 0.3, speed: 0 }]] },
  'post-swirl': { effects: [['grain', { amount: 0 }], ['warp2d', { type: 'swirl', amount: 0.3, speed: 0 }]] },
  'lens-barrel': { effects: [['fluted', { count: 20, strength: 0.6, highlight: 0, frost: 0 }], ['lens', { amount: 0.8 }]] },
  'lens-pincushion': { effects: [['fluted', { count: 20, strength: 0.6, highlight: 0, frost: 0 }], ['lens', { amount: -1, zoom: 1.2, cx: 0.3, cy: 0.6 }]] },
  'lens-globe': { effects: [['fluted', { count: 20, strength: 0.6, highlight: 0, frost: 0 }], ['lens', { amount: 0.9, zoom: 0.7, repeat: false }]] },
  'fold-globe': { effects: [['lens', { amount: 0.9, zoom: 0.7, repeat: false, cx: 0.4, cy: 0.55 }]] },
  'post-globe': { effects: [['grain', { amount: 0 }], ['lens', { amount: 0.9, zoom: 0.7, repeat: false, cx: 0.4, cy: 0.55 }]] },
  'fold-lens': { effects: [['lens', { amount: 0.8, cx: 0.35, cy: 0.6 }]] },
  // The stack master switch: these must come out identical to `empty`, even though their effects would change the picture.
  'hidden-stack': { effects: [['glow', { intensity: 1.6 }], ['fluted'], ['grain', { amount: 0.3 }]], hidden: true },
  'hidden-folded': { effects: [['warp2d', { type: 'liquid' }], ['lens', { amount: 0.8, repeat: false }], ['glow']], hidden: true },
  'shown-stack': { effects: [['glow', { intensity: 1.6 }], ['fluted'], ['grain', { amount: 0.3 }]] },
  'post-lens': { effects: [['grain', { amount: 0 }], ['lens', { amount: 0.8, cx: 0.35, cy: 0.6 }]] },
}

async function renderAll(backend) {
  const browser = await launch(backend)
  const { page, errors } = await openApp(browser, backend, { viewport: { width: 1000, height: 650 } })
  await page.waitForTimeout(500)
  const images = {}
  for (const [name, spec] of Object.entries(CASES)) {
    const dataUrl = await page.evaluate(
      async ({ spec, w, h }) => {
        const gt = window.__gt
        const base = spec.preset ? gt.presets.find((p) => p.name === spec.preset).build() : gt.defaults()
        const settings = { ...base, width: w, height: h }
        if (spec.effects) settings.effects = spec.effects.map(([kind, over]) => gt.makeEffect(kind, over ?? {}))
        if (spec.hidden) settings.effectsHidden = true
        const img = await gt.renderPixels(gt.gl, settings, w, h, 0)
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        canvas.getContext('2d').putImageData(new ImageData(img.data, w, h), 0, 0)
        return canvas.toDataURL('image/png')
      },
      { spec, w: W, h: H },
    )
    images[name] = Buffer.from(dataUrl.split(',')[1], 'base64')
  }
  await browser.close()
  return { images, errors }
}

const raw = (png) => sharp(png).removeAlpha().raw().toBuffer()
async function meanAbsDiff(a, b) {
  const [A, B] = await Promise.all([raw(a), raw(b)])
  let sum = 0
  for (let i = 0; i < A.length; i++) sum += Math.abs(A[i] - B[i])
  return sum / A.length
}

async function contactSheet(images, file) {
  const names = Object.keys(images)
  const cols = 4
  const cw = 320
  const ch = Math.round((cw * H) / W) + 20
  const tiles = await Promise.all(names.map(async (n) => sharp(images[n]).resize(cw).png().toBuffer()))
  const labels = names.map((n, i) => ({
    input: Buffer.from(`<svg width="${cw}" height="20"><text x="4" y="14" font-family="sans-serif" font-size="12" fill="#fff">${n}</text></svg>`),
    left: (i % cols) * cw,
    top: Math.floor(i / cols) * ch,
  }))
  await sharp({ create: { width: cw * cols, height: ch * Math.ceil(names.length / cols), channels: 3, background: '#222' } })
    .composite([...tiles.map((input, i) => ({ input, left: (i % cols) * cw, top: Math.floor(i / cols) * ch + 20 })), ...labels])
    .png()
    .toFile(file)
}

const { check, finish } = createChecker()
const gpu = await renderAll('webgpu')
const gl = await renderAll('webgl')

if (outDir) {
  for (const [backend, { images }] of [['webgpu', gpu], ['webgl', gl]]) {
    fs.mkdirSync(path.join(outDir, backend), { recursive: true })
    for (const [name, png] of Object.entries(images)) fs.writeFileSync(path.join(outDir, backend, `${name}.png`), png)
    if (wantSheet) await contactSheet(images, path.join(outDir, `sheet-${backend}.png`))
  }
}

// 1. Backend parity. WebGL reads back bottom-up, so this also guards the row flip in export/raster.ts.
for (const name of Object.keys(CASES)) {
  const d = await meanAbsDiff(gpu.images[name], gl.images[name])
  check(`WebGPU = WebGL2: ${name}`, d < 0.5, `mean abs diff ${d.toFixed(3)} / 255`)
}

// 2. Order and repeats matter (WebGPU renders; WebGL2 is already known to match).
const g = gpu.images
const orderDiff = await meanAbsDiff(g['fluted-then-swirl'], g['swirl-then-fluted'])
check('effect order changes the result', orderDiff > 5, `diff ${orderDiff.toFixed(2)}`)
const repeatDiff = await meanAbsDiff(g['one-glow'], g['two-glows'])
check('a repeated effect stacks', repeatDiff > 5, `diff ${repeatDiff.toFixed(2)}`)

// 3. Folding leading coordinate effects into the gradient must agree with running them as passes. 3D warp is
// excluded: as a post-pass it can't see gradient beyond the frame, so it legitimately differs.
for (const kind of ['liquid', 'swirl', 'lens', 'globe']) {
  const d = await meanAbsDiff(g[`fold-${kind}`], g[`post-${kind}`])
  check(`leading ${kind} = post-pass ${kind}`, d < 2, `diff ${d.toFixed(2)}`)
}

// 4. The master switch.
for (const name of ['hidden-stack', 'hidden-folded']) {
  const d = await meanAbsDiff(g[name], g.empty)
  check(`${name} renders like an empty stack`, d < 0.01, `diff ${d.toFixed(3)}`)
}
const shownDiff = await meanAbsDiff(g['shown-stack'], g.empty)
check('the same stack, shown, does change the picture', shownDiff > 5, `diff ${shownDiff.toFixed(2)}`)

check('no console errors (WebGPU)', gpu.errors.length === 0, gpu.errors.slice(0, 2).join(' | '))
check('no console errors (WebGL2)', gl.errors.length === 0, gl.errors.slice(0, 2).join(' | '))
process.exit(finish())
