# Testing and verification

Three layers, from fast to thorough. Use all three for anything that touches rendering.

| Layer | Command | Catches |
|---|---|---|
| Types + lint | `npm run typecheck`, `npm run lint` | missing `switch` cases, bad props |
| Unit tests (vitest, node) | `npm test` | state, history, normalisation/migration, SVG generation, export sizing, AVIF encoding (the real WASM encoder runs in node), export-pref migration, preview tiers, benchmark picker, shader-rebuild rules, preset data |
| Browser harness (`scripts/verify/`) | see below | shaders, UI behaviour, real downloads, WebGPU-vs-WebGL2 parity, effect order |

## Unit tests

`src/**/*.test.ts`, node environment. **No GPU in node**, so GPU code can't be exercised here. Instead, decisions are extracted into pure functions and tested: `topologyKey` (what triggers a shader rebuild), `pickTier`/`startingCeiling` (benchmark), `exportSize`, `previewPixelRatio`, `matchPreset`, `dropIndex`, `buildSvg`. When you add rendering logic, look for the pure decision inside it and test that.

Worth knowing: `lens.test.ts` checks the lens maths (`lensParams`/`lensSample` mirror the shader): identity at zero, centre fixed, no sampling outside the frame at zoom ≥ 1 (with the background repeating) for any aspect/centre, strictly increasing radius at any strength, and the clip/no-fill behaviour when the background doesn't repeat. `engine.test.ts` is the guard for "dragging a slider never recompiles"; `store.test.ts` covers undo coalescing and the effect-stack actions; `normalize.test.ts` covers migration of the pre-stack document format.

## Browser harness (`scripts/verify/`)

Playwright + sharp, kept out of the app's dependencies (own `package.json`). It talks to a **running dev server** because it relies on the dev-only hook `window.__gt`.

### Setup

```bash
npm run dev                       # note the port Vite prints (not needed for pwa.mjs, which serves a production build)
cd scripts/verify
npm install
npx playwright install chromium   # also install system libs if the machine lacks them
export BASE_URL=http://localhost:<port>   # default is http://localhost:5173
```

### Scripts

| Script | What it does |
|---|---|
| `node e2e.mjs [webgl\|webgpu]` | 76 UI checks: layout, effect stack (add, duplicate, repeat, drag-drop, arrow-key reorder, toggle, delete, undo), the lens panel, colours (handle drag, add/dup/hide/delete), artboard resize (corner, Shift-lock), size presets, quality select, presets, every export format as a **real download** decoded with sharp (PNG at 2x, JPEG, WebP, AVIF checked to be a real AV1 file, transparent PNG and AVIF, both SVG kinds from the separate SVG panel), the migration of old saved export prefs, that the dev server registers no service worker, and no console errors. Writes downloads and a screenshot to `$OUT_DIR` (default: OS temp dir). |
| `node pwa.mjs` | 24 offline/PWA checks against the **production build** (run `npm run build` first; it serves `dist/` itself, so no dev server). Valid manifest and real icons at the declared sizes; the service worker installs and the precache holds the shell, renderer chunk and AVIF WASM; with the network switched off the app reloads, renders, autosaves and exports PNG, AVIF (WASM worker) and SVG; an updated `sw.js` produces the update prompt, the page is *not* reloaded until the user clicks Reload, and the document survives the update. Also checks the Fontshare runtime cache against a local stand-in (see below). |
| `node parity.mjs [--out DIR] [--sheet]` | Renders 33 stacks through the export path on WebGPU and WebGL2 and asserts they match (< 0.5/255 mean difference; real results are ~0.001). Also asserts: effect order changes the picture, a repeated effect stacks, and a warp 2D or lens at the top of the stack (folded into the gradient) equals the same effect as a post-pass. `--out` saves PNGs, `--sheet` builds contact sheets you can look at. |

Both print `PASS`/`FAIL` lines and exit non-zero on failure.

### What headless Chromium can and cannot do (important)

- WebGPU **shaders run** (SwiftShader software adapter, flags in `lib.mjs`), so `window.__gt.renderPixels(...)` gives real WebGPU pixels.
- WebGPU **canvas presentation does not work** headless: even a raw `clear to red` on a WebGPU canvas is blank in screenshots, in both the old and new headless modes. **Never judge the on-screen preview from a WebGPU screenshot.** For screenshots or anything that inspects the page, use `backend=webgl` (`?backend=webgl`).
- Software rendering is slow (hundreds of ms per frame): benchmark results in this environment (`software: true`, tier `low`) say nothing about real GPUs.
- The headless shell may miss `libasound.so.2`. Without root, `apt-get download libasound2t64`, `dpkg -x` it somewhere and point `LD_LIBRARY_PATH` at its `usr/lib/x86_64-linux-gnu`.
- External requests (the Fontshare stylesheet) can fail with certificate errors in locked-down networks; `lib.mjs` ignores `ERR_CERT*`/DNS console errors for that reason. Don't bypass TLS verification to "fix" it.

### Gotchas that cost time

- **Port**: Vite uses the first free port. If another dev server for the project is already running, a second `npm run dev` refuses to start (command lock). Test against the one that exists (`BASE_URL`), don't kill processes you didn't start.
- **Drag and drop**: HTML5 DnD in Playwright (`dragTo`) works, but dragging across a scrolling container or to an off-screen element is flaky and can leave a drag session open that breaks later steps. `e2e.mjs` collapses the Colors section so the first effect cards are visible.
- **Testing the Fontshare font offline without internet**: `pwa.mjs` starts a local HTTPS server and launches its (throwaway) Chromium with `--host-resolver-rules=MAP api.fontshare.com …,MAP cdn.fontshare.com …` and `--ignore-certificate-errors`, so the real service-worker code paths and URL patterns run unchanged. The "font" it serves is one of the app's own woff2 files. Don't copy those flags into anything that touches real sites.
- **Service worker timing**: the first visit installs the worker but the page isn't controlled until the next navigation, so tests that need the worker (offline, runtime caching) reload once first. `context.setOffline(true)` makes navigations fall through to the worker, which is exactly the behaviour under test. Service workers are production-only, so none of this applies to the dev server.
- **sharp reports AVIF as `format: 'heif'`, `compression: 'av1'`**, not `avif`.
- **Popups render a tick late**: after clicking a Select/Dropdown, wait for an `option`/`menuitem` before asserting on the list.
- **Select options** in Base UI have role `option`; accessible names of sliders come from the thumb input (`aria-label` forwarded in `slider.tsx`).
- The dev server re-optimises dependencies after `npm install`; that produces transient 504 "Outdated Optimize Dep" console errors, which the harness ignores.

### Looking at results

Rendering changes can't be verified by numbers alone. After a visual change run `node parity.mjs --out /tmp/parity --sheet` and open `sheet-webgpu.png`. For a regression check of a refactor, render the same settings before and after and diff them (mean absolute difference over RGB; ~0 means identical, grain/random effects need the same seed and stack position).

### Resolution independence

The claim "preview equals export" can be checked by rendering one document at 400px and 1600px wide via `renderPixels`, downscaling the large one with sharp (lanczos3) and comparing: continuous effects (warps, glow, fluted, chromatic, vignette, glitch) differ by < 1/255 on average. Halftone legitimately differs (dots ~5px wide at 400px alias).

## When something looks wrong

1. Does it differ between WebGPU and WebGL2? Run `parity.mjs`. If only one backend is wrong, suspect a TSL feature that lowers differently (integer ops, `select` with vectors, `step` argument order) or a readback orientation issue.
2. Does it change with output size? Some constant isn't relative to height (invariant 2).
3. Does it change when only a slider moved? Something compile-time leaked into a uniform path or the other way round (`effectKey`).
4. Colours too dark/bright or banded? Check which space the code is in (linear premultiplied vs display); see "Colour pipeline" in `docs/architecture.md`.
