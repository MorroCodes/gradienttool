/**
 * Render-level checks that need no human eye:
 *   1. WebGPU and WebGL2 produce (almost) identical pixels for a spread of effect stacks.
 *   2. Effect order and repeats actually change the picture.
 *   3. A warp or lens at the top of the stack (folded into the gradient) matches the same effect run as a post-pass.
 *   4. A hidden effect stack renders exactly like an empty one (also when its first effects would have been folded).
 *   5. Animation: a keyframed document at time t equals the same values rendered as a plain static document, frames differ over
 *      time, an animated frost value never leaves the cheap-to-compile range, and an animated frame at 400px and at 1600px
 *      wide agree as well as a still does (animation adds no resolution dependence).
 *   6. Text: both backends agree (including multi-line, right alignment, spacing, blend modes and opacity), empty text changes nothing,
 *      an animated size/spacing/colour frame equals the same values as a still, and text looks the same at 400px and at 1600px wide.
 *   7. The frame renderer behind video and GIF export (one engine, many frames) gives exactly what a one-off render at that
 *      time gives, in any order, with frames that stay intact after later ones are rendered.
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

/**
 * name -> { preset?, effects?: [kind, overrides?][], tracks?, at?, bake? }. No `effects` means "the preset's own stack".
 * `tracks` animate properties (effects are addressed by their index in the stack), `at` is the time to render, and `bake`
 * renders the values at that time as a plain document with no timeline.
 */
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
  'fluted-then-swirl': { effects: [['fluted', { count: 24, strength: 1 }], ['warp2d', { type: 'swirl', amount: 0.3 }]] },
  'swirl-then-fluted': { effects: [['warp2d', { type: 'swirl', amount: 0.3 }], ['fluted', { count: 24, strength: 1 }]] },
  'one-glow': { effects: [['glow', { intensity: 0.8 }]] },
  'two-glows': { effects: [['glow', { intensity: 0.8 }], ['glow', { intensity: 0.8 }]] },
  // A pass-through grain in front makes the warp a post-pass instead of folding it into the gradient.
  'fold-liquid': { effects: [['warp2d', { type: 'liquid' }]] },
  'post-liquid': { effects: [['grain', { amount: 0 }], ['warp2d', { type: 'liquid' }]] },
  'fold-swirl': { effects: [['warp2d', { type: 'swirl', amount: 0.3 }]] },
  'post-swirl': { effects: [['grain', { amount: 0 }], ['warp2d', { type: 'swirl', amount: 0.3 }]] },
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
  // Animation. The keys at t = 0 hold the default document's own values, so 'anim-t0' must equal 'default-doc'.
  'default-doc': {},
  'anim-t0': { tracks: 'MOVE', at: 0 },
  'anim-t2': { tracks: 'MOVE', at: 2 },
  'anim-t2-static': { tracks: 'MOVE', at: 2, bake: true },
  'anim-t4': { tracks: 'MOVE', at: 4 },
  'frost-t0': { effects: [['fluted', { frost: 0.3 }]], tracks: 'FROST', at: 0 },
  'frost-t4': { effects: [['fluted', { frost: 0.3 }]], tracks: 'FROST', at: 4 },
  'frost-none': { effects: [['fluted', { frost: 0 }]] },
  'frost-static-0.6': { effects: [['fluted', { frost: 0.6 }]] },
  // Text. Fonts are bundled (scripts/fonts/fetch.mjs); a missing file would fall back to a system font and still agree across backends.
  text: { effects: [['text', { text: 'Gradient', size: 200 }]] },
  'text-multiline-right': { effects: [['text', { text: 'Two lines\nof type', font: 'Gambetta Italic', align: 'right', size: 120, letterSpacing: 0.08, lineHeight: 1.4, x: 0.92, y: 0.4, hex: '#ffd23f' }]] },
  'text-multiply': { effects: [['text', { text: 'MULTIPLY', font: 'Cabinet Grotesk Black', size: 220, blend: 'multiply', hex: '#ff2a3f', opacity: 0.8 }]] },
  'text-difference': { effects: [['text', { text: 'diff', font: 'Boska Black', size: 300, blend: 'difference', hex: '#ffffff' }]] },
  'text-then-warp': { effects: [['text', { text: 'Warped', size: 260 }], ['warp2d', { type: 'sine', amount: 0.12 }]] },
  'text-offscreen': { effects: [['text', { text: 'Cut off', size: 300, align: 'left', x: 0.8, y: 0.9 }]] },
  'text-empty': { effects: [['text', { text: '' }]] },
  'text-anim-t0': { effects: [['text', { text: 'Move', size: 120 }]], tracks: 'TEXT', at: 0 },
  'text-anim-t2': { effects: [['text', { text: 'Move', size: 120 }]], tracks: 'TEXT', at: 2 },
  'text-anim-t2-static': { effects: [['text', { text: 'Move', size: 120 }]], tracks: 'TEXT', at: 2, bake: true },
}

const TRACKS = {
  MOVE: [
    { owner: 'layer', id: 'blue', field: 'x', keys: [[0, 0.86], [4, 0.2]] },
    { owner: 'layer', id: 'red', field: 'hex', keys: [[0, '#ff2a3f'], [4, '#22ddaa']] },
    { owner: 'effect', index: 0, field: 'phase', keys: [[0, 0], [4, 5]] },
    { owner: 'effect', index: 1, field: 'intensity', keys: [[0, 0.9], [4, 2]] },
  ],
  FROST: [{ owner: 'effect', index: 0, field: 'frost', keys: [[0, 0], [4, 0.6]] }],
  TEXT: [
    { owner: 'effect', index: 0, field: 'size', keys: [[0, 120], [4, 240]] },
    { owner: 'effect', index: 0, field: 'letterSpacing', keys: [[0, 0], [4, 0.3]] },
    { owner: 'effect', index: 0, field: 'x', keys: [[0, 0.3], [4, 0.7]] },
    { owner: 'effect', index: 0, field: 'hex', keys: [[0, '#ffffff'], [4, '#ff2a3f']] },
  ],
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
        let settings = { ...base, width: w, height: h }
        if (spec.effects) settings.effects = spec.effects.map(([kind, over]) => gt.makeEffect(kind, over ?? {}))
        if (spec.hidden) settings.effectsHidden = true
        let time = spec.at ?? 0
        if (spec.tracks) {
          settings.timeline = {
            duration: 10,
            fps: 30,
            tracks: spec.tracks.map((t, i) => ({
              id: `tr${i}`,
              target: { owner: t.owner, id: t.owner === 'layer' ? t.id : settings.effects[t.index].id, field: t.field },
              keys: t.keys.map(([at, value]) => ({ t: at, value, ease: 'linear' })),
            })),
          }
        }
        if (spec.bake) {
          settings = { ...gt.resolveSettings(settings, time), timeline: { ...settings.timeline, tracks: [] } }
          time = 0
        }
        const img = await gt.renderPixels(gt.gl, settings, w, h, time)
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        canvas.getContext('2d').putImageData(new ImageData(img.data, w, h), 0, 0)
        return canvas.toDataURL('image/png')
      },
      { spec: { ...spec, tracks: spec.tracks && TRACKS[spec.tracks] }, w: W, h: H },
    )
    images[name] = Buffer.from(dataUrl.split(',')[1], 'base64')
  }
  await browser.close()
  return { images, errors }
}

/** The same animated document, and its values baked into a still, rendered 400px and 1600px wide on `backend`. */
async function renderResolutionPairs(backend) {
  const browser = await launch(backend)
  const { page } = await openApp(browser, backend, { viewport: { width: 1000, height: 650 } })
  await page.waitForTimeout(500)
  const out = await page.evaluate(
    async ({ tracks }) => {
      const gt = window.__gt
      const animated = { ...gt.defaults(), effects: [gt.makeEffect('warp2d', { amount: 0.2 }), gt.makeEffect('glow')] }
      animated.timeline = {
        duration: 10,
        fps: 30,
        tracks: tracks.map((t, i) => ({
          id: `tr${i}`,
          target: { owner: t.owner, id: t.owner === 'layer' ? t.id : animated.effects[t.index].id, field: t.field },
          keys: t.keys.map(([at, value]) => ({ t: at, value, ease: 'linear' })),
        })),
      }
      const still = { ...gt.resolveSettings(animated, 2), timeline: { ...animated.timeline, tracks: [] } }
      const shoot = async (settings, w, h, time) => {
        const img = await gt.renderPixels(gt.gl, { ...settings, width: w, height: h }, w, h, time)
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        canvas.getContext('2d').putImageData(new ImageData(img.data, w, h), 0, 0)
        return canvas.toDataURL('image/png')
      }
      return { a400: await shoot(animated, 400, 250, 2), a1600: await shoot(animated, 1600, 1000, 2), s400: await shoot(still, 400, 250, 0), s1600: await shoot(still, 1600, 1000, 0) }
    },
    { tracks: TRACKS.MOVE },
  )
  await browser.close()
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Buffer.from(v.split(',')[1], 'base64')]))
}

/** Text at 400px and at 1600px wide: sizes are relative to the artboard height, so the pictures should agree up to resolution. */
async function renderTextResolutionPair(backend) {
  const browser = await launch(backend)
  const { page } = await openApp(browser, backend, { viewport: { width: 1000, height: 650 } })
  await page.waitForTimeout(500)
  const out = await page.evaluate(async () => {
    const gt = window.__gt
    const settings = { ...gt.defaults(), effects: [gt.makeEffect('text', { text: 'Resolution\nindependent', font: 'Satoshi Bold', size: 130, letterSpacing: 0.04, lineHeight: 1.2, hex: '#ffffff' })] }
    const shoot = async (w, h) => {
      const img = await gt.renderPixels(gt.gl, { ...settings, width: w, height: h }, w, h, 0)
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      canvas.getContext('2d').putImageData(new ImageData(img.data, w, h), 0, 0)
      return canvas.toDataURL('image/png')
    }
    return { a400: await shoot(400, 250), a1600: await shoot(1600, 1000) }
  })
  await browser.close()
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Buffer.from(v.split(',')[1], 'base64')]))
}

/** One `FrameRenderer` (what video/GIF export uses) against one-off `renderPixels` calls, frames visited out of order. */
async function renderFrameSequence(backend) {
  const browser = await launch(backend)
  const { page, errors } = await openApp(browser, backend, { viewport: { width: 1000, height: 650 } })
  await page.waitForTimeout(500)
  const out = await page.evaluate(
    async ({ tracks }) => {
      const gt = window.__gt
      const [w, h] = [320, 200]
      const doc = { ...gt.defaults(), width: w, height: h, effects: [gt.makeEffect('warp2d', { amount: 0.2 }), gt.makeEffect('glow')] }
      doc.timeline = {
        duration: 10,
        fps: 30,
        tracks: tracks.map((t, i) => ({
          id: `tr${i}`,
          target: { owner: t.owner, id: t.owner === 'layer' ? t.id : doc.effects[t.index].id, field: t.field },
          keys: t.keys.map(([at, value]) => ({ t: at, value, ease: 'linear' })),
        })),
      }
      const maxDiff = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0)
      const frames = new gt.FrameRenderer(gt.gl, doc, w, h)
      let worst = 0
      const kept = []
      for (const t of [2.5, 0, 4, 1, 2.5]) {
        const got = await frames.frame(t)
        const want = (await gt.renderPixels(gt.gl, doc, w, h, t)).data
        worst = Math.max(worst, maxDiff(got, want))
        kept.push({ got, copy: Uint8ClampedArray.from(got) })
      }
      frames.dispose()
      return {
        worst,
        // every frame still holds what it held when it was returned
        intact: kept.every((k) => maxDiff(k.got, k.copy) === 0),
        sameTimeSame: maxDiff(kept[0].got, kept[4].got),
        differ: maxDiff(kept[1].got, kept[2].got),
        alphaOpaque: kept.every((k) => k.got.every((v, i) => i % 4 !== 3 || v === 255)),
      }
    },
    { tracks: TRACKS.MOVE },
  )
  await browser.close()
  return { ...out, errors }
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

// 5. Animation.
const at0 = await meanAbsDiff(g['anim-t0'], g['default-doc'])
check('animated document at t = 0 equals the plain document', at0 < 0.01, `diff ${at0.toFixed(3)}`)
const moved = await meanAbsDiff(g['anim-t0'], g['anim-t2'])
check('the picture changes as time passes', moved > 3, `diff ${moved.toFixed(2)}`)
const moved2 = await meanAbsDiff(g['anim-t2'], g['anim-t4'])
check('and keeps changing', moved2 > 3, `diff ${moved2.toFixed(2)}`)
for (const [name, imgs] of [['WebGPU', g], ['WebGL2', gl.images]]) {
  const d = await meanAbsDiff(imgs['anim-t2'], imgs['anim-t2-static'])
  check(`${name}: frame at t equals the same values as a still (preview = export)`, d < 0.01, `diff ${d.toFixed(4)}`)
}
const frostFloor = await meanAbsDiff(g['frost-t0'], g['frost-none'])
check('animated frost at 0 looks like no frost (and stays in the cheap shader)', frostFloor < 0.3, `diff ${frostFloor.toFixed(3)}`)
const frostEnd = await meanAbsDiff(g['frost-t4'], g['frost-static-0.6'])
check('animated frost reaches its keyed value', frostEnd < 0.01, `diff ${frostEnd.toFixed(4)}`)
const frostChange = await meanAbsDiff(g['frost-t0'], g['frost-t4'])
check('frost visibly changes over time', frostChange > 0.1, `diff ${frostChange.toFixed(3)}`)

// 6. Text.
const textDiff = await meanAbsDiff(g.text, g.empty)
check('text changes the picture', textDiff > 1, `diff ${textDiff.toFixed(2)}`)
const emptyText = await meanAbsDiff(g['text-empty'], g.empty)
check('empty text changes nothing', emptyText < 0.05, `diff ${emptyText.toFixed(4)}`)
const warpedText = await meanAbsDiff(g['text-then-warp'], g.text)
check('a warp after the text bends it', warpedText > 3, `diff ${warpedText.toFixed(2)}`)
const textMoved = await meanAbsDiff(g['text-anim-t0'], g['text-anim-t2'])
check('animated size, spacing, position and colour change the text over time', textMoved > 2, `diff ${textMoved.toFixed(2)}`)
for (const [name, imgs] of [['WebGPU', g], ['WebGL2', gl.images]]) {
  const d = await meanAbsDiff(imgs['text-anim-t2'], imgs['text-anim-t2-static'])
  check(`${name}: animated text at t equals the same values as a still`, d < 0.01, `diff ${d.toFixed(4)}`)
}
{
  const r = await renderTextResolutionPair('webgpu')
  const down = await sharp(r.a1600).resize(400, 250, { kernel: 'lanczos3' }).png().toBuffer()
  // The browser hints and snaps glyphs to whole pixels, so at 400px the strokes are a little heavier (~5% more ink) and the baseline can
  // sit up to half a pixel off. Blurring ignores that; a text drawn at the wrong size or place would still be far off.
  const soft = (png) => sharp(png).blur(2).png().toBuffer()
  const d = await meanAbsDiff(await soft(r.a400), await soft(down))
  check('text looks the same at 400px and 1600px', d < 2, `diff ${d.toFixed(3)} (gradient alone: ~0.2)`)
}

{
  const r = await renderResolutionPairs('webgpu')
  const down = (big) => sharp(big).resize(400, 250, { kernel: 'lanczos3' }).png().toBuffer()
  const animatedDiff = await meanAbsDiff(r.a400, await down(r.a1600))
  const stillDiff = await meanAbsDiff(r.s400, await down(r.s1600))
  check('an animated frame looks the same at 400px and 1600px (as a still does)', animatedDiff < 2 && Math.abs(animatedDiff - stillDiff) < 0.3, `animated ${animatedDiff.toFixed(3)}, still ${stillDiff.toFixed(3)}`)
}

for (const backend of ['webgpu', 'webgl']) {
  const r = await renderFrameSequence(backend)
  const label = backend === 'webgpu' ? 'WebGPU' : 'WebGL2'
  check(`${label}: a reused frame renderer equals one-off renders, whatever the order`, r.worst === 0, `max diff ${r.worst}`)
  check(`${label}: frames stay intact after later frames are rendered`, r.intact)
  check(`${label}: the same time gives the same frame, different times differ`, r.sameTimeSame === 0 && r.differ > 10, `same ${r.sameTimeSame}, differ ${r.differ}`)
  check(`${label}: frames are opaque with the default background`, r.alphaOpaque)
  check(`${label}: no console errors in the frame renderer run`, r.errors.length === 0, r.errors.slice(0, 2).join(' | '))
}

check('no console errors (WebGPU)', gpu.errors.length === 0, gpu.errors.slice(0, 2).join(' | '))
check('no console errors (WebGL2)', gl.errors.length === 0, gl.errors.slice(0, 2).join(' | '))
process.exit(finish())
