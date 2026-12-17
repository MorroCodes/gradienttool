/**
 * PWA / offline verification against the PRODUCTION build (service workers are disabled in dev).
 *
 *   npm run build            (in the app root)
 *   node pwa.mjs
 *
 * Serves dist/ itself on a free port. Proves, with real browser behaviour:
 *   - the web app manifest is valid and its icons exist at the declared sizes
 *   - the service worker installs and precaches the app
 *   - the app loads, renders and EXPORTS (PNG, AVIF which needs the WASM worker, SVG, and a GIF, WebM and MP4 clip) with the network switched off
 *   - an updated service worker shows an update prompt and only takes over when the user asks
 *   - the hot-linked Fontshare font is cached at runtime (tested against a local stand-in for Fontshare,
 *     see below) and is still there offline
 *   - the phone layout (a lazily loaded chunk) loads and works offline
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { createChecker, launch } from './lib.mjs'

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist')
if (!fs.existsSync(path.join(dist, 'sw.js'))) {
  console.error('dist/sw.js not found. Run `npm run build` in the app root first.')
  process.exit(2)
}
const outDir = process.env.OUT_DIR ?? path.join(os.tmpdir(), 'gradienttool-pwa')
fs.mkdirSync(outDir, { recursive: true })

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }

// Plain static hosting. `serverVersion` lets the test publish a "new deployment" by changing sw.js.
let serverVersion = 1
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  const file = path.join(dist, url.pathname === '/' ? 'index.html' : url.pathname)
  const target = fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(dist, 'index.html')
  let body = fs.readFileSync(target)
  if (target.endsWith(`${path.sep}sw.js`) && serverVersion > 1) body = Buffer.concat([body, Buffer.from(`\n// deployment ${serverVersion}\n`)])
  res.writeHead(200, { 'Content-Type': MIME[path.extname(target)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' })
  res.end(body)
})
await new Promise((resolve) => server.listen(0, resolve))
const origin = `http://localhost:${server.address().port}`

// Stand-in for Fontshare so the runtime font caching can be tested without internet access. The test
// browser resolves the two Fontshare hostnames to this HTTPS server (self-signed certificate, accepted
// only by this throwaway browser). The "font" is one of the app's own woff2 files.
const tlsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gradienttool-tls-'))
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=fontshare-test', '-keyout', path.join(tlsDir, 'key.pem'), '-out', path.join(tlsDir, 'cert.pem')], { stdio: 'ignore' })
const fontFile = fs.readdirSync(path.join(dist, 'assets')).find((f) => /jetbrains-mono-latin-wght.*\.woff2$/.test(f))
const fontHits = { css: 0, font: 0 }
const fontshare = https.createServer({ key: fs.readFileSync(path.join(tlsDir, 'key.pem')), cert: fs.readFileSync(path.join(tlsDir, 'cert.pem')) }, (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*' }
  if (req.headers.host?.startsWith('api.fontshare.com')) {
    fontHits.css++
    res.writeHead(200, { 'Content-Type': 'text/css', ...cors })
    res.end("@font-face{font-family:'General Sans';font-weight:400 700;font-display:swap;src:url(https://cdn.fontshare.com/wf/test/general-sans.woff2) format('woff2')}")
  } else {
    fontHits.font++
    res.writeHead(200, { 'Content-Type': 'font/woff2', 'Cache-Control': 'public, max-age=31536000', ...cors })
    res.end(fs.readFileSync(path.join(dist, 'assets', fontFile)))
  }
})
await new Promise((resolve) => fontshare.listen(0, resolve))
const fsPort = fontshare.address().port

const { check, finish } = createChecker()
const browser = await launch('webgl', ['--ignore-certificate-errors', `--host-resolver-rules=MAP api.fontshare.com 127.0.0.1:${fsPort},MAP cdn.fontshare.com 127.0.0.1:${fsPort}`])
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
const page = await context.newPage()
const failedSameOrigin = []
page.on('requestfailed', (r) => r.url().startsWith(origin) && failedSameOrigin.push(`${r.failure()?.errorText} ${r.url()}`))

// ---- first visit: install ---------------------------------------------------------------------
await page.goto(`${origin}/?backend=webgl`)
await page.getByText('Ready to work offline').waitFor({ timeout: 60_000 })
check('first visit installs the service worker and announces offline readiness', true)

const manifestHref = await page.evaluate(() => document.querySelector('link[rel=manifest]')?.href)
check('page links a web app manifest', !!manifestHref, manifestHref)
const manifest = await (await fetch(manifestHref)).json()
check('manifest is installable (name, standalone, start_url, scope)', manifest.name && manifest.short_name && manifest.display === 'standalone' && manifest.start_url && manifest.scope, `${manifest.name} / ${manifest.display}`)
check('manifest declares colours', /^#/.test(manifest.theme_color) && /^#/.test(manifest.background_color))
let iconsOk = true
const purposes = new Set()
for (const icon of manifest.icons) {
  const png = Buffer.from(await (await fetch(new URL(icon.src, manifestHref))).arrayBuffer())
  const m = await sharp(png).metadata()
  const [w, h] = icon.sizes.split('x').map(Number)
  if (m.format !== 'png' || m.width !== w || m.height !== h) iconsOk = false
  purposes.add(icon.purpose)
}
check('every manifest icon is a PNG of the declared size', iconsOk, manifest.icons.map((i) => i.sizes).join(', '))
check('there are 192px and 512px icons and a maskable one', manifest.icons.some((i) => i.sizes === '192x192') && manifest.icons.some((i) => i.sizes === '512x512') && purposes.has('maskable'))

const precached = await page.evaluate(async () => {
  const names = await caches.keys()
  const urls = []
  for (const n of names) if (/precache/.test(n)) urls.push(...(await (await caches.open(n)).keys()).map((r) => new URL(r.url).pathname))
  return urls
})
check('precache holds the app shell, renderer chunk, phone layout, AVIF WASM and the video and GIF encoders', ['/index.html', 'Scene-', 'MobileApp-', 'avif_enc-', '.wasm', 'avif.worker', 'video-', 'gif.worker'].every((part) => precached.some((u) => u.includes(part))), `${precached.length} entries`)

const generalSansLoaded = () => page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'General Sans' && f.status === 'loaded'))
await page.waitForFunction(() => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'General Sans' && f.status === 'loaded'), null, { timeout: 15_000 })
check('General Sans loads from Fontshare on the first (uncontrolled) visit', await generalSansLoaded())

// ---- offline ----------------------------------------------------------------------------------
await page.reload() // the next navigation is controlled by the worker
check('page is controlled by the service worker', await page.evaluate(() => !!navigator.serviceWorker.controller))
// Only a controlled page's font requests pass through the worker, so they are cached from the second visit on.
await page.waitForFunction(async () => (await caches.has('fontshare-fonts')) && (await (await caches.open('fontshare-fonts')).keys()).length > 0 && (await caches.has('fontshare-css')), null, { timeout: 15_000 })
check('the font stylesheet and font files are cached at runtime once the worker controls the page', true, `${fontHits.css} css + ${fontHits.font} font requests reached the fake Fontshare`)
await page.waitForTimeout(500)

await context.setOffline(true)
failedSameOrigin.length = 0
await page.reload()
await page.getByTestId('sidebar').waitFor({ timeout: 30_000 })
check('the app loads with the network off', await page.getByTestId('artboard').isVisible())
check('the toolbar shows an Offline indicator', await page.getByTestId('offline-badge').isVisible())
await page.waitForFunction(() => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'General Sans' && f.status === 'loaded'), null, { timeout: 15_000 }).catch(() => {})
check('General Sans is still available offline (served from the runtime cache)', await generalSansLoaded())
// The badge reads "…" until the lazy renderer chunk has loaded and picked a backend.
await page.waitForFunction(() => /webgl|webgpu/i.test(document.querySelector('[data-testid=backend-badge]')?.textContent ?? ''), null, { timeout: 30_000 })
check('the renderer (lazy chunk) loads offline', (await page.getByTestId('backend-badge').innerText()).length > 1, await page.getByTestId('backend-badge').innerText())

// Editing works and persists offline.
await page.getByTestId('presets').click()
await page.getByRole('menuitem', { name: 'Dream Dither' }).click()
await page.waitForTimeout(600)
const autosaved = await page.evaluate(() => JSON.parse(localStorage.getItem('gradienttool:doc:v1') ?? '{}').effects?.some((e) => e.kind === 'dither'))
check('edits and autosave work offline', autosaved === true)

// The bundled text fonts are precached files of this origin: a Text effect draws in them with the network off.
await page.getByTestId('add-effect').click()
await page.getByTestId('add-effect-dialog').getByRole('button', { name: /^Text/ }).click()
await page.waitForFunction(() => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Satoshi Bold' && f.status === 'loaded'), null, { timeout: 15_000 }).catch(() => {})
check('a bundled text font loads offline (precached)', await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Satoshi Bold' && f.status === 'loaded')))
check('and the text panel shows no font warning', (await page.getByTestId('font-warning').count()) === 0)
await page.getByRole('button', { name: /^Delete Text/ }).click()

const download = async (trigger, name) => {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), trigger()])
  const file = path.join(outDir, name + path.extname(d.suggestedFilename()))
  await d.saveAs(file)
  return file
}
const png = await download(() => page.getByTestId('download').click(), 'offline')
const pm = await sharp(png).metadata()
check('PNG export works offline', pm.format === 'png' && pm.width === 1600, `${pm.width}x${pm.height}`)

await page.getByRole('button', { name: 'Format AVIF' }).click()
const avif = await download(() => page.getByTestId('download').click(), 'offline-avif')
const am = await sharp(avif).metadata()
check('AVIF export works offline (WASM worker served from cache)', am.format === 'heif' && am.compression === 'av1' && am.width === 1600, `${am.format}/${am.compression}`)

await page.getByRole('combobox', { name: 'SVG type' }).click()
await page.getByRole('option', { name: 'Vector approximation' }).click()
const svg = fs.readFileSync(await download(() => page.getByTestId('download-svg').click(), 'offline-svg'), 'utf8')
check('SVG export works offline', svg.startsWith('<svg'))

// Video and GIF: the muxer chunk and the GIF worker must be precached too. (No dev hook in a production build, so the
// animation is set up through the UI: one clock, a short clip, the smallest GIF.)
await page.getByRole('button', { name: 'Animate Position X' }).first().click()
await page.getByLabel('Duration value').fill('1')
await page.getByLabel('Duration value').press('Enter')
await page.getByRole('button', { name: 'Animation format GIF' }).click()
await page.getByRole('button', { name: 'GIF size 0.25×' }).click()
await page.getByRole('button', { name: 'GIF frame rate 10' }).click()
const gif = await download(() => page.getByTestId('motion-download').click(), 'offline-gif')
const gm = await sharp(gif, { animated: true }).metadata()
check('GIF export works offline (encoder worker served from cache)', gm.format === 'gif' && gm.pages === 10 && gm.loop === 0, `${gm.format} ${gm.pages} frames`)
await page.getByRole('button', { name: 'Animation format WebM' }).click()
const webm = fs.readFileSync(await download(() => page.getByTestId('motion-download').click(), 'offline-webm'))
check('WebM export works offline', webm.length > 1000 && webm.readUInt32BE(0) === 0x1a45dfa3, `${webm.length} bytes`)
await page.getByRole('button', { name: 'Animation format MP4' }).click()
const mp4 = fs.readFileSync(await download(() => page.getByTestId('motion-download').click(), 'offline-mp4'))
check('MP4 export works offline', mp4.length > 1000 && mp4.subarray(4, 8).toString('latin1') === 'ftyp', `${mp4.length} bytes`)
check('nothing from this origin failed to load while offline', failedSameOrigin.length === 0, failedSameOrigin.slice(0, 3).join(' | '))

// ---- updates ----------------------------------------------------------------------------------
await context.setOffline(false)
await page.reload()
await page.getByTestId('sidebar').waitFor()
await page.evaluate(() => (window.__beforeUpdate = true))
const scriptBefore = await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)

serverVersion = 2 // a new deployment: the service worker file now differs
await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update())
await page.getByText('A new version is available').waitFor({ timeout: 30_000 })
check('a new deployment shows an update prompt', true)
await page.waitForTimeout(1500)
check('the page keeps running the old version until the user chooses (no surprise reload)', await page.evaluate(() => window.__beforeUpdate === true))

await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Reload' }).click()])
await page.getByTestId('sidebar').waitFor()
check('pressing Reload activates the new version', await page.evaluate(() => window.__beforeUpdate !== true))
check('the new worker is in control after reloading', (await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)) === scriptBefore)
check('the user\'s document survived the update', await page.evaluate(() => JSON.parse(localStorage.getItem('gradienttool:doc:v1') ?? '{}').effects?.some((e) => e.kind === 'dither')))

// ---- the phone layout is a lazy chunk: it must work offline too -------------------------------
{
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const p = await phone.newPage()
  await p.goto(origin)
  await p.getByText('Ready to work offline').waitFor({ timeout: 60_000 })
  await p.getByTestId('mobile-app').waitFor()
  await p.evaluate(async () => (await navigator.serviceWorker.ready) && true)
  await phone.setOffline(true)
  await p.reload()
  await p.getByTestId('mobile-app').waitFor({ timeout: 30_000 })
  await p.getByTestId('artboard').waitFor()
  check('the phone layout loads with the network off', await p.getByTestId('tab-bar').isVisible())
  await p.getByTestId('m-layer-row').first().getByTestId('row-open').tap()
  check('the phone UI is usable offline', await p.getByRole('slider', { name: 'Feather' }).isVisible())
  await p.getByRole('button', { name: 'Back' }).tap()
  await p.getByRole('button', { name: 'More' }).tap()
  await p.getByTestId('offline-badge').waitFor({ timeout: 5000 })
  check('the menu shows the offline badge', true)
  await phone.close()
}

await browser.close()
server.close()
fontshare.close()
fs.rmSync(tlsDir, { recursive: true, force: true })
process.exit(finish())
