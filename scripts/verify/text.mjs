/**
 * The text effect, end to end in the UI (desktop and phone) against a running dev server:
 * adding it, editing every field, the font picker (bundled, uploaded, installed-fonts access stubbed), the on-canvas handle,
 * keyframes, native SVG, and that uploaded fonts survive a reload. Pictures come from the export path (`renderPixels`).
 *
 *   node text.mjs [webgl|webgpu]      (default webgl)
 *
 * Needs the bundled fonts in public/fonts (`npm run fonts`). See ../../docs/testing.md.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createChecker, launch, openApp } from './lib.mjs'

const backend = process.argv[2] ?? 'webgl'
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = process.env.OUT_DIR ?? path.join(os.tmpdir(), 'gradienttool-text')
fs.mkdirSync(outDir, { recursive: true })
const fontFile = path.join(root, 'public', 'fonts', 'erode-400.woff2')
if (!fs.existsSync(fontFile)) throw new Error('public/fonts is empty: run `npm run fonts` first')

const { check, finish } = createChecker()
const browser = await launch(backend)

const settingsOf = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__gt.store.getState().settings)))
const textOf = async (page) => (await settingsOf(page)).effects.find((e) => e.kind === 'text')
const fontStatus = (page, name) => page.evaluate((n) => window.__gt.fonts.useFonts.getState().status[n], name)
const waitReady = (page, name) => page.waitForFunction((n) => window.__gt.fonts.useFonts.getState().status[n] === 'ready', name, { timeout: 15_000 })
const pictureAt = (page, t = 0) =>
  page.evaluate(async (t) => {
    const gt = window.__gt
    const img = await gt.renderPixels(gt.gl, { ...gt.store.getState().settings, width: 240, height: 150 }, 240, 150, t)
    return Array.from(img.data)
  }, t)
const meanDiff = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length
const card = (page) => page.locator('[data-testid=effect-card][data-effect-kind=text]').first()
const slider = (page, name) => card(page).getByRole('slider', { name, exact: true })
const press = async (locator, key) => {
  await locator.focus()
  await locator.press(key)
}

// ------------------------------------------------------------------------------------------------ desktop
const { page, errors, context } = await openApp(browser, backend, { viewport: { width: 1500, height: 1000 }, acceptDownloads: true })
await page.waitForTimeout(1200)
await page.evaluate(() => window.__gt.store.getState().replaceSettings({ ...window.__gt.defaults(), effects: [] }))
const bare = await pictureAt(page)

await page.getByTestId('add-effect').click()
await page.getByTestId('add-effect-dialog').getByRole('button', { name: /^Text/ }).click()
await page.waitForTimeout(300)
await waitReady(page, 'Satoshi Bold')
let t = await textOf(page)
check('Text can be added from the Add effect dialog, with its defaults', t && t.text === 'Gradient' && t.font === 'Satoshi Bold' && t.align === 'center' && t.size === 160 && t.opacity === 1 && t.blend === 'normal')
check('its panel is open with the text box, font picker and every control', (await page.getByTestId('text-content').isVisible()) && (await card(page).getByRole('combobox', { name: 'Font', exact: true }).inputValue()) === 'Satoshi Bold')
for (const name of ['Opacity', 'Font size', 'Letter spacing', 'Line height', 'Position X', 'Position Y']) check(`slider: ${name}`, await slider(page, name).isVisible())
for (const name of ['Align left', 'Align centre', 'Align right']) check(`alignment button: ${name}`, await page.getByRole('button', { name }).isVisible())
check('the bundled font loaded: no warning', (await page.getByTestId('font-warning').count()) === 0)
const withText = await pictureAt(page)
check('the text changes the picture', meanDiff(bare, withText) > 1, `diff ${meanDiff(bare, withText).toFixed(2)}`)
check('the stack shows it with the type icon and a handle sits on the canvas', (await page.getByTestId('text-handle').count()) === 1)

// text content
await page.getByTestId('text-content').fill('Hello\nWorld')
check('typing in the text box edits the text, newlines included', (await textOf(page)).text === 'Hello\nWorld')
const twoLines = await pictureAt(page)
check('and the picture follows', meanDiff(withText, twoLines) > 1)
await page.getByTestId('text-content').fill('x'.repeat(900))
check('the text box is capped', (await textOf(page)).text.length === 500)
await page.getByTestId('text-content').fill('Hello\nWorld')

// font picker: search, bundled faces, groups
await card(page).getByRole('combobox', { name: 'Font', exact: true }).click()
const groups = await page.locator('[data-slot="combobox-label"]').allInnerTexts()
check('the list is grouped (Sans, Display, Serif, Script, System)', ['Sans', 'Display', 'Serif', 'Script', 'System'].every((g) => groups.includes(g)), groups.join(','))
await card(page).getByRole('combobox', { name: 'Font', exact: true }).fill('boska')
check('typing filters the list', (await page.getByRole('option').count()) === 2)
await page.getByRole('option', { name: 'Boska Black' }).click()
await waitReady(page, 'Boska Black')
check('picking a font sets it', (await textOf(page)).font === 'Boska Black')
const boska = await pictureAt(page)
check('and the text is drawn in it', meanDiff(twoLines, boska) > 1, `diff ${meanDiff(twoLines, boska).toFixed(2)}`)

// every bundled face really loads and draws (a missing file would fall back and look like System sans)
const bundledNames = JSON.parse(fs.readFileSync(path.join(root, 'src', 'fonts', 'bundled.json'), 'utf8')).map((f) => f.name)
const loaded = await page.evaluate(async (names) => {
  await window.__gt.fonts.ensureFonts(names)
  const status = window.__gt.fonts.useFonts.getState().status
  return names.filter((n) => status[n] !== 'ready')
}, bundledNames)
check(`all ${bundledNames.length} bundled faces load`, loaded.length === 0, loaded.join(', '))

// alignment, blend, sliders
await page.getByRole('button', { name: 'Align right' }).click()
check('alignment can be set', (await textOf(page)).align === 'right')
await page.getByRole('button', { name: 'Align left' }).click()
check('left too', (await textOf(page)).align === 'left')
await page.getByRole('button', { name: 'Align centre' }).click()
await card(page).getByRole('combobox', { name: 'Blend', exact: true }).click()
await page.getByRole('option', { name: 'Multiply' }).click()
check('blend mode can be set', (await textOf(page)).blend === 'multiply')
await card(page).getByRole('combobox', { name: 'Blend', exact: true }).click()
await page.getByRole('option', { name: 'Normal', exact: true }).click()
await press(slider(page, 'Font size'), 'End')
check('font size slider reaches 600', (await textOf(page)).size === 600)
await press(slider(page, 'Font size'), 'Home')
check('and 8', (await textOf(page)).size === 8)
await slider(page, 'Font size').press('End')
await slider(page, 'Font size').press('PageDown')
await press(slider(page, 'Letter spacing'), 'End')
check('letter spacing goes up to 1 em', (await textOf(page)).letterSpacing === 1)
await press(slider(page, 'Letter spacing'), 'Home')
check('and negative', (await textOf(page)).letterSpacing === -0.2)
await press(slider(page, 'Line height'), 'End')
check('line height goes up to 2.5', (await textOf(page)).lineHeight === 2.5)
await press(slider(page, 'Opacity'), 'Home')
check('opacity 0 hides the text exactly', meanDiff(bare, await pictureAt(page)) < 0.05)
await press(slider(page, 'Opacity'), 'End')
await page.evaluate(() => window.__gt.store.getState().patchEffect(window.__gt.store.getState().settings.effects[0].id, { size: 160, letterSpacing: 0, lineHeight: 1.1 }))

// the handle: drag, nudge
const artboard = await page.getByTestId('artboard').boundingBox()
const handle = page.getByTestId('text-handle')
const before = await textOf(page)
const hb = await handle.boundingBox()
const [hx, hy] = [hb.x + hb.width / 2, hb.y + hb.height / 2]
await page.mouse.move(hx, hy)
await page.mouse.down()
await page.mouse.move(hx + 40, hy + 20, { steps: 6 })
await page.mouse.move(hx + 80, hy + 40, { steps: 6 })
await page.mouse.up()
const dragged = await textOf(page)
check('dragging the handle moves the text', Math.abs(dragged.x - before.x - 80 / artboard.width) < 0.01 && Math.abs(dragged.y - before.y - 40 / artboard.height) < 0.01, `x ${before.x}→${dragged.x}, y ${before.y}→${dragged.y}`)
await handle.focus()
await page.keyboard.press('ArrowLeft')
await page.keyboard.press('Shift+ArrowDown')
const nudged = await textOf(page)
check('arrow keys nudge it (Shift for bigger steps)', Math.abs(nudged.x - (dragged.x - 0.01)) < 1e-6 && Math.abs(nudged.y - (dragged.y + 0.05)) < 1e-6)
check('the Position sliders show the same position', Math.abs(Number(await card(page).getByLabel('Position X value').inputValue()) - nudged.x * 100) < 0.6)
check('the selected text outlines its box on the canvas', (await page.locator('[data-testid="text-handles"] > div > div.border-dashed').count()) === 1)

// undo
await page.locator('body').click({ position: { x: 5, y: 5 } })
await page.keyboard.press('Control+z')
check('a handle move can be undone', Math.abs((await textOf(page)).y - dragged.y) < 1e-6 || Math.abs((await textOf(page)).x - dragged.x) < 1e-6)

// animation: the clock, keyframes follow the playhead, editing keys
await page.evaluate(() => window.__gt.store.getState().patchEffect(window.__gt.store.getState().settings.effects[0].id, { x: 0.5, y: 0.5 }))
await card(page).getByRole('button', { name: 'Animate Font size' }).click()
let tracks = (await settingsOf(page)).timeline.tracks
check('font size has a clock and gets a track', tracks.length === 1 && tracks[0].target.field === 'size' && tracks[0].target.owner === 'effect')
await page.evaluate(() => window.__gt.playback.setState({ playhead: 4 }))
await press(slider(page, 'Font size'), 'End')
tracks = (await settingsOf(page)).timeline.tracks
check('changing the size at 4 s keys it there', tracks[0].keys.length === 2 && tracks[0].keys.at(-1).t === 4 && tracks[0].keys.at(-1).value === 600, JSON.stringify(tracks[0].keys))
await card(page).getByRole('button', { name: 'Animate Letter spacing' }).click()
await page.evaluate(() => window.__gt.playback.setState({ playhead: 0 }))
await page.evaluate(() => window.__gt.playback.setState({ playhead: 8 }))
await press(slider(page, 'Letter spacing'), 'End')
const p0 = await pictureAt(page, 0)
const p4 = await pictureAt(page, 4)
const p8 = await pictureAt(page, 8)
check('the picture changes over time: size and spacing animate', meanDiff(p0, p4) > 1 && meanDiff(p4, p8) > 0.5, `${meanDiff(p0, p4).toFixed(2)}, ${meanDiff(p4, p8).toFixed(2)}`)
await page.evaluate(() => window.__gt.playback.setState({ playhead: 2 }))
await page.waitForTimeout(150)
const shown = Number(await card(page).getByLabel('Font size value').inputValue())
check('the Font size control follows the playhead', shown > 160 && shown < 600, `${shown}`)
const frameBefore = (await settingsOf(page)).timeline.tracks.length
await handle.focus()
await page.keyboard.press('ArrowDown')
check('moving the handle with animated size keys only x/y, which are not animated: static value changes', (await settingsOf(page)).timeline.tracks.length === frameBefore && (await textOf(page)).y > 0.5)
await page.evaluate(() => {
  const st = window.__gt.store.getState()
  for (const tr of [...st.settings.timeline.tracks]) st.disarmProperty(tr.id)
})
await page.evaluate(() => window.__gt.playback.setState({ playhead: 0 }))

// the text, as live SVG
const svg = await page.evaluate(() => window.__gt.buildSvg(window.__gt.store.getState().settings, 100, 62))
check('SVG export writes live text and does not list it as dropped', svg.svg.includes('<text') && svg.svg.includes('Hello') && !svg.dropped.length, svg.dropped.join(','))
check('with the real family and weight of the face', /font-family="'Boska', serif"/.test(svg.svg) && /font-weight="900"/.test(svg.svg))

// missing font
await page.evaluate(() => window.__gt.store.getState().patchEffect(window.__gt.store.getState().settings.effects[0].id, { font: 'No Such Font' }))
await page.waitForTimeout(200)
check('a font that is not available is flagged', await page.getByTestId('font-warning').isVisible())
check('and the text is still drawn (fallback)', meanDiff(bare, await pictureAt(page)) > 1)

// uploads
await page.getByTestId('font-file').setInputFiles(fontFile)
await page.waitForTimeout(500)
t = await textOf(page)
check('an uploaded font file is added and selected', t.font === 'erode-400', t.font)
check('and ready to draw: no warning', (await fontStatus(page, 'erode-400')) === 'ready' && (await page.getByTestId('font-warning').count()) === 0)
const uploaded = await pictureAt(page)
const notAFont = path.join(outDir, 'bad.ttf')
fs.writeFileSync(notAFont, 'this is not a font')
await page.getByTestId('font-file').setInputFiles(notAFont)
check('a file that is not a font is refused with a message', await page.getByText(/isn't a font/).first().isVisible({ timeout: 4000 }).catch(() => false))
check('and the selected font does not change', (await textOf(page)).font === 'erode-400')
await card(page).getByRole('combobox', { name: 'Font', exact: true }).click()
await card(page).getByRole('combobox', { name: 'Font', exact: true }).fill('erode')
check('uploaded fonts are listed under Uploaded', (await page.locator('[data-slot="combobox-label"]').allInnerTexts()).includes('Uploaded'))
await page.keyboard.press('Escape')

// the upload survives a reload (IndexedDB), and the document with it
await page.waitForTimeout(600)
await page.reload()
await page.waitForFunction(() => window.__gt, null, { timeout: 30_000 })
await page.waitForTimeout(800)
check('after a reload the document still uses the uploaded font', (await textOf(page)).font === 'erode-400')
check('and the font is listed again', await page.evaluate(() => window.__gt.fonts.useFonts.getState().uploaded.some((f) => f.name === 'erode-400')))
await page.evaluate(() => window.__gt.store.getState().expandEffect(window.__gt.store.getState().settings.effects[0].id))
const afterReload = await pictureAt(page)
check('and the picture is the same as before the reload', meanDiff(uploaded, afterReload) < 0.01, `diff ${meanDiff(uploaded, afterReload).toFixed(4)}`)
await page.getByRole('button', { name: 'Remove erode-400' }).click()
await page.waitForTimeout(300)
check('uploaded fonts can be removed', (await page.evaluate(() => window.__gt.fonts.useFonts.getState().uploaded.length)) === 0 && (await page.getByTestId('font-warning').isVisible()))

// installed fonts (Local Font Access): stubbed, since a headless browser can't grant the permission
await context.addInitScript(() => {
  window.queryLocalFonts = async () => [
    { family: 'Stub Family', fullName: 'Stub Family Bold', postscriptName: 'StubFamily-Bold', style: 'Bold', blob: async () => (await fetch('/fonts/erode-400.woff2')).blob() },
    { family: 'Stub Family', fullName: 'Stub Family Italic', postscriptName: 'StubFamily-Italic', style: 'Italic', blob: async () => (await fetch('/fonts/erode-400.woff2')).blob() },
  ]
})
await page.reload()
await page.waitForFunction(() => window.__gt, null, { timeout: 30_000 })
await page.waitForTimeout(800)
await page.evaluate(() => {
  const st = window.__gt.store.getState()
  st.patchEffect(st.settings.effects[0].id, { font: 'Satoshi Bold' })
  st.expandEffect(st.settings.effects[0].id)
})
const installedButton = page.getByRole('button', { name: 'Use installed fonts' })
check('where the browser can list installed fonts there is a button for it', await installedButton.isVisible())
await installedButton.click()
await page.waitForFunction(() => window.__gt.fonts.useFonts.getState().local.length === 2)
check('using it lists them under This computer', (await page.getByRole('button', { name: /Refresh installed fonts \(2\)/ }).isVisible()))
await card(page).getByRole('combobox', { name: 'Font', exact: true }).click()
await card(page).getByRole('combobox', { name: 'Font', exact: true }).fill('stub family b')
await page.getByRole('option', { name: 'Stub Family Bold' }).click()
await waitReady(page, 'Stub Family Bold')
check('an installed font can be picked and loads', (await textOf(page)).font === 'Stub Family Bold')
const stubSvg = await page.evaluate(() => window.__gt.buildSvg(window.__gt.store.getState().settings, 100, 62).svg)
check('SVG names the installed family and its weight, not the face name', /font-family="'Stub Family', sans-serif"/.test(stubSvg) && /font-weight="700"/.test(stubSvg))
check('installed fonts are not saved in the document, only their name', (await textOf(page)).font === 'Stub Family Bold')

// several texts at once, and hiding the stack
await page.evaluate(() => {
  const { addEffect } = window.__gt.store.getState()
  addEffect('text')
  const st = window.__gt.store.getState()
  st.patchEffect(st.settings.effects.at(-1).id, { text: 'Second', y: 0.8 })
})
await page.waitForTimeout(300)
check('every enabled text has its own handle', (await page.getByTestId('text-handle').count()) === 2)
check('and the new one is a separate effect with its own text', (await settingsOf(page)).effects.filter((e) => e.kind === 'text').map((e) => e.text).join('|') === 'Hello\nWorld|Second')
await page.evaluate(() => window.__gt.store.getState().setEffectsHidden(true))
await page.waitForTimeout(200)
check('hiding the effects hides the text handles with them', (await page.getByTestId('text-handle').count()) === 0)
await page.evaluate(() => window.__gt.store.getState().setEffectsHidden(false))
await page.screenshot({ path: path.join(outDir, `desktop-${backend}.png`) })
check('no console errors (desktop)', errors.length === 0, errors.slice(0, 3).join(' | '))

// ------------------------------------------------------------------------------------------------ phone
const phone = await openApp(browser, backend, { viewport: { width: 390, height: 844 }, contextOptions: { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } })
const mp = phone.page
await mp.waitForSelector('[data-testid=mobile-app]', { timeout: 20_000 })
await mp.waitForSelector('[data-testid=artboard] canvas', { timeout: 20_000 })
await mp.waitForTimeout(500)
await mp.getByRole('tab', { name: 'Effects' }).tap()
await mp.getByTestId('add-effect').tap()
await mp.getByTestId('effect-kinds').getByRole('button', { name: /^Text/ }).tap()
await mp.waitForTimeout(500)
check('on a phone, Text is in the add-effect list and opens its pane', await mp.getByTestId('text-content').isVisible())
check('with the font picker in it', await mp.getByRole('combobox', { name: 'Font' }).isVisible())
await mp.getByTestId('text-content').fill('Phone')
check('typing works there too', (await textOf(mp)).text === 'Phone')
await mp.getByRole('tab', { name: 'Colors' }).tap()
await mp.waitForTimeout(400)
const mh = mp.getByTestId('text-handle')
check('the text handle is on the canvas', await mh.isVisible())
const mb = await mh.boundingBox()
const cdp = await phone.context.newCDPSession(mp)
const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
const [sx, sy] = [mb.x + mb.width / 2, mb.y + mb.height / 2]
const startAt = await textOf(mp)
await send('touchStart', sx, sy)
for (let i = 1; i <= 10; i++) {
  await send('touchMove', sx + i * 4, sy - i * 3)
  await mp.waitForTimeout(16)
}
await send('touchEnd')
await mp.waitForTimeout(300)
const movedAt = await textOf(mp)
check('dragging it with a finger moves the text', movedAt.x > startAt.x && movedAt.y < startAt.y, `x ${startAt.x.toFixed(3)}→${movedAt.x.toFixed(3)} y ${startAt.y.toFixed(3)}→${movedAt.y.toFixed(3)}`)
check('and a drag does not open the sheet under the finger', !(await mp.getByTestId('text-content').isVisible()))
await mh.tap()
await mp.waitForTimeout(500)
check('tapping the handle opens that text in the Effects tab', await mp.getByTestId('text-content').isVisible() && (await mp.getByRole('tab', { name: 'Effects' }).getAttribute('aria-selected')) === 'true')
const sheet = await mp.getByTestId('sheet').boundingBox()
const art = await mp.getByTestId('artboard').boundingBox()
check('the sheet still stays under the canvas', sheet.y >= art.y + art.height - 2, `sheet top ${sheet.y}, canvas bottom ${art.y + art.height}`)
await mp.screenshot({ path: path.join(outDir, `phone-${backend}.png`) })
check('no console errors (phone)', phone.errors.length === 0, phone.errors.slice(0, 3).join(' | '))

await browser.close()
process.exit(finish())
