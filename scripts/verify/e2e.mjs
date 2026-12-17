/**
 * UI end-to-end checks against a running dev server.
 *   node e2e.mjs [webgl|webgpu]      (default webgl)
 * Exports are real downloads, decoded with sharp. See ../../docs/testing.md.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { createChecker, launch, openApp } from './lib.mjs'

const backend = process.argv[2] ?? 'webgl'
const outDir = process.env.OUT_DIR ?? path.join(os.tmpdir(), 'gradienttool-e2e')
fs.mkdirSync(outDir, { recursive: true })

const { check, finish } = createChecker()
const browser = await launch(backend)
const { page, errors } = await openApp(browser, backend, { acceptDownloads: true })
await page.waitForTimeout(1500)

const settings = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__gt.store.getState().settings)))
const kinds = async () => (await settings()).effects.map((e) => e.kind)
const addEffect = async (label) => {
  await page.getByTestId('add-effect').click()
  await page.getByTestId('add-effect-dialog').getByRole('button', { name: new RegExp(`^${label}`) }).click()
}
const fluted = async () => (await settings()).effects.find((e) => e.kind === 'fluted')
const toggleColors = async () => {
  await page.getByRole('button', { name: 'Colors', exact: true }).click()
  await page.waitForTimeout(350)
}

// --- the service worker is production-only: in dev it would serve stale modules and confuse every later check
check('no service worker is registered by the dev server', (await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)) === 0)

// --- layout
check('sidebar visible', await page.getByTestId('sidebar').isVisible())
check('artboard visible', await page.getByTestId('artboard').isVisible())
check('three default colour rows', (await page.getByTestId('layer-row').count()) === 3)
const badge = await page.getByTestId('backend-badge').innerText()
check('backend badge matches', badge.toLowerCase().startsWith(backend === 'webgpu' ? 'webgpu' : 'webgl'), badge)
const canvasBox = await page.getByTestId('canvas-panel').boundingBox()
const exportBox = await page.getByTestId('export-sidebar').boundingBox()
check('export panel is on the right', exportBox.x > 1000)
check('canvas settings sit above export on the right', canvasBox.x > 1000 && canvasBox.y < exportBox.y)

// --- section titles carry the same icons as the phone's tab bar, to the left of the text
const titleIcon = (heading) => page.locator(heading).first().evaluate((el) => (el.querySelector('svg')?.getAttribute('class') ?? '').match(/lucide-[a-z-]+/)?.[0] + (el.querySelector('svg')?.compareDocumentPosition(el.lastChild) & Node.DOCUMENT_POSITION_FOLLOWING ? ' before-text' : ''))
for (const [heading, icon] of [
  ['[data-testid="section-colors"] [data-slot="accordion-trigger"] > span', 'palette'],
  ['[data-testid="effects-panel"] h2', 'sparkles'],
  ['[data-testid="canvas-panel"] h2', 'frame'],
  ['[data-testid="animation-panel"] h2', 'clock'],
  ['[data-testid="export-sidebar"] h2', 'download'],
]) check(`the ${icon} icon sits left of its section title`, (await titleIcon(heading)) === `lucide-${icon} before-text`, heading)

// --- pointer cursors: clickable things show a pointer, drag affordances keep their own cursor
const cursorOf = (locator) => locator.first().evaluate((el) => getComputedStyle(el).cursor)
check('buttons show a pointer', (await cursorOf(page.getByTestId('add-effect'))) === 'pointer')
check('select triggers show a pointer', (await cursorOf(page.locator('[data-slot="select-trigger"]'))) === 'pointer')
check('checkboxes show a pointer', (await cursorOf(page.getByRole('checkbox', { name: 'Enable Warp 2D' }))) === 'pointer')
check('toggle-group items show a pointer', (await cursorOf(page.locator('[data-slot="toggle-group-item"]'))) === 'pointer')
check('sliders: pointer on the track, grab on the thumb', (await cursorOf(page.locator('[data-slot="slider-track"]'))) === 'pointer' && (await cursorOf(page.locator('[data-slot="slider-thumb"]'))) === 'grab')
check('drag grips keep their grab cursor', (await cursorOf(page.getByTestId('effect-grip'))) === 'grab')
check('a disabled button does not show a pointer', (await cursorOf(page.locator('button:disabled'))) !== 'pointer')
await page.locator('[data-slot="select-trigger"]').first().click()
await page.getByRole('option').first().waitFor()
check('select options show a pointer', (await cursorOf(page.getByRole('option'))) === 'pointer')
await page.keyboard.press('Escape')
await page.getByRole('option').first().waitFor({ state: 'hidden' })

// --- effect stack: add, edit, undo
check('default effect stack', JSON.stringify(await kinds()) === JSON.stringify(['warp2d', 'glow', 'grain']))
await page.getByTestId('add-effect').click()
const addDialog = page.getByRole('dialog', { name: 'Add effect' })
await addDialog.waitFor()
check('add effect opens a modal, not a menu', (await addDialog.isVisible()) && (await page.getByRole('menu').count()) === 0)
const kindTiles = addDialog.getByTestId('add-effect-kinds').locator('button')
check('the modal lists every effect kind, each with an icon and a short description', (await kindTiles.count()) === 11 && (await addDialog.getByTestId('add-effect-kinds').locator('button svg').count()) === 11 && (await kindTiles.evaluateAll((els) => els.every((el) => el.textContent.length > 20))))
await page.keyboard.press('Escape')
await addDialog.waitFor({ state: 'hidden' })
check('Escape closes the modal and adds nothing', (await kinds()).length === 3)
await addEffect('Fluted glass')
await page.getByRole('dialog').waitFor({ state: 'hidden' })
await page.waitForTimeout(300)
let s = await settings()
check('add effect appends it, enabled', s.effects.at(-1).kind === 'fluted' && s.effects.at(-1).enabled === true)
check('new effect card opens', await page.getByRole('slider', { name: 'Flutes' }).isVisible())

await page.getByRole('slider', { name: 'Flutes' }).focus()
await page.keyboard.press('ArrowRight')
await page.keyboard.press('ArrowRight')
check('slider changes setting via keyboard', (await fluted()).count === 30, `count=${(await fluted()).count}`)

const box = page.getByLabel('Flutes value')
await box.fill('50')
await box.press('Enter')
check('numeric input commits value', (await fluted()).count === 50)

await page.getByRole('button', { name: 'Undo' }).click()
check('undo reverts last change', (await fluted()).count !== 50)
await page.getByRole('button', { name: 'Redo' }).click()
check('redo re-applies', (await fluted()).count === 50)
await page.keyboard.press('Control+z')
check('ctrl+z shortcut', (await fluted()).count !== 50)

// --- effect stack: duplicate, repeat, reorder, toggle, delete
await page.getByRole('button', { name: 'Duplicate Fluted glass' }).click()
check('duplicate effect', JSON.stringify(await kinds()) === JSON.stringify(['warp2d', 'glow', 'grain', 'fluted', 'fluted']))
check('repeated effects are numbered', (await page.getByRole('button', { name: 'Delete Fluted glass 2' }).count()) === 1)
await addEffect('Glow')
check('the same effect can be added again', (await kinds()).filter((k) => k === 'glow').length === 2)

// Collapse Colors so the first effect cards are on screen: a drag across a scrolling container is flaky
// and can leave the browser stuck in a drag session that breaks later steps.
await toggleColors()
const cards = page.getByTestId('effect-card')
await cards.nth(2).getByTestId('effect-grip').dragTo(cards.nth(0), { targetPosition: { x: 40, y: 4 } })
check('drag and drop moves an effect to the top', (await kinds())[0] === 'grain', JSON.stringify(await kinds()))

await cards.nth(0).getByTestId('effect-grip').focus()
await page.keyboard.press('ArrowDown')
check('arrow keys reorder effects', JSON.stringify((await kinds()).slice(0, 2)) === JSON.stringify(['warp2d', 'grain']), JSON.stringify(await kinds()))

await page.getByRole('checkbox', { name: 'Enable Grain' }).click()
check('effect checkbox disables it', (await settings()).effects.find((e) => e.kind === 'grain').enabled === false)
await page.getByRole('button', { name: 'Delete Grain' }).click()
check('delete effect', !(await kinds()).includes('grain'))
await page.keyboard.press('Control+z')
check('undo brings a deleted effect back', (await kinds()).includes('grain'))

// --- lens distortion
await addEffect('Lens distortion')
await page.waitForTimeout(300)
check('lens distortion can be added', (await kinds()).at(-1) === 'lens' && (await settings()).effects.at(-1).amount === 0.5)
const lensAmount = page.getByRole('slider', { name: 'Distortion' })
check('lens panel shows its sliders', (await lensAmount.isVisible()) && (await page.getByRole('slider', { name: 'Zoom' }).isVisible()) && (await page.getByRole('slider', { name: 'Centre X' }).isVisible()))
check('lens repeats the background by default', (await settings()).effects.at(-1).repeat === true)
await page.getByRole('checkbox', { name: 'Repeat background' }).click()
check('repeat background can be switched off for a globe', (await settings()).effects.at(-1).repeat === false)
await lensAmount.focus()
await page.keyboard.press('Home')
check('lens distortion goes negative (pincushion)', (await settings()).effects.at(-1).amount === -1)
await page.getByRole('button', { name: 'Delete Lens distortion' }).click()
check('lens can be removed', !(await kinds()).includes('lens'))

// --- hide / show all effects
// A cheap picture of what the real store would export right now (the same path as the export button).
const picture = () =>
  page.evaluate(async () => {
    const gt = window.__gt
    const img = await gt.renderPixels(gt.gl, { ...gt.store.getState().settings, width: 240, height: 150 }, 240, 150, 0)
    return Array.from(img.data)
  })
const meanDiff = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length
const stackBefore = JSON.stringify((await settings()).effects)
const shown = await picture()
const toggle = page.getByTestId('toggle-effects')
check('the effects header has a hide-all toggle', (await toggle.getAttribute('aria-label')) === 'Hide all effects' && (await toggle.getAttribute('aria-pressed')) === 'false')
await toggle.click()
await page.waitForTimeout(250)
check('hiding sets the master switch and flips the label', (await settings()).effectsHidden === true && (await toggle.getAttribute('aria-label')) === 'Show all effects' && (await toggle.getAttribute('aria-pressed')) === 'true')
check('hiding leaves every effect exactly as it was', JSON.stringify((await settings()).effects) === stackBefore)
check('a notice explains that effects are hidden', await page.getByTestId('effects-hidden-notice').isVisible())
const hiddenPic = await picture()
check('the picture changes when effects are hidden (export path)', meanDiff(shown, hiddenPic) > 1, `diff ${meanDiff(shown, hiddenPic).toFixed(2)}`)
await page.keyboard.press('Control+z')
check('undo shows the effects again', (await settings()).effectsHidden === false && (await toggle.getAttribute('aria-pressed')) === 'false')
check('and the picture is back', meanDiff(shown, await picture()) < 0.01)
await page.keyboard.press('Control+Shift+z')
check('redo hides them again', (await settings()).effectsHidden === true)
await page.getByTestId('effects-hidden-notice').getByRole('button', { name: 'Show' }).click()
check('the notice has a Show button', (await settings()).effectsHidden === false && (await page.getByTestId('effects-hidden-notice').count()) === 0)
await toggle.click()
await addEffect('Vignette')
await page.waitForTimeout(250)
check('adding an effect while hidden shows the stack again', (await settings()).effectsHidden === false && (await kinds()).at(-1) === 'vignette')
await page.getByRole('button', { name: 'Delete Vignette' }).click()

// --- animation: clocks, keyframes, the timeline
const resetDoc = () =>
  page.evaluate(() => {
    const gt = window.__gt
    gt.store.getState().replaceSettings(gt.defaults())
    gt.store.getState().selectLayer('blue')
    gt.playback.setState({ playhead: 0, playing: false, selectedKey: null, timelineCollapsed: false, timelineZoom: 1 })
  })
const timeline = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__gt.store.getState().settings.timeline)))
const playhead = () => page.evaluate(() => window.__gt.playback.getState().playhead)
const goTo = (t) => page.evaluate((t) => window.__gt.playback.setState({ playhead: t }), t)
const pictureAt = (t) =>
  page.evaluate(async (t) => {
    const gt = window.__gt
    const img = await gt.renderPixels(gt.gl, { ...gt.store.getState().settings, width: 240, height: 150 }, 240, 150, t)
    return Array.from(img.data)
  }, t)
const handleLeft = () => page.getByTestId('color-handle').evaluateAll((els) => els.map((el) => [el.getAttribute('aria-label'), el.parentElement.style.left]))

await resetDoc()
await page.waitForTimeout(300)
const colorsWereOpen = await page.getByTestId('layer-row').first().isVisible()
if (!colorsWereOpen) await toggleColors()
await page.waitForTimeout(300)

check('a timeline sits under the canvas, with a hint while nothing is animated', (await page.getByTestId('timeline').isVisible()) && (await page.getByTestId('timeline-hint').isVisible()))
check('there is nothing to play yet', await page.getByTestId('play-toggle').isDisabled())
check('the animation settings start at 10 s and 30 fps', (await timeline()).duration === 10 && (await timeline()).fps === 30 && (await page.getByLabel('Duration value').inputValue()) === '10')
check('shape and blend have no clock, numbers and colours do', (await page.getByRole('button', { name: /^Animate (Shape|Blend)/ }).count()) === 0 && (await page.getByRole('button', { name: 'Animate Position X' }).count()) === 1 && (await page.getByRole('button', { name: 'Animate Colour' }).count()) === 1)

// the canvas keeps its share
{
  const ws = await page.getByTestId('workspace').boundingBox()
  const tlb = await page.getByTestId('timeline').boundingBox()
  const art = await page.getByTestId('artboard').boundingBox()
  check('the timeline never covers the canvas: it takes space from it', ws.y + ws.height <= tlb.y + 1 && art.y + art.height <= tlb.y + 1 && ws.height / (ws.height + tlb.height) >= 0.4, `canvas share ${(ws.height / (ws.height + tlb.height)).toFixed(2)}`)
}

// the clock
await page.getByRole('button', { name: 'Animate Position X' }).click()
await page.waitForTimeout(200)
let tl = await timeline()
check('the clock puts the property on the timeline: one key at the playhead, holding the value', tl.tracks.length === 1 && tl.tracks[0].target.field === 'x' && tl.tracks[0].label === 'Position X' && tl.tracks[0].keys.length === 1 && tl.tracks[0].keys[0].t === 0 && tl.tracks[0].keys[0].value === 0.86)
check('its row shows up, the hint is gone and play is possible', (await page.getByTestId('track-row').count()) === 1 && (await page.getByTestId('timeline-hint').count()) === 0 && (await page.getByTestId('play-toggle').isEnabled()))
check('the clock reports it is on, with a dot for the key at the playhead', (await page.getByRole('button', { name: 'Animate Position X' }).getAttribute('aria-pressed')) === 'true' && (await page.getByTestId('animate-key-here').count()) === 1)
check('the new key is selected and its inspector is shown', (await page.getByTestId('key-inspector').isVisible()) && (await page.getByLabel('Keyframe value').inputValue()) === '0.86')

// scrollbars: the timeline and the right sidebar use the same component as the left sidebar, and its bars follow the content
const thumbStyle = (testId) => page.getByTestId(testId).locator('[data-slot="scroll-area-thumb"]').first().evaluate((el) => { const cs = getComputedStyle(el); return `${cs.backgroundColor}|${cs.borderRadius}|${Math.min(el.offsetWidth, el.offsetHeight)}` })
const sidebarThumb = await thumbStyle('sidebar')
check('the right sidebar scrolls with the same scrollbar as the left one', (await thumbStyle('right-sidebar')) === sidebarThumb && (await page.getByTestId('right-sidebar').evaluate((el) => { const v = el.querySelector('[data-slot="scroll-area-viewport"]'); return !!v && v.offsetWidth === v.clientWidth })), sidebarThumb)
check('the timeline has no scrollbar while it fits', (await page.getByTestId('timeline').locator('[data-slot="scroll-area-scrollbar"]').count()) === 0)
await page.evaluate(() => window.__gt.playback.setState({ timelineZoom: 8 }))
await page.getByTestId('timeline').locator('[data-slot="scroll-area-scrollbar"][data-orientation="horizontal"]').waitFor({ timeout: 3000 }).catch(() => {})
const tlBar = page.getByTestId('timeline').locator('[data-slot="scroll-area-scrollbar"][data-orientation="horizontal"]')
check('zooming in grows the content and the timeline gets a horizontal scrollbar', (await tlBar.count()) === 1)
const alpha = (css) => Number(css.match(/\/\s*([\d.]+)\)/)?.[1] ?? 1)
const barLook = await tlBar.evaluate((el) => ({ track: getComputedStyle(el).backgroundColor, thumb: getComputedStyle(el.querySelector('[data-slot="scroll-area-thumb"]')).backgroundColor, h: el.getBoundingClientRect().height }))
check('the timeline bar is more visible than the sidebars: a track, a brighter thumb, a bit thicker', alpha(barLook.track) > 0 && alpha(barLook.thumb) >= 0.4 && alpha(barLook.thumb) > alpha(sidebarThumb.split('|')[0]) && barLook.h >= 12, JSON.stringify(barLook))
check('the timeline content (playhead, ruler, keys) stays under the bar: the scroller is its own stacking context', (await page.getByTestId('timeline-scroller').evaluate((el) => getComputedStyle(el).isolation)) === 'isolate')

await page.evaluate(() => window.__gt.playback.setState({ timelineZoom: 1 }))
await page.waitForTimeout(300)
check('zooming back out removes it', (await page.getByTestId('timeline').locator('[data-slot="scroll-area-scrollbar"]').count()) === 0)

// scrub, edit: a keyframe
const rulerBox = await page.getByTestId('ruler').boundingBox()
await page.mouse.click(rulerBox.x + rulerBox.width * 0.5, rulerBox.y + 12)
check('clicking the ruler moves the playhead (to 5 s of 10)', Math.abs((await playhead()) - 5) < 0.04, `playhead ${await playhead()}`)
check('the playhead time is shown', (await page.getByTestId('time-readout').innerText()).replace(/\s+/g, '').startsWith('0:05.00'))
const xBox = page.getByLabel('Position X value')
await xBox.fill('20')
await xBox.press('Enter')
await page.waitForTimeout(300)
tl = await timeline()
s = await settings()
check('changing an animated slider adds a keyframe at the playhead', tl.tracks[0].keys.length === 2 && tl.tracks[0].keys[1].t === 5 && tl.tracks[0].keys[1].value === 0.2, JSON.stringify(tl.tracks[0].keys))
check('and leaves the static value alone', s.layers.find((l) => l.id === 'blue').x === 0.86)
check('the new key is selected', (await page.getByLabel('Keyframe time').inputValue()) === '5')
check('keyframes are drawn as diamonds on the track', (await page.getByTestId('keyframe').count()) === 2)

// values follow the playhead, in the control and on the canvas
await goTo(0)
await page.waitForTimeout(150)
check('at 0 s the slider shows the first key', (await xBox.inputValue()) === '86')
await goTo(2.5)
await page.waitForTimeout(150)
check('half way (linear) it shows the middle value', (await xBox.inputValue()) === '53', await xBox.inputValue())
const lefts = Object.fromEntries((await handleLeft()).map(([label, left]) => [label.replace('Move colour ', ''), left]))
check('the colour handle on the canvas follows the animation', parseFloat(lefts['#2f52ff']) > 52 && parseFloat(lefts['#2f52ff']) < 54, JSON.stringify(lefts))
const p0 = await pictureAt(0)
const p5 = await pictureAt(5)
check('the picture (export path) at 0 s and at 5 s differ', meanDiff(p0, p5) > 1, `diff ${meanDiff(p0, p5).toFixed(2)}`)
check('and a still taken at the playhead is the frame the preview shows', meanDiff(await pictureAt(2.5), await page.evaluate(async () => {
  const gt = window.__gt
  const img = await gt.renderPixels(gt.gl, { ...gt.resolveSettings(gt.store.getState().settings, 2.5), timeline: { duration: 10, fps: 30, tracks: [] }, width: 240, height: 150 }, 240, 150, 0)
  return Array.from(img.data)
})) < 0.01)

// easing
await goTo(5)
await page.getByTestId('keyframe').nth(0).click()
check('clicking a keyframe selects it and moves the playhead there', (await page.getByLabel('Keyframe time').inputValue()) === '0' && (await playhead()) === 0)
await page.getByTestId('key-ease').click()
await page.getByRole('option', { name: 'Elastic' }).waitFor()
const easingNames = await page.getByRole('option').allInnerTexts()
check('the easings are linear, ease in, ease out, ease in-out, circ, bounce and elastic', easingNames.map((n) => n.trim()).join('|') === 'Linear|Ease in|Ease out|Ease in-out|Circ|Bounce|Elastic', easingNames.join('|'))
await page.getByRole('option', { name: 'Elastic' }).click()
await page.waitForTimeout(200)
check('the easing is stored on the key', (await timeline()).tracks[0].keys[0].ease === 'elastic')
await goTo(2.5)
await page.waitForTimeout(150)
check('and changes the picture in between: elastic overshoots where linear was at 53', Number(await xBox.inputValue()) < 40, await xBox.inputValue())
await page.getByTestId('key-ease').click()
await page.getByRole('option', { name: 'Linear' }).click()
await page.waitForTimeout(150)
check('linear gives the middle of the two', (await xBox.inputValue()) === '53')

// retime, add, move, delete
const timeBox = page.getByLabel('Keyframe time')
await page.getByTestId('keyframe').nth(1).click()
await timeBox.fill('8')
await timeBox.press('Enter')
await page.waitForTimeout(200)
check('typing a time moves the keyframe', (await timeline()).tracks[0].keys.map((k) => k.t).join() === '0,8')
const lane = page.getByTestId('lane').first()
const laneBox = await lane.boundingBox()
const pps = (rulerBox.width - 20) / 10
await page.mouse.dblclick(laneBox.x + 10 + pps * 4, laneBox.y + laneBox.height / 2)
await page.waitForTimeout(200)
tl = await timeline()
check('double-clicking a lane adds a key that holds the value there', tl.tracks[0].keys.length === 3 && tl.tracks[0].keys[1].t === 4 && Math.abs(tl.tracks[0].keys[1].value - 0.53) < 0.01, JSON.stringify(tl.tracks[0].keys.map((k) => [k.t, k.value])))
{
  const kb = await page.getByTestId('keyframe').nth(2).boundingBox()
  const cx = kb.x + kb.width / 2
  const cy = kb.y + kb.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx - pps * 2, cy, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(200)
  check('dragging a keyframe retimes it, snapped to the grid', (await timeline()).tracks[0].keys.map((k) => k.t).join() === '0,4,6', (await timeline()).tracks[0].keys.map((k) => k.t).join())
}
await page.getByTestId('keyframe').nth(1).focus()
await page.keyboard.press('Delete')
await page.waitForTimeout(200)
check('Delete removes the focused keyframe', (await timeline()).tracks[0].keys.map((k) => k.t).join() === '0,6')

// easing carries on, and a new property starts linear
{
  const id = (await timeline()).tracks[0].id
  check('keyframes start out linear', (await timeline()).tracks[0].keys.every((k) => k.ease === 'linear'))
  await page.getByTestId('keyframe').nth(0).click()
  await page.getByTestId('key-ease').click()
  await page.getByRole('option', { name: 'Bounce' }).waitFor()
  await page.getByRole('option', { name: 'Bounce' }).click()
  await page.waitForTimeout(150)
  const lb = await page.getByTestId('lane').first().boundingBox()
  await page.mouse.dblclick(lb.x + 10 + pps * 3, lb.y + lb.height / 2)
  await page.waitForTimeout(200)
  const added = (await timeline()).tracks[0].keys
  check('a keyframe added after picking an easing starts with that easing', added.length === 3 && added[1].t === 3 && added[1].ease === 'bounce', JSON.stringify(added.map((k) => [k.t, k.ease])))
  await page.evaluate((id) => {
    const st = window.__gt.store.getState()
    st.deleteKey(id, 3)
    st.setKeyEase(id, 0, 'linear')
  }, id)
  await page.waitForTimeout(150)
}

// snapping: on by default, off for exact placement, Shift to bypass, adjustable
{
  const toggle = page.getByTestId('snap-toggle')
  const ruler = await page.getByTestId('ruler').boundingBox()
  const laneNow = await page.getByTestId('lane').first().boundingBox()
  const ppsNow = (ruler.width - 20) / 10
  const xAt = (box, t) => box.x + 10 + ppsNow * t
  const onGrid = (t, per = 10) => Math.abs(t * per - Math.round(t * per)) < 1e-6
  const keysOf = async () => (await timeline()).tracks[0].keys.map((k) => k.t)
  const clickRuler = async (t) => {
    await page.mouse.click(xAt(ruler, t), ruler.y + 12)
    return playhead()
  }

  check('snapping is on by default, ten times a second', (await toggle.getAttribute('aria-pressed')) === 'true' && (await page.getByLabel('Snap to').innerText()).includes('10 per second'))
  check('scrubbing lands on the grid', onGrid(await clickRuler(4.27)) && (await playhead()) === 4.3, String(await playhead()))
  await page.mouse.dblclick(xAt(laneNow, 4.27), laneNow.y + laneNow.height / 2)
  await page.waitForTimeout(200)
  check('adding a keyframe by double-click lands on the grid too', (await keysOf()).includes(4.3), (await keysOf()).join())
  await page.evaluate((id) => window.__gt.store.getState().deleteKey(id, 4.3), (await timeline()).tracks[0].id)

  await page.keyboard.down('Shift')
  await page.mouse.dblclick(xAt(laneNow, 4.27), laneNow.y + laneNow.height / 2)
  await page.keyboard.up('Shift')
  await page.waitForTimeout(200)
  const freeKey = (await keysOf()).find((t) => t > 4 && t < 4.5)
  check('Shift bypasses it: the keyframe lands where you clicked', freeKey !== undefined && !onGrid(freeKey) && Math.abs(freeKey - 4.27) < 0.02, String(freeKey))
  await page.evaluate(([id, t]) => window.__gt.store.getState().deleteKey(id, t), [(await timeline()).tracks[0].id, freeKey])

  await toggle.click()
  check('the toggle turns it off, and the choice is saved', (await toggle.getAttribute('aria-pressed')) === 'false' && (await page.evaluate(() => JSON.parse(localStorage.getItem('gradienttool:prefs:v1')).snap.enabled)) === false)
  const free = await clickRuler(4.27)
  check('with snapping off the playhead goes exactly where you click', !onGrid(free) && Math.abs(free - 4.27) < 0.02, String(free))
  await page.mouse.dblclick(xAt(laneNow, 4.27), laneNow.y + laneNow.height / 2)
  await page.waitForTimeout(200)
  const precise = (await keysOf()).find((t) => t > 4 && t < 4.5)
  check('and a keyframe can be placed precisely', precise !== undefined && !onGrid(precise) && Math.abs(precise - 4.27) < 0.02, String(precise))
  await page.evaluate(([id, t]) => window.__gt.store.getState().deleteKey(id, t), [(await timeline()).tracks[0].id, precise])
  await toggle.click()
  check('turning it back on snaps again', (await toggle.getAttribute('aria-pressed')) === 'true' && onGrid(await clickRuler(4.27)))

  await page.getByLabel('Snap to').click()
  await page.getByRole('option', { name: '2 per second' }).waitFor()
  await page.getByRole('option', { name: '2 per second' }).click()
  await page.waitForTimeout(150)
  check('the grid can be coarser: 2 per second lands on halves', (await clickRuler(4.27)) === 4.5)
  await page.evaluate(() => window.__gt.store.getState().setSnap({ perSecond: 10 }))
  await goTo(0)
}

// groups fold away, leaving grey copies of their keyframes beside the title
{
  await goTo(0)
  await page.getByRole('button', { name: 'Animate Position Y' }).click()
  await goTo(2)
  const yBox = page.getByLabel('Position Y value')
  await yBox.fill('30')
  await yBox.press('Enter')
  await page.waitForTimeout(250)
  const group = page.getByTestId('track-group').first()
  check('a group has a row per animated property', (await page.getByTestId('track-row').count()) === 2)
  check('the group title shows grey copies of its keyframes, each time once', (await group.getByTestId('group-key').count()) === 3, String(await group.getByTestId('group-key').count()))
  const toggle = group.getByTestId('track-group-toggle')
  check('the title says it can be folded', (await toggle.getAttribute('aria-expanded')) === 'true')
  await toggle.click()
  await page.waitForTimeout(150)
  check('folding hides the rows but keeps the title and its keyframes', (await page.getByTestId('track-row').count()) === 0 && (await group.getByTestId('group-key').count()) === 3 && (await toggle.getAttribute('aria-expanded')) === 'false')
  await toggle.click()
  check('unfolding brings the rows back', (await page.getByTestId('track-row').count()) === 2)
  await toggle.click()
  await page.getByRole('button', { name: 'Animate Size' }).click()
  await page.waitForTimeout(200)
  check('turning on a clock inside a folded group unfolds it, so the new row is seen', (await toggle.getAttribute('aria-expanded')) === 'true' && (await page.getByTestId('track-row').count()) === 3)
  await page.evaluate(() => {
    const st = window.__gt.store.getState()
    for (const t of st.settings.timeline.tracks.filter((t) => t.target.field !== 'x')) st.disarmProperty(t.id)
  })
  await page.waitForTimeout(150)
}

// regressions: gestures that used to key or move the wrong thing
{
  const keys = async () => (await timeline()).tracks[0].keys.map((k) => k.t)
  // The key sits between two frames (6.017 s at 30 fps), so a lane handler that wrongly saw the click would insert one on the grid beside it.
  const trackId = async () => (await timeline()).tracks[0].id
  await page.evaluate((id) => window.__gt.store.getState().moveKey(id, 6, 6.017), await trackId())
  await page.waitForTimeout(150)
  const before = (await keys()).length
  await page.getByTestId('keyframe').nth(1).dblclick()
  await page.waitForTimeout(250)
  check('double-clicking a keyframe does not add another one beside it', (await keys()).length === before && (await keys()).join() === '0,6.017', (await keys()).join())
  await page.evaluate((id) => window.__gt.store.getState().moveKey(id, 6.017, 6), await trackId())
  await page.waitForTimeout(150)

  // Nudging with the keyboard stops one frame short of the neighbour instead of jumping past it or replacing it.
  await page.evaluate(() => {
    const st = window.__gt.store.getState()
    st.addKeyAt(st.settings.timeline.tracks[0].id, 0.2)
  })
  await page.waitForTimeout(150)
  await page.getByTestId('keyframe').nth(0).focus()
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight')
  const nudged = await keys()
  check('keyboard nudges stop a frame before the next keyframe', nudged.length === 3 && Math.abs(nudged[0] - 0.167) < 0.002 && nudged[1] === 0.2, nudged.join())
  await page.evaluate(() => {
    const st = window.__gt.store.getState()
    st.deleteKey(st.settings.timeline.tracks[0].id, 0.2)
    st.moveKey(st.settings.timeline.tracks[0].id, st.settings.timeline.tracks[0].keys[0].t, 0)
  })
  await page.waitForTimeout(150)

  // Arrow keys on the canvas handle: only the axis that moves is edited, so a vertical nudge leaves an animated X alone.
  await goTo(3) // no key here: a stray write would show up as a new one
  const keysBefore = JSON.stringify((await timeline()).tracks[0].keys)
  const yBefore = (await settings()).layers.find((l) => l.id === 'blue').y
  await page.getByRole('button', { name: /Move colour #2f52ff/ }).focus()
  await page.keyboard.press('ArrowUp')
  await page.waitForTimeout(150)
  check('moving a colour handle up does not key its animated X', JSON.stringify((await timeline()).tracks[0].keys) === keysBefore && (await settings()).layers.find((l) => l.id === 'blue').y < yBefore)
}

// playback
await goTo(0)
await page.getByTestId('play-toggle').click()
await page.waitForTimeout(700)
const t1 = await playhead()
const frameA = backend === 'webgl' ? await page.getByTestId('gradient-canvas').screenshot() : null
await page.waitForTimeout(500)
const t2 = await playhead()
check('Play advances the playhead with the clock', t1 > 0.3 && t2 > t1 + 0.3, `${t1.toFixed(2)} -> ${t2.toFixed(2)}`)
// A headless WebGPU canvas can't be screenshotted (see docs/testing.md), so there the export path stands in.
if (frameA) check('the preview moves while it plays', Buffer.compare(frameA, await page.getByTestId('gradient-canvas').screenshot()) !== 0)
else check('the picture differs between two moments of the animation (export path)', meanDiff(await pictureAt(t1), await pictureAt(t2)) > 0.5)
await page.getByTestId('play-toggle').click()
const stopped = await playhead()
await page.waitForTimeout(300)
check('Pause stops it', (await playhead()) === stopped)
await page.evaluate(() => document.activeElement?.blur())
await page.keyboard.press('Space')
await page.waitForTimeout(200)
check('Space plays when nothing is focused', await page.evaluate(() => window.__gt.playback.getState().playing))
await page.keyboard.press('Space')
await goTo(1)
await page.keyboard.press('ArrowRight')
check('the arrow keys step by one frame', Math.abs((await playhead()) - (1 + 1 / 30)) < 0.002, String(await playhead()))
await page.keyboard.press('Shift+ArrowRight')
check('and Shift steps by a second', Math.abs((await playhead()) - (2 + 1 / 30)) < 0.002)
await page.keyboard.press('Home')
check('Home goes to the start', (await playhead()) === 0)

// editing an animated value while playing pauses first
await page.evaluate(() => window.__gt.playback.setState({ playing: true }))
await xBox.fill('30')
await xBox.press('Enter')
await page.waitForTimeout(150)
check('editing an animated slider while playing pauses playback', !(await page.evaluate(() => window.__gt.playback.getState().playing)))

// an effect has clocks too
await page.evaluate(() => window.__gt.store.getState().toggleEffectExpanded('fx-warp'))
await page.waitForTimeout(250)
await page.getByRole('button', { name: 'Animate Flow' }).click()
tl = await timeline()
check('effect sliders can be animated as well (warp 2D flow), starting linear', tl.tracks.some((t) => t.target.owner === 'effect' && t.target.field === 'phase' && t.label === 'Flow' && t.keys[0].ease === 'linear'))
check('the effect gets its own heading on the timeline', (await page.getByTestId('track-group').allInnerTexts()).some((t) => t.includes('Warp 2D')))
await page.getByRole('button', { name: 'Stop animating Flow' }).click()

// shorter timeline: keys are kept, the playhead is pulled inside
await goTo(9)
await page.getByLabel('Duration value').fill('4')
await page.getByLabel('Duration value').press('Enter')
await page.waitForTimeout(200)
tl = await timeline()
check('a shorter timeline keeps the keys past its end', tl.duration === 4 && tl.tracks[0].keys.some((k) => k.t > 4))
check('and pulls the playhead inside it', (await playhead()) === 4, String(await playhead()))
await page.getByLabel('Duration value').fill('10')
await page.getByLabel('Duration value').press('Enter')

// clock off bakes, undo brings it back
await goTo(2.5)
const shownX = await xBox.inputValue()
await page.getByRole('button', { name: 'Animate Position X' }).click()
await page.waitForTimeout(200)
s = await settings()
check('turning the clock off removes the track and keeps the value at the playhead', (await timeline()).tracks.length === 0 && Math.abs(s.layers.find((l) => l.id === 'blue').x * 100 - Number(shownX)) < 0.6, `shown ${shownX}, baked ${s.layers.find((l) => l.id === 'blue').x}`)
await page.evaluate(() => document.activeElement?.blur())
await page.keyboard.press('Control+z')
await page.waitForTimeout(200)
check('undo puts the animation back', (await timeline()).tracks.length === 1)

// Playing with nothing left to animate stops (and Pause is never a dead button).
await goTo(0)
await page.getByTestId('play-toggle').click()
await page.waitForTimeout(250)
check('it plays', await page.evaluate(() => window.__gt.playback.getState().playing))
await page.getByRole('button', { name: 'Animate Position X' }).click()
await page.waitForTimeout(250)
check('turning off the last clock while playing stops playback', !(await page.evaluate(() => window.__gt.playback.getState().playing)) && (await page.getByTestId('play-toggle').getAttribute('aria-label')) === 'Play')
await page.evaluate(() => document.activeElement?.blur())
await page.keyboard.press('Control+z')
await page.waitForTimeout(200)

// hide, collapse
await page.getByTestId('timeline-collapse').click()
await page.waitForTimeout(200)
check('the timeline collapses to its transport bar', (await page.getByTestId('timeline').boundingBox()).height < 60 && (await page.getByTestId('ruler').count()) === 0)
await page.getByTestId('timeline-collapse').click()
await page.getByTestId('toggle-timeline').click()
await page.waitForTimeout(200)
check('the toolbar can hide the timeline altogether', (await page.getByTestId('timeline').count()) === 0)
await page.getByTestId('toggle-timeline').click()
await page.waitForTimeout(200)
check('and bring it back', await page.getByTestId('timeline').isVisible())
await resetDoc()
if (!colorsWereOpen) await toggleColors()

// --- a small window: the timeline and toolbar must fit the narrow column between the two sidebars
for (const [width, parts] of [[1280, ['toolbar', 'timeline', 'transport', 'key-inspector']], [1100, ['timeline', 'transport', 'key-inspector']]]) {
  const narrow = await openApp(browser, backend, { viewport: { width, height: 800 } })
  await narrow.page.evaluate(() => window.__gt.store.getState().armProperty({ owner: 'layer', id: 'blue', field: 'x' }, { label: 'Position X' }))
  await narrow.page.waitForTimeout(500)
  const overflow = await narrow.page.evaluate((ids) => ids.map((id) => {
    const el = document.querySelector(`[data-testid=${id}]`)
    return [id, el ? el.scrollWidth - el.clientWidth : null]
  }), parts)
  check(`at ${width}px nothing in ${parts.join(', ')} spills out of its column`, overflow.every(([, o]) => o !== null && o <= 0), JSON.stringify(overflow))
  await narrow.context.close()
}

// --- the add-effect modal on a short window: the list scrolls inside it with the shared scrollbar, the dialog itself never overflows
{
  const short = await openApp(browser, backend, { viewport: { width: 1100, height: 520 } })
  await short.page.getByTestId('add-effect').click()
  const dialog = short.page.getByTestId('add-effect-dialog')
  await dialog.waitFor()
  await short.page.waitForTimeout(300)
  const m = await dialog.evaluate((el) => {
    const v = el.querySelector('[data-slot="scroll-area-viewport"]')
    const r = el.getBoundingClientRect()
    return { popupScrolls: el.scrollHeight > el.clientHeight, listScrolls: v.scrollHeight > v.clientHeight, bars: el.querySelectorAll('[data-slot="scroll-area-scrollbar"]').length, fits: r.top >= 0 && r.bottom <= innerHeight }
  })
  check('on a short window the modal fits and its list scrolls with the shared scrollbar', !m.popupScrolls && m.listScrolls && m.bars === 1 && m.fits, JSON.stringify(m))
  await short.context.close()
}

// --- right panel can be hidden
await page.getByRole('button', { name: 'Toggle canvas and export panel' }).click()
check('right panel hides', (await page.getByTestId('export-sidebar').count()) === 0)
await page.getByRole('button', { name: 'Toggle canvas and export panel' }).click()
check('right panel shows again', (await page.getByTestId('export-sidebar').count()) === 1)

// --- colours
await toggleColors()
const handles = page.getByTestId('color-handle')
check('three colour handles on canvas', (await handles.count()) === 3)
const before = (await settings()).layers.find((l) => l.id === 'red')
const hb = await handles.nth(1).boundingBox()
await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2)
await page.mouse.down()
await page.mouse.move(hb.x + hb.width / 2 + 120, hb.y + hb.height / 2 - 60, { steps: 6 })
await page.mouse.up()
const after = (await settings()).layers.find((l) => l.id === 'red')
check('dragging a handle moves the colour', after.x > before.x + 0.05 && after.y < before.y - 0.03, `x ${before.x.toFixed(2)}→${after.x.toFixed(2)} y ${before.y.toFixed(2)}→${after.y.toFixed(2)}`)

await page.getByRole('button', { name: 'Add colour' }).click()
check('add colour', (await settings()).layers.length === 4)
await page.getByRole('button', { name: 'Duplicate colour' }).first().click()
check('duplicate colour', (await settings()).layers.length === 5)
await page.getByRole('button', { name: 'Hide colour' }).first().click()
check('hide colour', (await settings()).layers.filter((l) => !l.visible).length === 1)
await page.getByRole('button', { name: 'Delete colour' }).first().click()
check('delete colour', (await settings()).layers.length === 4)

await page.getByRole('combobox', { name: 'Shape' }).click()
await page.getByRole('option', { name: 'Conic' }).click()
s = await settings()
const selected = await page.evaluate(() => window.__gt.store.getState().selectedLayerId)
check('shape select changes layer', s.layers.find((l) => l.id === selected).shape === 'conic')
check('conic shows sweep slider', await page.getByRole('slider', { name: 'Sweep' }).isVisible())

// --- the handle toggle gives a clean view: colour handles AND the artboard's resize handles go away
const resizeHandles = page.locator('[data-testid^="resize-"]')
check('resize handles are shown by default', (await resizeHandles.count()) === 8)
await page.getByRole('button', { name: 'Toggle canvas handles' }).click()
check('toggling handles off hides the colour handles', (await page.getByTestId('color-handle').count()) === 0)
check('toggling handles off hides the artboard resize handles', (await resizeHandles.count()) === 0)
check('the toggle reports its state', (await page.getByRole('button', { name: 'Toggle canvas handles' }).getAttribute('aria-pressed')) === 'false')
check('the artboard itself stays visible', await page.getByTestId('artboard').isVisible())
await page.getByRole('button', { name: 'Toggle canvas handles' }).click()
check('toggling handles back on restores both kinds', (await page.getByTestId('color-handle').count()) > 0 && (await resizeHandles.count()) === 8)

// --- artboard resizing
const w0 = (await settings()).width
const h0 = (await settings()).height
const se = await page.getByTestId('resize-se').boundingBox()
await page.mouse.move(se.x + se.width / 2, se.y + se.height / 2)
await page.mouse.down()
await page.mouse.move(se.x + se.width / 2 + 100, se.y + se.height / 2 + 40, { steps: 8 })
check('size badge shows while dragging', await page.getByTestId('size-badge').isVisible())
await page.mouse.up()
s = await settings()
check('dragging the corner resizes the canvas', s.width > w0 + 50 && s.height > h0, `${w0}x${h0} → ${s.width}x${s.height}`)

const ratio0 = s.width / s.height
const east = await page.getByTestId('resize-e').boundingBox()
await page.keyboard.down('Shift')
await page.mouse.move(east.x + east.width / 2, east.y + east.height / 2)
await page.mouse.down()
await page.mouse.move(east.x + east.width / 2 - 80, east.y + east.height / 2, { steps: 6 })
await page.mouse.up()
await page.keyboard.up('Shift')
const s2 = await settings()
check('shift+drag keeps aspect ratio', Math.abs(s2.width / s2.height - ratio0) < 0.02 && s2.width < s.width, `${ratio0.toFixed(3)} → ${(s2.width / s2.height).toFixed(3)}`)

const widthInput = page.getByLabel('Width', { exact: true })
await widthInput.fill('800')
await widthInput.press('Enter')
check('width input sets canvas width', (await settings()).width === 800)

// --- size presets
await page.getByTestId('size-preset').click()
await page.getByRole('option').first().waitFor()
check('preset menu lists platform groups', (await page.getByRole('group').filter({ hasText: 'LinkedIn' }).count()) >= 1 && (await page.getByText('Phone wallpaper').count()) >= 1)
check('preset options carry an icon', (await page.getByRole('option').first().locator('svg').count()) >= 1)
// The second "Story … 1080 × 1920" option is Facebook's (after Instagram's).
await page.getByRole('option').filter({ hasText: 'Story' }).filter({ hasText: '1080 × 1920' }).nth(1).click()
s = await settings()
check('picking a preset sets the canvas size', s.width === 1080 && s.height === 1920, `${s.width}x${s.height}`)
const triggerText = await page.getByTestId('size-preset').innerText()
check('the picked platform stays selected', /Facebook · Story/.test(triggerText), triggerText)
await page.getByTestId('size-preset').click()
await page.getByRole('option').filter({ hasText: '1320 × 2868' }).click()
s = await settings()
check('phone wallpaper preset', s.width === 1320 && s.height === 2868, `${s.width}x${s.height}`)
await widthInput.fill('999')
await widthInput.press('Enter')
check('custom size shows as Custom', /Custom size/.test(await page.getByTestId('size-preset').innerText()))

// --- preview quality and document presets
await page.getByTestId('quality-select').click()
await page.getByRole('option', { name: 'High' }).click()
check('quality select', (await page.evaluate(() => window.__gt.store.getState().prefs.quality)) === 'high')

await page.getByTestId('presets').click()
await page.getByRole('menuitem', { name: 'Pop Halftone' }).click()
s = await settings()
check('preset applies', s.effects.some((e) => e.kind === 'halftone') && s.layers.length === 3)

// --- export, every format (real downloads)
await page.getByTestId('presets').click()
await page.getByRole('menuitem', { name: 'Sunset Glow' }).click()
for (const [label, value] of [['Width', '600'], ['Height', '400']]) {
  await page.getByLabel(label, { exact: true }).fill(value)
  await page.getByLabel(label, { exact: true }).press('Enter')
}

const saveDownload = async (trigger) => {
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), trigger()])
  const file = path.join(outDir, download.suggestedFilename())
  await download.saveAs(file)
  return file
}
const exportAs = async (format, scale) => {
  await page.getByRole('button', { name: `Format ${format}` }).click()
  if (scale) await page.getByRole('button', { name: `Scale ${scale}` }).click()
  return saveDownload(() => page.getByTestId('download').click())
}
const exportSvg = async (type) => {
  await page.getByRole('combobox', { name: 'SVG type' }).click()
  await page.getByRole('option', { name: type }).click()
  return saveDownload(() => page.getByTestId('download-svg').click())
}

// SVG is not a choice in the image format row: it has its own panel and button.
check('image formats are PNG, JPEG, WebP, AVIF', (await page.getByRole('button', { name: /^Format / }).count()) === 4 && (await page.getByRole('button', { name: 'Format SVG' }).count()) === 0)
check('SVG has its own panel and download button', (await page.getByTestId('svg-panel').isVisible()) && (await page.getByTestId('download-svg').isVisible()))
check('SVG panel says support is partial', /partial support/i.test(await page.getByTestId('svg-panel').innerText()))

const png = await exportAs('PNG', '2×')
const pm = await sharp(png).metadata()
check('PNG export at 2x', pm.format === 'png' && pm.width === 1200 && pm.height === 800, `${pm.width}x${pm.height}`)
check('PNG has content', (await sharp(png).stats()).channels[0].stdev > 5)

const jm = await sharp(await exportAs('JPEG', '1×')).metadata()
check('JPEG export', jm.format === 'jpeg' && jm.width === 600 && jm.height === 400, `${jm.format} ${jm.width}x${jm.height}`)

const wm = await sharp(await exportAs('WebP', '1×')).metadata()
check('WebP export', wm.format === 'webp' && wm.width === 600, `${wm.format} ${wm.width}x${wm.height}`)

// AVIF: Chrome cannot encode it from a canvas, so this exercises the WASM worker. sharp reports AVIF as "heif" + av1.
const avif = await exportAs('AVIF', '1×')
const am = await sharp(avif).metadata()
check('AVIF export is a real AV1 file at the right size', am.format === 'heif' && am.compression === 'av1' && am.width === 600 && am.height === 400, `${am.format}/${am.compression} ${am.width}x${am.height}`)
check('AVIF has content', (await sharp(avif).stats()).channels[0].stdev > 5)
check('AVIF file is named .avif', avif.endsWith('.avif'))

const svgText = fs.readFileSync(await exportSvg('Vector approximation'), 'utf8')
check('native SVG export', svgText.startsWith('<svg') && svgText.includes('<radialGradient') && !svgText.includes('<image'), `${svgText.length} bytes`)
check('native SVG rasterises', (await sharp(Buffer.from(svgText)).metadata()).width === 600)

const embedded = fs.readFileSync(await exportSvg('Embedded image'), 'utf8')
check('embedded SVG export', embedded.includes('<image') && embedded.includes('data:image/png;base64'), `${embedded.length} bytes`)

await page.evaluate(() => window.__gt.store.getState().patchBackground({ transparent: true }))
const tpng = await exportAs('PNG', '1×')
check('transparent PNG has alpha', (await sharp(tpng).metadata()).hasAlpha === true)
const raw = await sharp(tpng).ensureAlpha().raw().toBuffer()
let minAlpha = 255
for (let i = 3; i < raw.length; i += 4) minAlpha = Math.min(minAlpha, raw[i])
check('transparent PNG has transparent pixels', minAlpha < 20, `minAlpha=${minAlpha}`)

const tavif = await exportAs('AVIF', '1×')
check('transparent AVIF keeps its alpha channel', (await sharp(tavif).metadata()).hasAlpha === true)

await page.getByRole('button', { name: 'Format JPEG' }).click()
check('JPEG warns that transparency is lost', /no transparency/i.test(await page.getByTestId('export-panel').innerText()))

// Preferences saved by the previous version could hold format "svg", which is no longer an image format.
await page.evaluate(() => {
  const key = 'gradienttool:prefs:v1'
  const prefs = JSON.parse(localStorage.getItem(key) ?? '{}')
  localStorage.setItem(key, JSON.stringify({ ...prefs, exportPrefs: { ...prefs.exportPrefs, format: 'svg' } }))
})
await page.reload()
await page.waitForFunction(() => window.__gt)
const restored = await page.evaluate(() => window.__gt.store.getState().prefs.exportPrefs.format)
check('an old saved "svg" format falls back to PNG', restored === 'png', restored)

// --- video and GIF export (real downloads, decoded in the page / with sharp)
await page.evaluate(() => {
  const gt = window.__gt
  const st = gt.store.getState()
  st.replaceSettings(gt.defaults())
  st.setSize(240, 150)
  st.setDuration(2)
  st.setFps(10)
  gt.playback.setState({ playhead: 0, playing: false, selectedKey: null })
})
await page.waitForTimeout(300)
check('a Video & GIF section sits between the image and SVG export', await page.getByTestId('motion-panel').isVisible())
check('with nothing animated it says so and cannot download', (await page.getByTestId('motion-problem').isVisible()) && (await page.getByTestId('motion-download').isDisabled()))

await page.evaluate(() => {
  const gt = window.__gt
  const st = gt.store.getState()
  st.armProperty({ owner: 'layer', id: 'blue', field: 'x' }, { label: 'Position X', range: { min: -0.25, max: 1.25, step: 0.005 } })
  gt.playback.setState({ playhead: 2 })
  st.patchLayer('blue', { x: 0.1 })
  gt.playback.setState({ playhead: 0 })
})
await page.waitForTimeout(300)
check('once something is animated the download is available', !(await page.getByTestId('motion-download').isDisabled()) && (await page.getByTestId('motion-problem').count()) === 0)
await page.getByRole('button', { name: 'Animation format MP4' }).click()
check('the summary describes the clip: size, length, frames', (await page.getByTestId('motion-summary').innerText()).includes('240 × 150px · 2 s · 20 frames at 10 fps'), await page.getByTestId('motion-summary').innerText())

const docBefore = JSON.stringify(await settings())
const decodeVideo = (file, mime, times) =>
  page.evaluate(
    async ({ b64, mime, times }) => {
      const video = document.createElement('video')
      video.muted = true
      video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: mime }))
      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve
        video.onerror = () => reject(new Error(`video failed to load: ${video.error?.message}`))
      })
      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      // `seeked` can fire before the frame is ready to draw; an unpainted canvas stays transparent, a real frame is opaque.
      const grab = async () => {
        for (let attempt = 0; attempt < 60; attempt++) {
          ctx.clearRect(0, 0, canvas.width, canvas.height)
          ctx.drawImage(video, 0, 0)
          const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
          if (data[3] === 255) return Array.from(data)
          await new Promise((resolve) => setTimeout(resolve, 50))
        }
        throw new Error('the video never produced a frame')
      }
      const frames = []
      for (const t of times) {
        await new Promise((resolve) => {
          video.onseeked = resolve
          video.currentTime = t
        })
        frames.push(await grab())
      }
      return { width: video.videoWidth, height: video.videoHeight, duration: video.duration, frames }
    },
    { b64: fs.readFileSync(file).toString('base64'), mime, times },
  )

for (const [label, ext, mime] of [
  ['WebM', 'webm', 'video/webm'],
  ['MP4', 'mp4', 'video/mp4'],
]) {
  await page.getByRole('button', { name: `Animation format ${label}` }).click()
  const file = await saveDownload(() => page.getByTestId('motion-download').click())
  check(`${label} is named after its size`, path.basename(file) === `gradient-240x150.${ext}`, path.basename(file))
  // Frame i is shown for [i/fps, (i+1)/fps): sample the middle of frames 0, 10 and 19.
  const decoded = await decodeVideo(file, mime, [0.05, 1.05, 1.95])
  check(`${label} plays: 240 x 150, 2 s`, decoded.width === 240 && decoded.height === 150 && Math.abs(decoded.duration - 2) < 0.15, `${decoded.width}x${decoded.height} ${decoded.duration}s`)
  const first = await pictureAt(0)
  const middle = await pictureAt(1)
  check(`${label} frames follow the animation`, meanDiff(decoded.frames[0], decoded.frames[1]) > 1 && meanDiff(decoded.frames[1], decoded.frames[2]) > 1)
  // Lossy encoding and the RGB-to-YUV round trip, so a tolerance rather than equality.
  const d0 = meanDiff(decoded.frames[0], first)
  const d1 = meanDiff(decoded.frames[1], middle)
  check(`${label} frames match what the preview renders at that time`, d0 < 6 && d1 < 6, `diff ${d0.toFixed(2)}, ${d1.toFixed(2)}`)
  check(`${label} frame 10 is not just frame 0 (the picture really moved)`, meanDiff(decoded.frames[1], first) > d1 + 1)
}

check('exporting leaves the document and the playhead alone', JSON.stringify(await settings()) === docBefore && (await playhead()) === 0)

// GIF
await page.getByRole('button', { name: 'Animation format GIF' }).click()
check('GIF has its own size, frame rate and dithering, and no quality slider', (await page.getByRole('button', { name: /^GIF size/ }).count()) === 3 && (await page.getByRole('button', { name: /^GIF frame rate/ }).count()) === 6 && (await page.getByRole('checkbox', { name: /Dither/ }).count()) === 1 && (await page.getByLabel('Video quality value').count()) === 0)
await page.getByRole('button', { name: 'GIF size 1×' }).click()
await page.getByRole('button', { name: 'GIF frame rate 15' }).click()
check('the GIF summary follows its own frame rate', (await page.getByTestId('motion-summary').innerText()).includes('240 × 150px · 2 s · 30 frames at 15 fps'), await page.getByTestId('motion-summary').innerText())
const gifFile = await saveDownload(() => page.getByTestId('motion-download').click())
const gifBytes = fs.readFileSync(gifFile)
const gm = await sharp(gifFile, { animated: true }).metadata()
const gifTotalMs = (gm.delay ?? []).reduce((a, b) => a + b, 0)
check('GIF: 30 frames of 240 x 150 that loop forever', gm.format === 'gif' && gm.width === 240 && gm.pageHeight === 150 && gm.pages === 30 && gm.loop === 0, `${gm.format} ${gm.width}x${gm.pageHeight} pages ${gm.pages} loop ${gm.loop}`)
check('GIF: the delays add up to the 2 s timeline (no drift from rounding to 1/100 s)', gifTotalMs === 2000, `${gifTotalMs} ms`)
const gifRaw = await sharp(gifFile, { animated: true, pages: -1 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const gifFrame = (i) => Array.from(gifRaw.data.subarray(i * 240 * 150 * 4, (i + 1) * 240 * 150 * 4))
const gifFirst = gifFrame(0)
const gifLast = gifFrame(29)
const g0 = meanDiff(gifFirst, await pictureAt(0))
const g29 = meanDiff(gifLast, await pictureAt(29 / 15))
check('GIF frames match what the preview renders at that time', g0 < 12 && g29 < 12, `diff ${g0.toFixed(2)}, ${g29.toFixed(2)}`)
check('GIF frames follow the animation', meanDiff(gifFirst, gifLast) > 1)
const noDither = await (async () => {
  await page.getByRole('checkbox', { name: /Dither/ }).click()
  return saveDownload(() => page.getByTestId('motion-download').click())
})()
check('turning dithering off changes the GIF', !fs.readFileSync(noDither).equals(gifBytes))
await page.getByRole('checkbox', { name: /Dither/ }).click()

// progress, cancel, and what is locked while exporting
await page.evaluate(() => {
  const gt = window.__gt
  gt.store.getState().setDuration(30)
  gt.store.getState().setFps(30)
  gt.playback.setState({ playhead: 1, playing: true })
})
await page.getByRole('button', { name: 'Animation format MP4' }).click()
let downloaded = false
page.on('download', () => (downloaded = true))
await page.getByTestId('motion-download').click()
await page.getByTestId('motion-progress').waitFor({ timeout: 20_000 })
await page.waitForFunction(() => /Rendering frame [1-9]/.test(document.querySelector('[data-testid=motion-status]')?.textContent ?? ''), null, { timeout: 20_000 })
check('while exporting: the progress shows frame n of N', /Rendering frame \d+ of 900/.test(await page.getByTestId('motion-status').innerText()), await page.getByTestId('motion-status').innerText())
check('while exporting: playback is paused', (await page.evaluate(() => window.__gt.playback.getState().playing)) === false)
check('while exporting: the other downloads and the format are locked', (await page.getByTestId('download').isDisabled()) && (await page.getByTestId('download-svg').isDisabled()) && (await page.getByRole('button', { name: 'Animation format GIF' }).isDisabled()))
await page.getByTestId('motion-cancel').click()
await page.getByTestId('motion-download').waitFor({ timeout: 20_000 })
await page.waitForTimeout(500)
check('cancel stops the export without a download', !downloaded && (await page.getByTestId('motion-progress').count()) === 0)
check('and everything is unlocked again', !(await page.getByTestId('download').isDisabled()) && !(await page.getByTestId('motion-download').isDisabled()))

// cancelling a GIF stops its encoder worker too, and the next export starts clean
await page.getByRole('button', { name: 'Animation format GIF' }).click()
await page.getByRole('button', { name: 'GIF frame rate 15' }).click()
await page.getByTestId('motion-download').click()
await page.waitForFunction(() => /Rendering frame [1-9]/.test(document.querySelector('[data-testid=motion-status]')?.textContent ?? ''), null, { timeout: 20_000 })
check('while a GIF is exporting its encoder worker is running', page.workers().some((w) => /gif\.worker/.test(w.url())))
await page.getByTestId('motion-cancel').click()
await page.getByTestId('motion-download').waitFor({ timeout: 20_000 })
await page.waitForTimeout(500)
check('cancelling a GIF stops its worker and downloads nothing', !downloaded && !page.workers().some((w) => /gif\.worker/.test(w.url())))

// a transparent background is flattened (video and GIF have no alpha channel here)
await page.evaluate(() => {
  const gt = window.__gt
  const st = gt.store.getState()
  st.setDuration(1)
  // With every colour hidden the picture is nothing but background: transparent, so the flattened clip must be the background colour.
  for (const layer of st.settings.layers) st.patchLayer(layer.id, { visible: false })
  st.patchBackground({ hex: '#336699', transparent: true })
})
check('a transparent background is called out: the colour is used instead', /No transparency in GIF/.test(await page.getByTestId('motion-panel').innerText()))
const flat = await sharp(await saveDownload(() => page.getByTestId('motion-download').click())).ensureAlpha().raw().toBuffer()
const px = (x, y) => Array.from(flat.subarray((y * 240 + x) * 4, (y * 240 + x) * 4 + 4))
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 10)
check('and the exported GIF shows the background colour where it was transparent', near(px(5, 5), [51, 102, 153, 255]) && near(px(120, 75), [51, 102, 153, 255]), `${px(5, 5)} / ${px(120, 75)}`)
await page.evaluate(() => window.__gt.store.getState().replaceSettings(window.__gt.defaults()))

// Screenshots of the canvas are only meaningful on the WebGL2 backend (see lib.mjs).
await page.screenshot({ path: path.join(outDir, `final-${backend}.png`) })
check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
process.exit(finish())
