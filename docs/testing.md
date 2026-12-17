# Testing and verification

Three layers, from fast to thorough. Use all three for anything that touches rendering.

| Layer | Command | Catches |
|---|---|---|
| Types + lint | `npm run typecheck`, `npm run lint` | missing `switch` cases, bad props |
| Unit tests (vitest, node) | `npm test` | state, history, normalisation/migration, SVG generation, export sizing, AVIF encoding (the real WASM encoder runs in node), export-pref migration, preview tiers, benchmark picker, shader-rebuild rules (including that no animated value can rebuild one), preset data, easing curves, keyframe evaluation and `resolveSettings`, timeline normalisation, the keyframe edit/arm/disarm/cascade store actions, transport, timeline layout and phone sheet maths |
| Browser harness (`scripts/verify/`) | see below | shaders, UI behaviour, real downloads, WebGPU-vs-WebGL2 parity, effect order |

## Unit tests

`src/**/*.test.ts`, node environment. **No GPU in node**, so GPU code can't be exercised here. Instead, decisions are extracted into pure functions and tested: `topologyKey` (what triggers a shader rebuild), `pickTier`/`startingCeiling` (benchmark), `exportSize`, `previewPixelRatio`, `matchPreset`, `dropIndex`, `buildSvg`. When you add rendering logic, look for the pure decision inside it and test that.

Worth knowing: `lens.test.ts` checks the lens maths (`lensParams`/`lensSample` mirror the shader): identity at zero, centre fixed, no sampling outside the frame at zoom ≥ 1 (with the background repeating) for any aspect/centre, strictly increasing radius at any strength, and the clip/no-fill behaviour when the background doesn't repeat. `engine.test.ts` is the guard for "dragging a slider never recompiles"; `store.test.ts` covers undo coalescing and the effect-stack actions; `mobile/*.test.ts` and `hooks/useLayoutMode.test.ts` cover the phone layout's decisions (sheet heights with the 40% rule swept over every screen height, snap on release, navigation reducer, tab summaries, reorder geometry, layout mode). `normalize.test.ts` covers migration of the pre-stack document format.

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
| `node e2e.mjs [webgl\|webgpu]` | 179 UI checks (desktop layout): layout, **scrollbars** (the timeline, the right sidebar and the Add effect modal share the left sidebar's scroll component; its bars follow content that grows or shrinks; the timeline's bars are the more visible "prominent" variant and sit above the playhead and keys), **section title icons** (the five titles carry the phone tab bar's icons, left of the text), **pointer cursors** (buttons, select triggers and options, checkboxes, toggle items and sliders show the right cursor; grips keep `grab`; disabled buttons no pointer), effect stack (the add-effect modal with an icon and a short description per kind, add, duplicate, repeat, drag-drop, arrow-key reorder, toggle, delete, undo), the lens panel, hide/show all effects (including a real render before/after through the export path), **animation** (the timeline never covers the canvas, the clock arms a row, ruler scrubbing, editing an armed slider adds a keyframe and leaves the static value alone, controls and colour handles follow the playhead, every easing is offered and changes the in-between value, retiming by typing / double-click / drag / Delete, playback and the keyboard shortcuts, pause-on-edit, effect clocks, a shorter timeline keeping its keys, clock off baking the value, undo, collapse and hide, easing inheritance (a new key starts with the easing of the key before it; a new property is linear), snapping (on by default at 10 per second, Shift bypass, off for exact placement and remembered, a coarser grid), folding groups with grey summary keyframes (and unfolding when a clock is turned on inside one), playback stopping when the last clock goes, gestures that once keyed or moved the wrong thing (a double-click on an off-grid keyframe, keyboard nudges next to a neighbour, arrow keys on a colour handle whose X is animated; each was checked to fail with its fix reverted), and that at 1280px and 1100px wide windows the toolbar and timeline fit the narrow column between the sidebars; the picture is read through the export path, and the playback-moves-the-preview check uses canvas screenshots only on WebGL2), colours (handle drag, add/dup/hide/delete), artboard resize (corner, Shift-lock), size presets, quality select, presets, every export format as a **real download** decoded with sharp (PNG at 2x, JPEG, WebP, AVIF checked to be a real AV1 file, transparent PNG and AVIF, both SVG kinds from the separate SVG panel), the migration of old saved export prefs, that the dev server registers no service worker, and no console errors. Writes downloads and a screenshot to `$OUT_DIR` (default: OS temp dir). |
| `node mobile.mjs [webgl\|webgpu]` | 256 checks of the phone layout in touch-emulated Chromium (`isMobile`, `hasTouch`). **`canvasClear`** asserts the hard rule in every sheet state (half, tall, closed, detail pane, add-effect pane, keyboard open) at 390x844, 360x640, 320x568 and 768x1024, **also with the scrub strip showing, in every tab and with a keyframe pane open**, and in landscape (844x390, side dock, with and without the strip): the artboard and its resize handles sit inside the canvas region, a 3x3 grid of `elementFromPoint` over the artboard never hits the sheet or tab bar, the canvas keeps >= 40% of the shared space, nothing scrolls the page. Also: tabs and indicators, handle drag/tap/flick, detail panes (slider edits the store, back arrow, handle-tap switches colour, undo closes a pane whose item vanished), add-effect flow, touch reorder of colours and effects (CDP), keyboard reorder, pinch/pan/double-tap, corner-handle resize by touch, hide-interface, the right-hand menu (preset, randomise, handles, quality, save, load, reset, Escape/close), a real PNG export from the Export tab, on-screen keyboard emulation, desktop unaffected, narrow mouse windows, and **animation by touch** (a full-size clock target and snap toggle, folding group titles with grey keyframes, an easing carried on to the next key, scrubbing the strip and a lane with CDP touch drags, diamonds that open a pane and can be dragged, easing chips, one-frame steps, delete, play/pause, clock off removing the strip). |
| `node pwa.mjs` | 27 offline/PWA checks against the **production build** (run `npm run build` first; it serves `dist/` itself, so no dev server). Valid manifest and real icons at the declared sizes; the service worker installs and the precache holds the shell, renderer chunk and AVIF WASM; with the network switched off the app reloads, renders, autosaves and exports PNG, AVIF (WASM worker) and SVG; an updated `sw.js` produces the update prompt, the page is *not* reloaded until the user clicks Reload, and the document survives the update. Also checks the Fontshare runtime cache against a local stand-in (see below). |
| `node parity.mjs [--out DIR] [--sheet]` | Renders 44 stacks through the export path on WebGPU and WebGL2 and asserts they match (< 0.5/255 mean difference; real results are ~0.001). Also asserts: effect order changes the picture, a repeated effect stacks, a warp 2D or lens at the top of the stack (folded into the gradient) equals the same effect as a post-pass, a hidden stack renders identically to an empty one (also when its leading effects would have been folded), and **animation**: a keyframed document at `t = 0` equals the plain one, frames change as time passes, a frame at `t` equals the same values rendered as a plain still (on both backends: this is "preview = export" for animation), animated *frost* never leaves the cheap shader, and an animated frame at 400px and 1600px agrees as well as a still does. `--out` saves PNGs, `--sheet` builds contact sheets you can look at. |

Both print `PASS`/`FAIL` lines and exit non-zero on failure.

### What headless Chromium can and cannot do (important)

- WebGPU **shaders run** (SwiftShader software adapter, flags in `lib.mjs`), so `window.__gt.renderPixels(...)` gives real WebGPU pixels.
- WebGPU **canvas presentation does not work** headless: even a raw `clear to red` on a WebGPU canvas is blank in screenshots, in both the old and new headless modes. **Never judge the on-screen preview from a WebGPU screenshot.** For screenshots or anything that inspects the page, use `backend=webgl` (`?backend=webgl`).
- Software rendering is slow (hundreds of ms per frame): benchmark results in this environment (`software: true`, tier `low`) say nothing about real GPUs.
- The headless shell may miss `libasound.so.2`. Without root, `apt-get download libasound2t64`, `dpkg -x` it somewhere and point `LD_LIBRARY_PATH` at its `usr/lib/x86_64-linux-gnu`.
- External requests (the Fontshare stylesheet) can fail with certificate errors in locked-down networks; `lib.mjs` ignores `ERR_CERT*`/DNS console errors for that reason. Don't bypass TLS verification to "fix" it.

### Gotchas that cost time

- **Port**: Vite uses the first free port. If another dev server for the project is already running, a second `npm run dev` refuses to start (command lock). Test against the one that exists (`BASE_URL`), don't kill processes you didn't start.
- **Touch input** (`mobile.mjs`): Playwright's `touchscreen` can only tap, so drags and pinches use CDP `Input.dispatchTouchEvent` (`touchStart` / `touchMove` / `touchEnd`, one entry per finger in `touchPoints`). Keep every point **inside the viewport**: Chromium drops touch moves outside it, which looks like "the drag did nothing". A `pointercancel` straight after `gotpointercapture` means the browser took the touch for scrolling, i.e. `touch-action` is not `none` on that element (see `AGENTS.md` invariant 15). `locator.tap()` needs `hasTouch`. Rows have a `row-open` test id because the grip is the first button in a row.
- **Taps right after a scripted drag are swallowed**: Chromium drops a tap that lands within ~400 ms of a CDP touch drag (it looks like the app ignored the tap, with `pointerdown`/`pointerup` but no `click`). Wait 500 ms after a `drag()` before tapping. Real users are slower than that.
- **The on-screen keyboard** can't be shown headless; the test focuses a field and shrinks the viewport (`setViewportSize`), which shrinks `visualViewport` like a real keyboard does.
- **Drag and drop**: HTML5 DnD in Playwright (`dragTo`) works, but dragging across a scrolling container or to an off-screen element is flaky and can leave a drag session open that breaks later steps. `e2e.mjs` collapses the Colors section so the first effect cards are visible.
- **Testing the Fontshare font offline without internet**: `pwa.mjs` starts a local HTTPS server and launches its (throwaway) Chromium with `--host-resolver-rules=MAP api.fontshare.com …,MAP cdn.fontshare.com …` and `--ignore-certificate-errors`, so the real service-worker code paths and URL patterns run unchanged. The "font" it serves is one of the app's own woff2 files. Don't copy those flags into anything that touches real sites.
- **Service worker timing**: the first visit installs the worker but the page isn't controlled until the next navigation, so tests that need the worker (offline, runtime caching) reload once first. `context.setOffline(true)` makes navigations fall through to the worker, which is exactly the behaviour under test. Service workers are production-only, so none of this applies to the dev server.
- **sharp reports AVIF as `format: 'heif'`, `compression: 'av1'`**, not `avif`.
- **Popups render a tick late**: after clicking a Select/Dropdown, wait for an `option`/`menuitem` (the add-effect modal is a `dialog`: wait for it, then click a button inside) before asserting on the list.
- **Select options** in Base UI have role `option`; accessible names of sliders come from the thumb input (`aria-label` forwarded in `slider.tsx`).
- The dev server re-optimises dependencies after `npm install`; that produces transient 504 "Outdated Optimize Dep" console errors, which the harness ignores.

### Looking at results

Rendering changes can't be verified by numbers alone. After a visual change run `node parity.mjs --out /tmp/parity --sheet` and open `sheet-webgpu.png`. For a regression check of a refactor, render the same settings before and after and diff them (mean absolute difference over RGB; ~0 means identical, grain/random effects need the same seed and stack position).

### Resolution independence

For animation this is scripted in `parity.mjs` (an animated frame vs the same values as a still, at both sizes). For everything else the claim "preview equals export" can be checked by rendering one document at 400px and 1600px wide via `renderPixels`, downscaling the large one with sharp (lanczos3) and comparing: continuous effects (warps, glow, fluted, chromatic, vignette, glitch) differ by < 1/255 on average. Halftone legitimately differs (dots ~5px wide at 400px alias).

## When something looks wrong

1. Does it differ between WebGPU and WebGL2? Run `parity.mjs`. If only one backend is wrong, suspect a TSL feature that lowers differently (integer ops, `select` with vectors, `step` argument order) or a readback orientation issue.
2. Does it change with output size? Some constant isn't relative to height (invariant 2).
3. Does it change when only a slider moved? Something compile-time leaked into a uniform path or the other way round (`effectKey`).
4. Colours too dark/bright or banded? Check which space the code is in (linear premultiplied vs display); see "Colour pipeline" in `docs/architecture.md`.
