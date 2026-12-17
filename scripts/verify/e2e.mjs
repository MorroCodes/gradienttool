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

// --- effect stack: add, edit, undo
check('default effect stack', JSON.stringify(await kinds()) === JSON.stringify(['warp2d', 'glow', 'grain']))
await page.getByTestId('add-effect').click()
await page.getByRole('menuitem', { name: 'Fluted glass' }).click()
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
await page.getByTestId('add-effect').click()
await page.getByRole('menuitem', { name: 'Glow' }).click()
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
await page.getByTestId('add-effect').click()
await page.getByRole('menuitem', { name: 'Lens distortion' }).click()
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
await page.getByTestId('add-effect').click()
await page.getByRole('menuitem', { name: 'Vignette' }).click()
await page.waitForTimeout(250)
check('adding an effect while hidden shows the stack again', (await settings()).effectsHidden === false && (await kinds()).at(-1) === 'vignette')
await page.getByRole('button', { name: 'Delete Vignette' }).click()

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

// Screenshots of the canvas are only meaningful on the WebGL2 backend (see lib.mjs).
await page.screenshot({ path: path.join(outDir, `final-${backend}.png`) })
check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
process.exit(finish())
