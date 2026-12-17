/**
 * Mobile layout checks. Touch-emulated Chromium (isMobile + hasTouch) at phone and tablet sizes.
 *
 *   node mobile.mjs [webgl|webgpu]
 *
 * The central rule under test: the editing sheet never covers the canvas. `canvasClear` is asserted
 * in every sheet state, with and without a detail pane, at every size. Touch drags go through CDP
 * (`Input.dispatchTouchEvent`) because Playwright's touchscreen only taps. See ../../docs/testing.md.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { createChecker, launch, openApp } from './lib.mjs'

const backend = process.argv[2] === 'webgpu' ? 'webgpu' : 'webgl'
const OUT_DIR = process.env.OUT_DIR ?? fs.mkdtempSync(path.join(os.tmpdir(), 'gradient-mobile-'))
const { check, finish } = createChecker()
const browser = await launch(backend)
const allErrors = []

const PHONE = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }

async function open(width, height, extra = {}) {
  const app = await openApp(browser, backend, { viewport: { width, height }, acceptDownloads: true, contextOptions: { ...PHONE, ...extra } })
  await app.page.waitForSelector('[data-testid=mobile-app]', { timeout: 20_000 })
  await app.page.waitForSelector('[data-testid=artboard] canvas', { timeout: 20_000 })
  await app.page.waitForTimeout(400)
  app.cdp = await app.context.newCDPSession(app.page)
  allErrors.push(app.errors)
  return app
}

const settings = (page) => page.evaluate(() => window.__gt.store.getState().settings)
const snapOf = (page) => page.getByTestId('sheet').getAttribute('data-snap')
const settle = (page, ms = 450) => page.waitForTimeout(ms)

// --- touch helpers (CDP) -------------------------------------------------------------------
const touch = (cdp, type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: i + 1 })) })
const centre = async (locator) => {
  const b = await locator.boundingBox()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

/** One finger down at `from`, moved to `to` in steps, optionally held there, then lifted. */
async function drag(page, cdp, from, to, { steps = 14, beforeRelease } = {}) {
  await touch(cdp, 'touchStart', [from])
  for (let i = 1; i <= steps; i++) {
    await touch(cdp, 'touchMove', [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }])
    await page.waitForTimeout(16)
  }
  if (beforeRelease) await beforeRelease()
  await touch(cdp, 'touchEnd', [])
}

async function pinch(page, cdp, c, from, to, steps = 10) {
  const pts = (d) => [{ x: c.x - d, y: c.y }, { x: c.x + d, y: c.y }]
  await touch(cdp, 'touchStart', pts(from))
  for (let i = 1; i <= steps; i++) {
    await touch(cdp, 'touchMove', pts(from + ((to - from) * i) / steps))
    await page.waitForTimeout(16)
  }
  await touch(cdp, 'touchEnd', [])
}

// --- the layout rule -----------------------------------------------------------------------
const MIN_SHARE = 0.4

/** Everything the "sheet never covers the canvas" rule means, measured from the real DOM. */
async function canvasClear(page, label, mode = 'bottom') {
  const r = await page.evaluate(() => {
    const box = (el) => {
      if (!el) return null
      const b = el.getBoundingClientRect()
      return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }
    }
    const q = (s) => document.querySelector(s)
    const art = box(q('[data-testid=artboard]'))
    const view = box(q('[data-testid=viewport]'))
    const sheet = box(q('[data-testid=sheet]'))
    const bar = box(q('[data-testid=tab-bar]'))
    const handles = [...document.querySelectorAll('[data-testid^=resize-]')].map(box)
    // A 3x3 grid over the artboard: every point must land on the artboard, never on the sheet or tab bar.
    const hits = []
    for (const fx of [0.1, 0.5, 0.9]) {
      for (const fy of [0.1, 0.5, 0.9]) {
        const el = document.elementFromPoint(art.l + art.w * fx, art.t + art.h * fy)
        hits.push({ onArtboard: !!el?.closest('[data-testid=artboard]'), onSheet: !!el?.closest('[data-testid=sheet],[data-testid=tab-bar]') })
      }
    }
    return { art, view, sheet, bar, handles, hits, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, w: innerWidth, h: innerHeight }
  })
  const inside = (b, v, eps = 1) => b.l >= v.l - eps && b.r <= v.r + eps && b.t >= v.t - eps && b.b <= v.b + eps
  const sheetBox = r.sheet
  const ok = []
  ok.push(['artboard is inside the canvas region', inside(r.art, r.view)])
  ok.push(['resize handles are inside the canvas region', r.handles.every((h) => inside(h, r.view))])
  ok.push(['the whole artboard is hit-testable (nothing on top of it)', r.hits.every((h) => h.onArtboard && !h.onSheet)])
  if (mode === 'bottom') {
    ok.push(['sheet starts below the canvas region', sheetBox.t >= r.view.b - 1])
    const share = r.view.h / (r.view.h + sheetBox.h)
    ok.push([`canvas keeps >= 40% of the shared height (${(share * 100).toFixed(1)}%)`, share >= MIN_SHARE - 0.002])
  } else {
    ok.push(['dock starts right of the canvas region', sheetBox.l >= r.view.r - 1])
    const share = r.view.w / (r.view.w + sheetBox.w + (r.bar?.w ?? 0))
    ok.push([`canvas keeps >= 40% of the shared width (${(share * 100).toFixed(1)}%)`, share >= MIN_SHARE - 0.002])
  }
  ok.push(['no page scrolling or overflow', r.scrollW <= r.w && r.scrollH <= r.h])
  const bad = ok.filter(([, v]) => !v).map(([n]) => n)
  check(`canvas is clear: ${label}`, bad.length === 0, bad.join('; ') || `artboard ${Math.round(r.art.w)}x${Math.round(r.art.h)}, sheet ${Math.round(sheetBox.h)}px`)
  return r
}

// =============================================================================================
// 1. Default state at a typical phone
// =============================================================================================
console.log('\n# default state, iPhone-sized (390x844)')
let app = await open(390, 844)
let { page, cdp } = app
check('mobile layout is used', (await page.getByTestId('mobile-app').getAttribute('data-layout')) === 'bottom')
check('the desktop sidebars are not rendered', (await page.getByTestId('sidebar').count()) === 0 && (await page.getByTestId('right-sidebar').count()) === 0)
check('five tabs', (await page.getByRole('tab').count()) === 5)
check('Colors is open by default, sheet at half', (await page.getByRole('tab', { name: 'Colors' }).getAttribute('aria-selected')) === 'true' && (await snapOf(page)) === 'half')
check('colour rows are listed', (await page.getByTestId('m-layer-row').count()) === 3)
check('tab indicators', JSON.stringify(await Promise.all(['colors', 'effects', 'timeline', 'canvas', 'export'].map((t) => page.getByTestId(`tab-summary-${t}`).textContent()))) === JSON.stringify(['3 colours', '3 on', '10 s', '1600×1000', 'PNG 1×']))
check('floating icons: undo, redo, hide interface, more', (await Promise.all(['Undo', 'Redo', 'Hide interface', 'More'].map((n) => page.getByRole('button', { name: n }).count()))).every((c) => c === 1))
check('undo and redo start disabled', (await page.getByRole('button', { name: 'Undo' }).isDisabled()) && (await page.getByRole('button', { name: 'Redo' }).isDisabled()))
await canvasClear(page, 'default state')
await page.screenshot({ path: path.join(OUT_DIR, 'default.png') })

// =============================================================================================
// 2. Tabs and sheet states
// =============================================================================================
console.log('\n# tabs and sheet states')
await page.getByRole('tab', { name: 'Effects' }).tap()
await settle(page)
check('Effects tab lists the stack', (await page.getByTestId('m-effect-row').count()) === 3 && (await page.getByRole('tab', { name: 'Effects' }).getAttribute('aria-selected')) === 'true')
await page.getByRole('tab', { name: 'Canvas' }).tap()
await settle(page)
check('Canvas tab shows size controls', (await page.getByTestId('size-preset').isVisible()) && (await page.getByRole('textbox', { name: 'Width' }).isVisible()))
await page.getByRole('tab', { name: 'Export' }).tap()
await settle(page)
check('Export tab shows the download button', await page.getByTestId('download').isVisible())

await page.getByRole('tab', { name: 'Colors' }).tap()
await settle(page)
await page.getByTestId('sheet-handle').tap()
await settle(page)
check('tapping the handle grows the sheet to tall', (await snapOf(page)) === 'tall')
await canvasClear(page, 'tall sheet')
await page.getByTestId('sheet-handle').tap()
await settle(page)
check('tapping it again returns to half', (await snapOf(page)) === 'half')
await page.getByRole('tab', { name: 'Colors' }).tap()
await settle(page)
check('tapping the open tab collapses the sheet', (await snapOf(page)) === 'closed')
const closed = await canvasClear(page, 'sheet closed')
check('with the sheet closed the canvas gets the whole area', closed.sheet.h === 0 && closed.view.h > 700)
await page.getByRole('tab', { name: 'Colors' }).tap()
await settle(page)
check('tapping it again reopens the sheet', (await snapOf(page)) === 'half')

// =============================================================================================
// 3. Dragging the sheet handle
// =============================================================================================
console.log('\n# sheet handle drag')
{
  const h = await centre(page.getByTestId('sheet-handle'))
  let midHeights = []
  await drag(page, cdp, h, { x: h.x, y: h.y - 170 }, { beforeRelease: async () => midHeights.push((await page.getByTestId('sheet').boundingBox()).height) })
  await settle(page)
  check('the sheet follows the finger while dragging', midHeights[0] > 308 - 1, `height mid-drag ${midHeights[0]}`)
  check('dragging up snaps to tall', (await snapOf(page)) === 'tall')

  const h2 = await centre(page.getByTestId('sheet-handle'))
  let overshoot = 0
  await drag(page, cdp, h2, { x: h2.x, y: h2.y - 600 }, { steps: 8, beforeRelease: async () => (overshoot = (await page.getByTestId('sheet').boundingBox()).height) })
  const clampedState = await page.getByTestId('sheet').boundingBox()
  await settle(page)
  check('pulling far past the limit cannot make the sheet taller than the cap', overshoot <= Math.floor(((844 - 64) * 60) / 100) + 1, `height ${overshoot}`)
  void clampedState

  // Mid-drag at the limit the canvas still has its share.
  await page.getByTestId('sheet-handle').tap()
  await settle(page)
  const h3 = await centre(page.getByTestId('sheet-handle'))
  await drag(page, cdp, h3, { x: h3.x, y: h3.y + 250 })
  await settle(page)
  check('dragging down far collapses the sheet', (await snapOf(page)) === 'closed')
  await page.getByRole('tab', { name: 'Colors' }).tap()
  await settle(page)
  await canvasClear(page, 'after dragging back open')
}

// =============================================================================================
// 4. Detail panes
// =============================================================================================
console.log('\n# colour detail pane')
{
  const layerIds = (await settings(page)).layers.map((l) => l.id)
  await page.getByTestId('m-layer-row').first().getByTestId('row-open').tap()
  await settle(page)
  const header = page.getByTestId('pane-header').last()
  const displayed = (await settings(page)).layers.at(-1) // the top row is the last stored layer
  check('tapping a row opens its detail with a back arrow', (await page.getByTestId('pane-back').count()) === 1 && (await header.textContent()).toLowerCase().includes(displayed.hex.toLowerCase()))
  check('the detail shows that colour\'s sliders', (await page.getByRole('slider', { name: 'Feather' }).isVisible()) && (await page.getByRole('slider', { name: 'Opacity' }).isVisible()))
  await canvasClear(page, 'colour detail at half')
  await page.getByRole('slider', { name: 'Position X' }).focus()
  const before = (await settings(page)).layers.find((l) => l.id === displayed.id).x
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  const after = (await settings(page)).layers.find((l) => l.id === displayed.id).x
  check('a slider in the detail edits that colour', after > before, `${before} -> ${after}`)
  // The colour picker expands inside the sheet; a floating popover would cover the gradient being edited.
  await page.getByRole('button', { name: 'Colour colour' }).tap()
  await settle(page, 300)
  const picker = page.getByTestId('inline-color-picker')
  const pb = await picker.boundingBox()
  const sb = await page.getByTestId('sheet').boundingBox()
  check('the colour picker opens inside the sheet', (await picker.isVisible()) && pb.y >= sb.y && pb.y + pb.height <= sb.y + sb.height + 1, `picker ${Math.round(pb.y)}-${Math.round(pb.y + pb.height)}, sheet ${Math.round(sb.y)}-${Math.round(sb.y + sb.height)}`)
  check('opening the picker keeps its swatch reachable (it is not scrolled under the header)', await page.getByRole('button', { name: 'Colour colour' }).evaluate((el) => {
    const r = el.getBoundingClientRect()
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el
  }))
  check('no popover floats over the canvas', (await page.locator('[data-slot=popover-content]').count()) === 0)
  await canvasClear(page, 'colour picker open')
  const hexBefore = (await settings(page)).layers.find((l) => l.id === displayed.id).hex
  const sat = await page.locator('.react-colorful__saturation').boundingBox()
  await drag(page, cdp, { x: sat.x + sat.width * 0.8, y: sat.y + sat.height * 0.2 }, { x: sat.x + sat.width * 0.2, y: sat.y + sat.height * 0.8 }, { steps: 8 })
  check('dragging in the picker with a finger changes the colour', (await settings(page)).layers.find((l) => l.id === displayed.id).hex !== hexBefore)
  await settle(page, 500) // a tap right after a scripted touch drag is swallowed by Chromium
  await page.getByRole('button', { name: 'Colour colour' }).tap()
  check('tapping the swatch again folds the picker away', (await page.getByTestId('inline-color-picker').count()) === 0)
  await page.getByTestId('sheet-handle').tap()
  await settle(page)
  await canvasClear(page, 'colour detail at tall')
  await page.getByRole('button', { name: 'Back' }).tap()
  await settle(page)
  check('the back arrow returns to the overview', (await page.getByTestId('pane').count()) === 0 && (await page.getByTestId('m-layer-row').count()) === 3)
  void layerIds

  // Tapping a colour handle on the canvas switches an open detail pane to that colour.
  await page.getByTestId('m-layer-row').first().getByTestId('row-open').tap()
  await settle(page)
  const other = (await settings(page)).layers[0]
  await page.getByRole('button', { name: `Move colour ${other.hex}` }).tap()
  await settle(page)
  check('tapping another colour handle switches the open pane', (await page.getByTestId('pane-header').last().textContent()).toLowerCase().includes(other.hex.toLowerCase()))
  await page.getByRole('button', { name: 'Back' }).tap()
  await settle(page)
  check('the selected colour row is highlighted in the overview', (await page.locator('[data-testid=m-layer-row][data-selected=true]').count()) === 1)

  // Duplicate, delete, add, undo.
  await page.getByTestId('add-colour').tap()
  await settle(page)
  check('Add colour opens the new colour', (await settings(page)).layers.length === 4 && (await page.getByTestId('pane').count()) === 1)
  check('the Colors indicator counts it', (await page.getByTestId('tab-summary-colors').textContent()) === '4 colours')
  await page.getByRole('button', { name: 'Undo' }).tap()
  await settle(page)
  check('undoing the new colour closes the pane that showed it', (await settings(page)).layers.length === 3 && (await page.getByTestId('pane').count()) === 0)
  await page.getByRole('button', { name: 'Redo' }).tap()
  await page.getByRole('button', { name: 'Back' }).tap().catch(() => {})
  await page.getByRole('button', { name: 'Undo' }).tap()
  await settle(page)

  await page.getByTestId('m-layer-row').first().getByTestId('row-open').tap()
  await settle(page)
  await page.getByRole('button', { name: 'Delete colour' }).tap()
  await settle(page)
  check('deleting from the detail goes back and removes the colour', (await settings(page)).layers.length === 2 && (await page.getByTestId('pane').count()) === 0)
  await page.getByRole('button', { name: 'Undo' }).tap()
  await settle(page)
  check('undo brings it back', (await settings(page)).layers.length === 3)
}

console.log('\n# effects: detail, add flow, toggles')
{
  await page.getByRole('tab', { name: 'Effects' }).tap()
  await settle(page)
  await page.getByTestId('m-effect-row').nth(1).getByTestId('row-open').tap()
  await settle(page)
  check('tapping an effect opens its sliders', (await page.getByRole('slider', { name: 'Intensity' }).isVisible()) && (await page.getByTestId('pane-header').last().textContent()).includes('Glow'))
  await canvasClear(page, 'effect detail')
  await page.getByRole('button', { name: 'Back' }).tap()
  await settle(page)

  // Hide / show all effects.
  const toggle = page.getByTestId('toggle-effects')
  const stack0 = JSON.stringify((await settings(page)).effects)
  const bb = await toggle.boundingBox()
  check('the effects sheet has a hide-all toggle with a comfortable touch target', bb.width >= 40 && bb.height >= 40, `${Math.round(bb.width)}x${Math.round(bb.height)}`)
  await toggle.tap()
  await settle(page, 300)
  check('tapping it hides every effect and leaves them untouched', (await settings(page)).effectsHidden === true && JSON.stringify((await settings(page)).effects) === stack0)
  check('the Effects tab says "hidden"', (await page.getByTestId('tab-summary-effects').textContent()) === 'hidden')
  check('the sheet explains it', await page.getByTestId('effects-hidden-notice').isVisible())
  await canvasClear(page, 'effects hidden')
  await page.getByTestId('m-effect-row').nth(1).getByTestId('row-open').tap()
  await settle(page)
  check('an open effect warns that nothing will show', await page.getByTestId('pane').getByTestId('effects-hidden-notice').isVisible())
  await page.getByRole('button', { name: 'Back' }).tap()
  await settle(page)
  await page.getByTestId('effects-hidden-notice').getByRole('button', { name: 'Show' }).tap()
  check('the notice\'s Show button brings them back', (await settings(page)).effectsHidden === false && (await page.getByTestId('tab-summary-effects').textContent()) === '3 on')
  await toggle.tap()
  await page.getByRole('button', { name: 'Undo' }).tap()
  check('undo from the floating icon reverts the toggle', (await settings(page)).effectsHidden === false)
  await toggle.tap()
  await settle(page, 300)
  await page.getByTestId('add-effect').tap()
  await settle(page)
  await page.getByRole('button', { name: 'Vignette' }).tap()
  await settle(page)
  check('adding an effect while hidden shows them again', (await settings(page)).effectsHidden === false)
  await page.getByRole('button', { name: /^Delete Vignette/ }).tap()
  await settle(page)

  await page.getByTestId('add-effect').tap()
  await settle(page)
  check('Add effect lists every effect kind', (await page.getByTestId('effect-kinds').locator('button').count()) === 12)
  await canvasClear(page, 'add-effect pane')
  await page.getByRole('button', { name: 'Lens distortion' }).tap()
  await settle(page)
  const lens = (await settings(page)).effects.at(-1)
  check('picking one adds it and opens its controls', lens.kind === 'lens' && (await page.getByRole('slider', { name: 'Distortion' }).isVisible()))
  await page.getByRole('button', { name: 'Back' }).tap()
  await settle(page)
  check('the new effect is in the list and counted', (await page.getByTestId('m-effect-row').count()) === 4 && (await page.getByTestId('tab-summary-effects').textContent()) === '4 on')

  await page.getByRole('switch', { name: 'Enable Lens distortion' }).tap()
  check('the row switch disables an effect', (await settings(page)).effects.at(-1).enabled === false && (await page.getByTestId('tab-summary-effects').textContent()) === '3/4 on')
  await page.getByRole('button', { name: 'Undo' }).tap()
  check('undo from the floating icon reverts it', (await settings(page)).effects.at(-1).enabled === true)
  await page.getByRole('button', { name: 'Redo' }).tap()
  check('redo re-applies it', (await settings(page)).effects.at(-1).enabled === false)

  await page.getByTestId('m-effect-row').last().getByTestId('row-open').tap()
  await settle(page)
  await page.getByRole('button', { name: 'Duplicate Lens distortion 1' }).or(page.getByRole('button', { name: 'Duplicate Lens distortion' })).first().tap()
  check('duplicating from the detail adds another', (await settings(page)).effects.filter((e) => e.kind === 'lens').length === 2)
  await page.getByRole('button', { name: /^Delete Lens distortion/ }).first().tap()
  await settle(page)
  await page.getByRole('button', { name: 'Undo' }).tap()
  await page.getByRole('button', { name: 'Undo' }).tap()
  await page.getByRole('button', { name: 'Undo' }).tap()
  await page.getByRole('button', { name: 'Undo' }).tap()
  await settle(page)
  check('undoing past the additions leaves the original stack', JSON.stringify((await settings(page)).effects.map((e) => e.kind)) === JSON.stringify(['warp2d', 'glow', 'grain']))
}

// =============================================================================================
// 5. Touch drag-to-reorder (CDP touch events)
// =============================================================================================
console.log('\n# touch reorder')
{
  await page.getByRole('tab', { name: 'Colors' }).tap()
  await settle(page)
  const ids0 = (await settings(page)).layers.map((l) => l.id)
  const grips = page.getByTestId('m-layer-row').getByTestId('row-grip')
  const g0 = await centre(grips.nth(0))
  const g2 = await centre(grips.nth(2))
  await drag(page, cdp, g0, { x: g0.x, y: g2.y + 30 })
  await settle(page, 300)
  const ids1 = (await settings(page)).layers.map((l) => l.id)
  const movedTop = ids0.at(-1)
  check('dragging the top colour to the bottom with a finger reorders the layers', JSON.stringify(ids1) === JSON.stringify([movedTop, ...ids0.filter((i) => i !== movedTop)]), `${ids0} -> ${ids1}`)
  check('the list on screen matches the new order', JSON.stringify(await page.getByTestId('m-layer-row').locator('span.font-mono').evaluateAll((els) => els.map((e) => e.textContent.toLowerCase()).filter((t) => t.startsWith('#')))) === JSON.stringify((await settings(page)).layers.map((l) => l.hex.toLowerCase()).reverse()))

  // A short wiggle that does not reach a neighbour changes nothing.
  const g1 = await centre(grips.nth(1))
  await drag(page, cdp, g1, { x: g1.x, y: g1.y + 8 })
  check('a tiny drag changes nothing', JSON.stringify((await settings(page)).layers.map((l) => l.id)) === JSON.stringify(ids1))

  // Moving a row up.
  const ids2 = ids1.slice()
  const gl = await centre(grips.nth(2))
  const gt = await centre(grips.nth(0))
  await drag(page, cdp, gl, { x: gl.x, y: gt.y - 20 })
  await settle(page, 300)
  const ids3 = (await settings(page)).layers.map((l) => l.id)
  check('dragging the bottom colour to the top moves it up', JSON.stringify(ids3) === JSON.stringify([...ids2.slice(1), ids2[0]]), `${ids2} -> ${ids3}`)

  // Keyboard parity with the desktop list.
  await grips.nth(0).focus()
  const kb0 = (await settings(page)).layers.map((l) => l.id)
  await page.keyboard.press('ArrowDown')
  const kb1 = (await settings(page)).layers.map((l) => l.id)
  check('arrow keys on the grip reorder too', kb1[kb1.length - 2] === kb0.at(-1), `${kb0} -> ${kb1}`)

  await page.getByRole('tab', { name: 'Effects' }).tap()
  await settle(page)
  const snapBefore = await snapOf(page)
  const egrips = page.getByTestId('m-effect-row').getByTestId('row-grip')
  const e0 = await centre(egrips.nth(0))
  const e2 = await centre(egrips.nth(2))
  await drag(page, cdp, e0, { x: e0.x, y: e2.y + 30 })
  await settle(page, 300)
  check('dragging an effect with a finger reorders the stack', JSON.stringify((await settings(page)).effects.map((e) => e.kind)) === JSON.stringify(['glow', 'grain', 'warp2d']), JSON.stringify((await settings(page)).effects.map((e) => e.kind)))
  check('the sheet did not change size while dragging a row', (await snapOf(page)) === snapBefore)
}

// =============================================================================================
// 6. Canvas: pinch, pan, double tap
// =============================================================================================
console.log('\n# canvas gestures')
{
  await page.getByRole('tab', { name: 'Effects' }).tap() // collapse so the gesture area is big
  await settle(page)
  const art = () => page.getByTestId('artboard').boundingBox()
  const a0 = await art()
  const view = await page.getByTestId('viewport').boundingBox()
  const c = { x: view.x + view.width / 2, y: view.y + view.height / 2 }
  await pinch(page, cdp, c, 30, 110)
  const a1 = await art()
  check('pinching out zooms the artboard', a1.width > a0.width * 2, `${Math.round(a0.width)} -> ${Math.round(a1.width)}`)
  await pinch(page, cdp, c, 110, 40)
  const a2 = await art()
  check('pinching in zooms back out', a2.width < a1.width * 0.6)
  await pinch(page, cdp, c, 30, 110)
  const before = await art()
  await drag(page, cdp, c, { x: c.x + 60, y: c.y + 20 })
  const panned = await art()
  check('one finger pans a zoomed canvas', Math.abs(panned.x - before.x - 60) < 3 && Math.abs(panned.y - before.y - 20) < 3, `dx ${Math.round(panned.x - before.x)}, dy ${Math.round(panned.y - before.y)}`)
  await page.touchscreen.tap(c.x, c.y)
  await page.waitForTimeout(90)
  await page.touchscreen.tap(c.x, c.y)
  await settle(page, 200)
  const reset = await art()
  check('double tap fits the artboard again', Math.abs(reset.width - a0.width) < 2 && Math.abs(reset.x - a0.x) < 2, `${Math.round(reset.width)} vs ${Math.round(a0.width)}`)
  const sizeBefore = await settings(page)
  await drag(page, cdp, c, { x: c.x + 50, y: c.y })
  check('a one-finger drag on a fitted canvas does nothing', Math.abs((await art()).x - a0.x) < 1 && JSON.stringify(await settings(page)) === JSON.stringify(sizeBefore))
  check('no zoom buttons on touch', (await page.getByRole('button', { name: 'Zoom in' }).count()) === 0)

  // Resize the artboard by dragging a corner handle with a finger.
  const handle = await centre(page.getByTestId('resize-se'))
  const w0 = (await settings(page)).width
  await drag(page, cdp, handle, { x: handle.x - 40, y: handle.y }, { steps: 8 })
  await settle(page, 300)
  check('a corner handle resizes the canvas by touch', (await settings(page)).width < w0, `${w0} -> ${(await settings(page)).width}`)
  await page.getByRole('button', { name: 'Undo' }).tap()
}

// =============================================================================================
// 7. Hide interface
// =============================================================================================
console.log('\n# hide interface')
{
  await page.getByRole('tab', { name: 'Colors' }).tap()
  await settle(page)
  const artShown = await page.getByTestId('artboard').boundingBox()
  await page.getByRole('button', { name: 'Hide interface' }).tap()
  await settle(page)
  check('hiding removes the tab bar and sheet', (await page.getByTestId('tab-bar').count()) === 0 && (await page.getByTestId('sheet').boundingBox()).height === 0)
  check('hiding removes the colour handles and resize corners', (await page.getByTestId('color-handle').count()) === 0 && (await page.locator('[data-testid^=resize-]').count()) === 0)
  check('only "Show interface" is left floating', (await page.getByTestId('floating-controls').getByRole('button').count()) === 1 && (await page.getByRole('button', { name: 'Show interface' }).count()) === 1)
  const artHidden = await page.getByTestId('artboard').boundingBox()
  const viewHidden = await page.getByTestId('viewport').boundingBox()
  // The 1600x1000 artboard is width-limited on a portrait phone, so it can only grow a little; what changes is that it is
  // centred on the whole screen and the canvas region is no longer shared with anything.
  check('the canvas region takes the whole screen and the artboard is centred in it', viewHidden.height >= 844 - 1 && artHidden.width >= artShown.width && Math.abs(artHidden.y + artHidden.height / 2 - (viewHidden.y + viewHidden.height / 2)) < 2, `${Math.round(artShown.width)}x${Math.round(artShown.height)} -> ${Math.round(artHidden.width)}x${Math.round(artHidden.height)} in ${Math.round(viewHidden.height)}px`)
  await page.screenshot({ path: path.join(OUT_DIR, 'hidden.png') })
  await page.getByRole('button', { name: 'Show interface' }).tap()
  await settle(page)
  check('showing restores everything', (await page.getByTestId('tab-bar').count()) === 1 && (await page.getByTestId('color-handle').count()) === 3 && (await page.locator('[data-testid^=resize-]').count()) === 8)
  await canvasClear(page, 'after showing the interface again')
}

// =============================================================================================
// 8. The "more" drawer
// =============================================================================================
console.log('\n# more drawer')
{
  await page.getByRole('button', { name: 'More' }).tap()
  await settle(page, 600)
  const drawer = page.getByTestId('menu-drawer')
  const box = await drawer.boundingBox()
  check('the drawer opens from the right', await drawer.isVisible() && box.x + box.width >= 389)
  check('it is capped at 75% of the width so the gradient stays visible', box.width <= 390 * 0.75 + 1, `${Math.round(box.width)}px`)
  const art = await page.getByTestId('artboard').boundingBox()
  check('part of the artboard stays visible beside it', box.x - art.x > 60, `${Math.round(box.x - art.x)}px visible`)
  await page.screenshot({ path: path.join(OUT_DIR, 'menu.png') })

  const colours0 = (await settings(page)).layers.map((l) => l.hex).join()
  await page.getByTestId('menu-presets').getByRole('button', { name: 'Aurora Glass' }).tap()
  await settle(page)
  const afterPreset = await settings(page)
  check('a preset applies and keeps the drawer open', afterPreset.layers.map((l) => l.hex).join() !== colours0 && (await drawer.isVisible()))
  check('a preset keeps the canvas size', afterPreset.width === 1600 && afterPreset.height === 1000)
  await page.getByTestId('menu-randomise').tap()
  await settle(page, 200)
  check('randomise changes the colours', (await settings(page)).layers.map((l) => l.hex).join() !== afterPreset.layers.map((l) => l.hex).join())

  const switchEl = page.getByRole('switch', { name: 'Show canvas handles' })
  await switchEl.tap()
  check('the handles switch hides the canvas handles', (await page.getByTestId('color-handle').count()) === 0)
  await switchEl.tap()

  // Preview quality select inside the drawer.
  await page.getByRole('combobox', { name: 'Preview quality' }).tap()
  await page.getByRole('option', { name: 'Medium' }).tap()
  await settle(page, 200)
  check('preview quality can be changed', (await page.evaluate(() => window.__gt.store.getState().prefs.quality)) === 'medium')
  check('the backend badge is shown', (await page.getByTestId('backend-badge').textContent()).length > 1)

  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('menu-save').tap()])
  const file = path.join(OUT_DIR, 'settings.json')
  await dl.saveAs(file)
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
  check('Save settings downloads the document as JSON', dl.suggestedFilename() === 'gradient-settings.json' && saved.version === 2)
  await page.waitForSelector('[data-testid=menu-drawer]', { state: 'detached', timeout: 3000 }).then(
    () => check('and closes the drawer', true),
    () => check('and closes the drawer', false),
  )

  await page.getByRole('button', { name: 'More' }).tap()
  await settle(page, 600)
  const custom = { ...saved, background: { ...saved.background, hex: '#123456' } }
  await page.getByTestId('json-file-input').setInputFiles({ name: 'mine.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(custom)) })
  await settle(page, 500)
  check('Load settings applies the file', (await settings(page)).background.hex.toLowerCase() === '#123456')

  await page.getByRole('button', { name: 'More' }).tap()
  await settle(page, 600)
  await page.getByTestId('menu-reset').tap()
  await settle(page, 500)
  const reset = await settings(page)
  check('Reset restores the default document', reset.layers.length === 3 && reset.background.hex.toLowerCase() !== '#123456' && (await page.getByTestId('menu-drawer').count()) === 0)

  await page.getByRole('button', { name: 'More' }).tap()
  await settle(page, 600)
  await page.getByRole('button', { name: 'Close menu' }).tap()
  await settle(page, 500)
  check('the close button dismisses the drawer', (await page.getByTestId('menu-drawer').count()) === 0)
  await page.getByRole('button', { name: 'More' }).tap()
  await settle(page, 600)
  await page.keyboard.press('Escape')
  await settle(page, 500)
  check('Escape dismisses it too', (await page.getByTestId('menu-drawer').count()) === 0)
  await page.getByRole('button', { name: 'Undo' }).tap()
}

// =============================================================================================
// 8b. Animation: the Timeline tab, the clock, the scrub strip, keyframes
// =============================================================================================
console.log('\n# animation')
{
  const timeline = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__gt.store.getState().settings.timeline)))
  const playhead = () => page.evaluate(() => window.__gt.playback.getState().playhead)
  const resetAnimation = () =>
    page.evaluate(() => {
      const gt = window.__gt
      gt.store.getState().replaceSettings(gt.defaults())
      gt.playback.setState({ playhead: 0, playing: false, selectedKey: null })
    })
  const openTab = async (name) => {
    await page.getByRole('tab', { name }).tap()
    await settle(page, 350)
    if ((await snapOf(page)) === 'closed') {
      await page.getByRole('tab', { name }).tap()
      await settle(page, 350)
    }
  }
  await resetAnimation()
  await openTab('Colors')

  check('the Timeline tab shows how long the animation is', (await page.getByTestId('tab-summary-timeline').textContent()) === '10 s')
  check('there is no scrub strip while nothing is animated', (await page.getByTestId('scrub-strip').count()) === 0)
  await openTab('Timeline')
  check('the Timeline tab explains how to start', await page.getByTestId('m-timeline-hint').isVisible())
  await canvasClear(page, 'timeline tab, nothing animated')

  // The clock, in a colour's pane
  await openTab('Colors')
  await page.getByTestId('m-layer-row').nth(2).getByTestId('row-open').tap()
  await settle(page)
  const clock = page.getByRole('button', { name: 'Animate Position X' })
  const cb = await clock.boundingBox()
  check('the clock is a full-size touch target', cb.width >= 40 && cb.height >= 40, `${Math.round(cb.width)}x${Math.round(cb.height)}`)
  await clock.tap()
  await settle(page, 300)
  let tl = await timeline()
  check('tapping the clock animates the property', tl.tracks.length === 1 && tl.tracks[0].target.field === 'x' && (await clock.getAttribute('aria-pressed')) === 'true')
  check('the scrub strip appears, and the tab counts the animated properties', (await page.getByTestId('scrub-strip').isVisible()) && (await page.getByTestId('tab-summary-timeline').textContent()) === '1 · 10 s')
  await canvasClear(page, 'scrub strip with a colour pane')

  // Scrubbing the strip by touch
  const sb = await page.getByTestId('m-scrubber').boundingBox()
  const my = sb.y + sb.height / 2
  await drag(page, cdp, { x: sb.x + 14, y: my }, { x: sb.x + sb.width / 2, y: my })
  await settle(page, 300)
  check('dragging along the strip moves the playhead (to the middle: 5 s)', Math.abs((await playhead()) - 5) < 0.15, `playhead ${await playhead()}`)
  check('the strip shows the time', (await page.getByTestId('m-time').textContent()) === '0:05.0')

  // A keyframe by changing the value
  const xv = page.getByRole('textbox', { name: 'Position X value' })
  await xv.fill('20')
  await xv.press('Enter')
  await settle(page, 300)
  tl = await timeline()
  check('changing the value adds a keyframe at the playhead', tl.tracks[0].keys.length === 2 && tl.tracks[0].keys[1].t === 5 && tl.tracks[0].keys[1].value === 0.2)
  check('the strip marks where the keyframes are', (await page.getByTestId('m-tick').count()) === 2)

  // The Timeline tab
  await openTab('Timeline')
  check('the track is listed with a diamond per keyframe', (await page.getByTestId('m-track').count()) === 1 && (await page.getByTestId('m-lane').locator('[data-testid=keyframe]').count()) === 2)
  await canvasClear(page, 'timeline tab with the strip')
  {
    const snapBtn = page.getByTestId('snap-toggle')
    const sbox = await snapBtn.boundingBox()
    check('the Timeline tab has a snap toggle with a full-size touch target', sbox.width >= 40 && sbox.height >= 40 && (await snapBtn.getAttribute('aria-pressed')) === 'true')
    await snapBtn.tap()
    check('it turns snapping off, and back on', (await snapBtn.getAttribute('aria-pressed')) === 'false' && (await page.evaluate(() => window.__gt.store.getState().prefs.snap.enabled)) === false)
    await snapBtn.tap()
    check('snapping is back on', (await page.evaluate(() => window.__gt.store.getState().prefs.snap.enabled)) === true)
  }
  {
    const group = page.getByTestId('m-track-group').first()
    check('a group title shows grey copies of its keyframes', (await group.getByTestId('group-key').count()) === 2)
    await group.getByTestId('m-group-toggle').tap()
    await settle(page, 250)
    check('folding the group hides its cards but keeps the title and keyframes', (await page.getByTestId('m-track').count()) === 0 && (await group.getByTestId('group-key').count()) === 2 && (await group.getByTestId('m-group-toggle').getAttribute('aria-expanded')) === 'false')
    await group.getByTestId('m-group-toggle').tap()
    await settle(page, 250)
    check('unfolding brings the card back', (await page.getByTestId('m-track').count()) === 1)
  }
  {
    const lane = await page.getByTestId('m-lane').boundingBox()
    const y = lane.y + lane.height / 2
    await drag(page, cdp, { x: lane.x + lane.width * 0.3, y }, { x: lane.x + lane.width * 0.75, y })
    await settle(page, 300)
    const want = ((lane.width * 0.75 - 10) / (lane.width - 20)) * 10
    check('dragging along a lane scrubs too', Math.abs((await playhead()) - want) < 0.4, `playhead ${await playhead()}, expected ~${want.toFixed(2)}`)
  }

  // A keyframe's pane
  await page.getByTestId('m-lane').locator('[data-testid=keyframe]').nth(1).tap()
  await settle(page)
  check('tapping a diamond opens its pane and moves the playhead there', (await page.getByTestId('pane').count()) === 1 && (await page.getByTestId('ease-options').isVisible()) && (await playhead()) === 5)
  await canvasClear(page, 'keyframe pane with the strip')
  const labels = (await page.getByTestId('ease-options').locator('button').allInnerTexts()).map((t) => t.trim())
  check('the seven easings are offered', labels.join('|') === 'Linear|Ease in|Ease out|Ease in-out|Circ|Bounce|Elastic', labels.join('|'))
  const boxes = await page.getByTestId('ease-options').locator('button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))
  check('each easing is a comfortable touch target', boxes.every((h) => h >= 40))
  await page.getByTestId('ease-options').getByRole('button', { name: 'Bounce' }).tap()
  await settle(page, 250)
  check('picking one stores it and marks it', (await timeline()).tracks[0].keys[1].ease === 'bounce' && (await page.getByTestId('ease-options').locator('[data-ease=bounce]').getAttribute('aria-pressed')) === 'true')
  await page.getByRole('button', { name: 'One frame later' }).tap()
  await settle(page, 300)
  check('the pane stays open and follows the keyframe when its time changes', (await page.getByTestId('pane').count()) === 1 && (await timeline()).tracks[0].keys[1].t === 5.033, JSON.stringify((await timeline()).tracks[0].keys.map((k) => k.t)))
  await page.getByTestId('m-key-delete').tap()
  await settle(page, 300)
  check('deleting the keyframe closes its pane', (await page.getByTestId('pane').count()) === 0 && (await timeline()).tracks[0].keys.length === 1)

  // Add a key at the playhead, then drag its diamond by touch
  await page.getByRole('button', { name: /Add a keyframe for Position X/ }).tap()
  await settle(page, 300)
  tl = await timeline()
  check('the plus button adds a keyframe at the playhead', tl.tracks[0].keys.length === 2)
  {
    const lane = await page.getByTestId('m-lane').boundingBox()
    const pps = (lane.width - 20) / 10
    const before = (await timeline()).tracks[0].keys[1].t
    const d = await centre(page.getByTestId('m-lane').locator('[data-testid=keyframe]').nth(1))
    await drag(page, cdp, d, { x: d.x - pps * 2, y: d.y }, { steps: 10 })
    await settle(page, 500)
    const after = (await timeline()).tracks[0].keys.map((k) => k.t)
    check('dragging a diamond by touch moves the keyframe', after.length === 2 && Math.abs(after[1] - (before - 2)) < 0.1, `${before} -> ${after.join(', ')}`)
  }

  // A key added after picking an easing starts with it
  await page.getByTestId('m-lane').locator('[data-testid=keyframe]').nth(1).tap()
  await settle(page)
  await page.getByTestId('ease-options').getByRole('button', { name: 'Bounce' }).tap()
  await page.getByRole('button', { name: 'Back' }).tap()
  await settle(page, 300)
  await page.evaluate(() => window.__gt.playback.setState({ playhead: 9 }))
  await page.getByRole('button', { name: /Add a keyframe for Position X/ }).tap()
  await settle(page, 300)
  {
    const keys = (await timeline()).tracks[0].keys
    check('a keyframe added after picking an easing starts with that easing', keys.length === 3 && keys[2].t === 9 && keys[2].ease === 'bounce', JSON.stringify(keys.map((k) => [k.t, k.ease])))
  }

  // Play
  await page.evaluate(() => window.__gt.playback.setState({ playhead: 0 }))
  await page.getByTestId('m-play').tap()
  await page.waitForTimeout(800)
  const t1 = await playhead()
  check('Play moves the playhead with the clock', t1 > 0.4, `playhead ${t1}`)
  await page.getByTestId('m-play').tap()
  const held = await playhead()
  await page.waitForTimeout(300)
  check('and Pause stops it', (await playhead()) === held && (await page.getByTestId('m-play').getAttribute('aria-label')) === 'Play')

  // Clock off, from the Timeline tab
  await page.getByRole('button', { name: 'Stop animating Position X' }).tap()
  await settle(page, 400)
  check('turning the clock off removes the track and the strip', (await timeline()).tracks.length === 0 && (await page.getByTestId('scrub-strip').count()) === 0 && (await page.getByTestId('m-timeline-hint').isVisible()))
  await canvasClear(page, 'after the last animation is removed')

  // Duration and frame rate live in the Canvas tab
  await openTab('Canvas')
  check('the Canvas tab has the animation settings', (await page.getByTestId('animation-panel').isVisible()) && (await page.getByRole('textbox', { name: 'Duration value' }).inputValue()) === '10')
  await resetAnimation()
  await openTab('Colors')
}

// =============================================================================================
// 9. Export from the Export tab
// =============================================================================================
console.log('\n# export')
{
  await page.getByRole('tab', { name: 'Export' }).tap()
  await settle(page)
  check('the Export indicator follows the settings', (await page.getByTestId('tab-summary-export').textContent()) === 'PNG 1×')
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.getByTestId('download').tap()])
  const file = path.join(OUT_DIR, 'mobile-export.png')
  await dl.saveAs(file)
  const meta = await sharp(file).metadata()
  check('a real PNG downloads at the document size', meta.format === 'png' && meta.width === 1600 && meta.height === 1000, `${meta.format} ${meta.width}x${meta.height}`)
  await page.getByRole('button', { name: '2×' }).first().tap().catch(() => {})
  check('changing the scale updates the Export indicator', (await page.getByTestId('tab-summary-export').textContent()) === 'PNG 2×')
  await page.getByRole('tab', { name: 'Canvas' }).tap()
  await settle(page)
  await canvasClear(page, 'canvas tab')
  await page.getByRole('tab', { name: 'Export' }).tap()
  await settle(page)
  await canvasClear(page, 'export tab (tall content, scrolls inside the sheet)')
  const scrolls = await page.getByTestId('pane-root').evaluate((el) => el.scrollHeight > el.clientHeight)
  check('long content scrolls inside the sheet instead of growing it', scrolls)
}

console.log('\n# video and GIF export')
{
  await page.evaluate(() => {
    const gt = window.__gt
    const st = gt.store.getState()
    st.replaceSettings(gt.defaults())
    st.setSize(240, 150)
    st.setDuration(2)
    gt.playback.setState({ playhead: 0, playing: false, selectedKey: null })
  })
  const showExport = async () => {
    const tab = page.getByRole('tab', { name: 'Export' })
    if ((await tab.getAttribute('aria-selected')) === 'true' && (await snapOf(page)) !== 'closed') return
    await tab.tap()
    await settle(page)
    if ((await snapOf(page)) === 'closed') {
      await tab.tap()
      await settle(page)
    }
  }
  await showExport()
  await page.getByTestId('motion-panel').scrollIntoViewIfNeeded()
  check('the Export tab has a Video & GIF section', await page.getByTestId('motion-panel').isVisible())
  check('with nothing animated it says so and cannot download', (await page.getByTestId('motion-problem').isVisible()) && (await page.getByTestId('motion-download').isDisabled()))
  await canvasClear(page, 'export tab with the Video & GIF section')

  await page.evaluate(() => {
    const gt = window.__gt
    const st = gt.store.getState()
    st.armProperty({ owner: 'layer', id: 'blue', field: 'x' }, { label: 'Position X', range: { min: -0.25, max: 1.25, step: 0.005 } })
    gt.playback.setState({ playhead: 2 })
    st.patchLayer('blue', { x: 0.1 })
    gt.playback.setState({ playhead: 0 })
  })
  await settle(page)
  await page.getByRole('button', { name: 'Animation format GIF' }).tap()
  await page.getByRole('button', { name: 'GIF size 1×' }).tap()
  await page.getByTestId('motion-download').scrollIntoViewIfNeeded()
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.getByTestId('motion-download').tap()])
  const file = path.join(OUT_DIR, 'mobile-export.gif')
  await dl.saveAs(file)
  const gm = await sharp(file, { animated: true }).metadata()
  check('a real animated GIF downloads from the phone UI', gm.format === 'gif' && gm.pages === 30 && gm.width === 240 && gm.pageHeight === 150 && gm.loop === 0, `${gm.format} ${gm.width}x${gm.pageHeight} pages ${gm.pages}`)

  // The export belongs to the app, not to the panel: leaving the tab doesn't orphan or stop it.
  await page.evaluate(() => {
    const st = window.__gt.store.getState()
    st.setDuration(30)
    st.setFps(30)
  })
  await page.getByRole('button', { name: 'Animation format MP4' }).tap()
  await page.getByTestId('motion-download').tap()
  await page.getByTestId('motion-progress').waitFor({ timeout: 20_000 })
  await canvasClear(page, 'export tab while exporting')
  await page.getByRole('tab', { name: 'Colors' }).tap()
  await settle(page, 1000)
  await showExport()
  const frameOf = async () => Number(/frame (\d+)/.exec(await page.getByTestId('motion-status').innerText())?.[1] ?? 0)
  const f1 = await frameOf()
  await settle(page, 1500)
  const f2 = await frameOf()
  check('switching tabs does not stop the export', (await page.getByTestId('motion-progress').isVisible()) && f2 > f1 && f1 > 0, `frame ${f1} -> ${f2}`)
  await page.getByTestId('motion-cancel').scrollIntoViewIfNeeded()
  await page.getByTestId('motion-cancel').tap()
  await page.getByTestId('motion-download').waitFor({ timeout: 20_000 })
  check('Cancel works on a phone too', (await page.getByTestId('motion-progress').count()) === 0)
  await page.evaluate(() => window.__gt.store.getState().replaceSettings(window.__gt.defaults()))
}

// =============================================================================================
// 10. On-screen keyboard (emulated by shrinking the viewport while a field has focus)
// =============================================================================================
console.log('\n# on-screen keyboard')
{
  await page.getByRole('tab', { name: 'Colors' }).tap()
  await settle(page)
  await page.getByTestId('m-layer-row').first().getByTestId('row-open').tap()
  await settle(page)
  await page.getByLabel('Colour hex value').tap()
  await page.setViewportSize({ width: 390, height: 520 })
  await settle(page, 600)
  check('the tab bar steps aside while typing', (await page.getByTestId('tab-bar').count()) === 0)
  await canvasClear(page, 'keyboard open (visible height 520)')
  check('the focused field is still on screen', await page.getByLabel('Colour hex value').evaluate((el) => {
    const r = el.getBoundingClientRect()
    return r.top >= 0 && r.bottom <= innerHeight
  }))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.keyboard.press('Escape').catch(() => {})
  await page.evaluate(() => document.activeElement?.blur())
  await settle(page, 600)
  check('everything returns when the keyboard closes', (await page.getByTestId('tab-bar').count()) === 1)
  await canvasClear(page, 'keyboard closed again')
}

await app.context.close()

// =============================================================================================
// 11. The rule at other screen sizes
// =============================================================================================
for (const [w, h] of [[360, 640], [768, 1024], [320, 568]]) {
  console.log(`\n# ${w}x${h}`)
  app = await open(w, h)
  page = app.page
  check(`bottom layout at ${w}px`, (await page.getByTestId('mobile-app').getAttribute('data-layout')) === 'bottom')
  for (const tab of ['Colors', 'Effects', 'Canvas', 'Export']) {
    await page.getByRole('tab', { name: tab }).tap()
    await settle(page, 350)
    if ((await snapOf(page)) === 'closed') {
      await page.getByRole('tab', { name: tab }).tap()
      await settle(page, 350)
    }
    await canvasClear(page, `${w}x${h} ${tab} half`)
    await page.getByTestId('sheet-handle').tap()
    await settle(page, 350)
    await canvasClear(page, `${w}x${h} ${tab} tall`)
    if (tab === 'Colors' || tab === 'Effects') {
      const row = tab === 'Colors' ? page.getByTestId('m-layer-row') : page.getByTestId('m-effect-row')
      await row.first().getByTestId('row-open').tap()
      await settle(page, 350)
      await canvasClear(page, `${w}x${h} ${tab} detail, tall`)
      await page.getByRole('button', { name: 'Back' }).tap()
      await settle(page, 300)
    }
    await page.getByTestId('sheet-handle').tap()
    await settle(page, 300)
  }
  await page.screenshot({ path: path.join(OUT_DIR, `size-${w}x${h}.png`) })
  await app.context.close()
}

// =============================================================================================
// 11b. The rule with the scrub strip, in every sheet state, at every size
// =============================================================================================
for (const [w, h] of [[390, 844], [360, 640], [768, 1024], [320, 568]]) {
  console.log(`\n# ${w}x${h}, with something animated`)
  app = await open(w, h)
  page = app.page
  await page.evaluate(() => {
    const gt = window.__gt
    const st = gt.store.getState()
    st.armProperty({ owner: 'layer', id: 'blue', field: 'x' }, { label: 'Position X' })
    gt.playback.setState({ playhead: 2 })
    st.patchLayer('blue', { x: 0.3 })
    gt.playback.setState({ playhead: 0, selectedKey: null })
  })
  await settle(page, 400)
  check(`the scrub strip is there at ${w}x${h}`, await page.getByTestId('scrub-strip').isVisible())
  for (const tab of ['Colors', 'Effects', 'Timeline', 'Canvas', 'Export']) {
    await page.getByRole('tab', { name: tab }).tap()
    await settle(page, 350)
    if ((await snapOf(page)) === 'closed') {
      await page.getByRole('tab', { name: tab }).tap()
      await settle(page, 350)
    }
    await canvasClear(page, `${w}x${h} strip, ${tab} half`)
    await page.getByTestId('sheet-handle').tap()
    await settle(page, 350)
    await canvasClear(page, `${w}x${h} strip, ${tab} tall`)
    if (tab === 'Timeline') {
      await page.getByTestId('m-lane').locator('[data-testid=keyframe]').first().tap()
      await settle(page, 350)
      await canvasClear(page, `${w}x${h} strip, keyframe pane, tall`)
      await page.getByRole('button', { name: 'Back' }).tap()
      await settle(page, 300)
    }
    await page.getByTestId('sheet-handle').tap()
    await settle(page, 300)
  }
  await page.getByRole('tab', { name: 'Timeline' }).tap()
  await settle(page, 350)
  if ((await snapOf(page)) !== 'closed') {
    await page.getByRole('tab', { name: 'Timeline' }).tap()
    await settle(page, 350)
  }
  const closedWithStrip = await canvasClear(page, `${w}x${h} strip, sheet closed`)
  check(`the strip stays with the sheet closed at ${w}x${h}`, closedWithStrip.sheet.h === 0 && (await page.getByTestId('scrub-strip').isVisible()))
  await page.screenshot({ path: path.join(OUT_DIR, `strip-${w}x${h}.png`) })
  await app.context.close()
}

// =============================================================================================
// 12. Landscape phone: the sheet docks to the side
// =============================================================================================
console.log('\n# landscape phone (844x390)')
app = await open(844, 390)
page = app.page
cdp = app.cdp
check('side layout on a landscape phone', (await page.getByTestId('mobile-app').getAttribute('data-layout')) === 'side')
check('the tab bar becomes a vertical rail', (await page.getByTestId('tab-bar').getAttribute('aria-orientation')) === 'vertical')
{
  const rail = await page.getByTestId('tab-bar').boundingBox()
  const tabs = await Promise.all(['colors', 'effects', 'timeline', 'canvas', 'export'].map((t) => page.getByTestId(`tab-${t}`).boundingBox()))
  check('all five tabs fit on screen', tabs.every((b) => b.y >= 0 && b.y + b.height <= 390) && rail.width <= 70)
}
await canvasClear(page, 'landscape, Colors', 'side')
await page.getByTestId('m-layer-row').first().getByTestId('row-open').tap()
await settle(page)
await canvasClear(page, 'landscape, colour detail', 'side')
await page.getByRole('button', { name: 'Back' }).tap()
for (const tab of ['Effects', 'Canvas', 'Export']) {
  await page.getByRole('tab', { name: tab }).tap()
  await settle(page, 350)
  await canvasClear(page, `landscape, ${tab}`, 'side')
}
await page.getByRole('tab', { name: 'Export' }).tap()
await settle(page, 350)
check('tapping the open tab closes the dock', (await page.getByTestId('sheet').boundingBox()).width === 0)
const full = await canvasClear(page, 'landscape, dock closed', 'side')
check('with the dock closed the canvas takes the rest of the width', full.view.w > 844 * 0.8)
await page.getByRole('tab', { name: 'Colors' }).tap()
await settle(page, 350)
{
  // Touch reorder works in the dock too.
  const ids0 = (await settings(page)).layers.map((l) => l.id)
  const grips = page.getByTestId('m-layer-row').getByTestId('row-grip')
  const g0 = await centre(grips.nth(0))
  const g2 = await centre(grips.nth(2))
  await drag(page, app.cdp, g0, { x: g0.x, y: g2.y + 20 })
  await settle(page, 300)
  check('touch reorder works in the side dock', (await settings(page)).layers[0].id === ids0.at(-1))
}
{
  // With something animated the strip sits under the canvas, and the dock still stays beside it.
  await page.evaluate(() => {
    const gt = window.__gt
    gt.store.getState().armProperty({ owner: 'layer', id: 'blue', field: 'x' }, { label: 'Position X' })
  })
  await settle(page, 350)
  check('landscape: the strip sits under the canvas, not under the dock', await page.getByTestId('scrub-strip').isVisible())
  {
    const strip = await page.getByTestId('scrub-strip').boundingBox()
    const dock = await page.getByTestId('sheet').boundingBox()
    check('landscape: the strip ends where the dock begins', strip.x + strip.width <= dock.x + 1, `${Math.round(strip.x + strip.width)} <= ${Math.round(dock.x)}`)
  }
  await canvasClear(page, 'landscape, with the strip', 'side')
  await page.getByRole('tab', { name: 'Timeline' }).tap()
  await settle(page, 350)
  await canvasClear(page, 'landscape, Timeline tab', 'side')
  await page.evaluate(() => window.__gt.store.getState().replaceSettings(window.__gt.defaults()))
}
await page.screenshot({ path: path.join(OUT_DIR, 'landscape.png') })
await app.context.close()

// =============================================================================================
// 13. Desktop is untouched, and narrow desktop windows get the sheet too
// =============================================================================================
console.log('\n# desktop and narrow windows')
{
  const d = await openApp(browser, backend, { viewport: { width: 1440, height: 900 } })
  allErrors.push(d.errors)
  check('a desktop window keeps the sidebars', (await d.page.getByTestId('sidebar').count()) === 1 && (await d.page.getByTestId('mobile-app').count()) === 0)
  await d.context.close()
  const e = await openApp(browser, backend, { viewport: { width: 1024, height: 768 } })
  allErrors.push(e.errors)
  check('1024px is still the desktop layout', (await e.page.getByTestId('sidebar').count()) === 1)
  await e.context.close()
  const n = await openApp(browser, backend, { viewport: { width: 900, height: 700 } })
  allErrors.push(n.errors)
  await n.page.waitForSelector('[data-testid=mobile-app]', { timeout: 20_000 })
  check('a narrow desktop window (mouse) gets the bottom sheet layout', (await n.page.getByTestId('mobile-app').getAttribute('data-layout')) === 'bottom')
  await n.page.waitForSelector('[data-testid=artboard] canvas')
  await canvasClear(n.page, 'narrow desktop window')
  const rowBtn = n.page.getByTestId('m-layer-row').first().getByTestId('row-open')
  await rowBtn.click()
  check('it works with a mouse too', (await n.page.getByTestId('pane').count()) === 1)
  await n.context.close()
}

check('no console errors', allErrors.flat().length === 0, allErrors.flat().slice(0, 2).join(' | '))
console.log(`\nScreenshots and downloads in ${OUT_DIR}`)
await browser.close()
process.exit(finish())
