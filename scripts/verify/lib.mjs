import { chromium } from 'playwright'

/** The dev server to test. `npm run dev` in the app prints the real port; it is not always 5173. */
export const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:5173').replace(/\/$/, '')

/**
 * Headless Chromium can run WebGPU on SwiftShader (software) with these flags, so shaders are
 * exercised for real. It cannot *present* a WebGPU canvas to the compositor, though, so screenshots
 * of the on-screen canvas are blank on the WebGPU backend. Use the WebGL2 backend for anything
 * that looks at the page, and `window.__gt.renderPixels` for WebGPU pixels.
 */
const ARGS = {
  webgpu: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=swiftshader', '--use-webgpu-adapter=swiftshader', '--ignore-gpu-blocklist'],
  webgl: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
}

export const launch = (backend, extraArgs = []) => chromium.launch({ args: [...ARGS[backend], ...extraArgs] })

/** Opens the app and waits for the dev hook (`window.__gt`, only present in `npm run dev`). */
export async function openApp(browser, backend, { viewport = { width: 1440, height: 900 }, acceptDownloads = false, contextOptions = {} } = {}) {
  const context = await browser.newContext({ viewport, acceptDownloads, ...contextOptions })
  const page = await context.newPage()
  const errors = []
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const text = m.text()
    // Vite re-optimising dependencies, and external requests (fonts) blocked in sandboxes.
    if (/Outdated Optimize Dep|ERR_CERT|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_CONNECTION/.test(text)) return
    errors.push(text.slice(0, 300))
  })
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)))
  await page.goto(`${BASE_URL}/${backend === 'webgl' ? '?backend=webgl' : ''}`)
  await page.waitForFunction(() => window.__gt, null, { timeout: 30_000 })
  return { page, errors, context }
}

export function createChecker() {
  let failures = 0
  return {
    check(name, ok, detail = '') {
      console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`)
      if (!ok) failures++
    },
    finish() {
      console.log(failures === 0 ? '\nALL PASSED' : `\n${failures} FAILED`)
      return failures === 0 ? 0 : 1
    },
  }
}
