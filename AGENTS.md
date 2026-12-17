# Gradient Tool — notes for agents

Browser tool for making glowing gradients: draggable colour blobs plus an ordered, repeatable stack of effects, rendered live with **WebGPU** (react-three-fiber + three.js TSL shaders, WebGL2 fallback) and exported as PNG/JPEG/WebP/SVG. Stack: Vite, React 19, TypeScript 7, Tailwind v4, shadcn/ui (Base UI flavour), zustand.

Read this file first; it is the map. Depth lives in `docs/`:

| Doc | Read it when |
|---|---|
| [`docs/architecture.md`](docs/architecture.md) | touching the renderer, effect stack, state, export or UI structure. Explains *why* things are the way they are. |
| [`docs/extending.md`](docs/extending.md) | adding an effect, layer shape, blend mode, size preset or export format (step-by-step checklists). |
| [`docs/testing.md`](docs/testing.md) | verifying a change. Covers the unit tests, the browser harness in `scripts/verify/`, and what headless Chromium can and cannot show. |
| [`README.md`](README.md) | user-facing feature list. Keep it in sync when behaviour changes. |

## Commands

```bash
npm install
npm run dev          # Vite; the port is printed and is NOT always 5173 (another server may hold it)
npm run build        # tsc -b && vite build
npm run typecheck    # tsc -p tsconfig.app.json --noEmit   (fast, use constantly)
npm run lint         # oxlint (shadcn files in src/components/ui warn about fast-refresh; ignore those)
npm test             # vitest, pure logic only (no GPU in node)
```

Browser verification is separate and needs a dev server: `scripts/verify/` (see `docs/testing.md`).
Add `?backend=webgl` to the URL to force the WebGL2 backend.

## Repo map

```
src/state/     types.ts (the data model), defaults.ts (presets, effect defaults), normalize.ts (validates untrusted input +
               migrates old documents), store.ts (zustand: document, undo/redo, prefs, UI flags), effects.ts, randomize.ts,
               animation.ts (resolveSettings, evaluateTrack, key helpers), easing.ts, oklab.ts, animatable.ts (what can be animated,
               range floors), playback.ts (playhead + timeline UI state, its own store), transport.ts (seek/play/step)
src/gl/        engine.ts (pass graph from the effect stack), nodes/* (TSL shader modules), color.ts, context.ts,
               tsl.ts (loosely-typed TSL facade), quality.ts + benchmark.ts (preview resolution), renderer.ts, Scene.tsx (R3F canvas)
src/export/    encode.ts, avif.ts + avif.worker.ts + avifClient.ts (AVIF via WASM worker), raster.ts (offscreen render + readback),
               exportImage.ts (exportImage / exportSvg orchestration), svg.ts, size.ts
src/ui/        Sidebar (Colors, Effects), RightSidebar (Canvas, Animation, Export), CentreColumn (canvas + timeline), Workspace (artboard, zoom/pan/pinch, resize handles),
               Toolbar, ColorHandles, EffectsPanel (drag-reorderable stack) + AddEffectDialog (desktop "Add effect" modal; the phone has its own pane), bound.tsx (store-bound form fields), sizePresets.ts,
               effectIcons.ts (one icon per effect kind), sectionIcons.ts (one icon per editing area: the phone's tab bar and the desktop section titles), documentActions.tsx (save/load/share/preset/reset shared by both layouts),
               AnimateButton.tsx (the clock) + useAnimated.ts (live animated values), AnimationPanel.tsx (duration, fps)
src/ui/timeline/ desktop timeline: TimelinePanel, TransportBar, TrackArea (ruler, playhead, foldable group rows, rows), KeyDiamond + useScrub +
               GroupKeys + SnapToggle (shared with the phone), KeyframeInspector, EasingGlyph, NumberBox; pure + unit-tested: timelineLayout.ts, rows.ts; transportKeys.ts
src/ui/mobile/ the phone layout (lazy chunk): MobileApp (shell), Sheet (editing sheet + pane stack), TabBar, ColorsSheet, EffectsSheet,
               TimelineSheet (lanes + keyframe pane), ScrubStrip, CanvasExportSheets, MenuDrawer (right drawer), FloatingControls,
               SortableList (touch reorder); pure + unit-tested: sheetLayout.ts, mobileNav.ts (reducer + tiny zustand store),
               tabSummaries.ts, reorder.ts
src/hooks/     useLayoutMode (desktop | bottom | side), useVisibleViewport (on-screen keyboard), useAppShortcuts, useAdaptiveInteraction,
               usePlaybackLoop
src/components/ui/   shadcn components (generated, a few hand-edited, see below)
src/pwa.ts           service worker registration + update prompt, install-prompt capture, online status hook
public/              favicon, icons/ (PWA icons), apple-touch-icon.png (generated, see scripts/icons/)
scripts/verify/      Playwright + sharp harness: UI end-to-end, WebGPU/WebGL2 render parity, offline/PWA (own package.json)
scripts/icons/       regenerates the PWA icons from public/favicon.svg
```

## Invariants that are easy to break

These were each learned the hard way. Breaking one usually fails *silently* (wrong look, not an error).

1. **Slider values are uniforms; only structure rebuilds shaders.** `topologyKey()` in `gl/engine.ts` decides what triggers a rebuild (layer shapes/blends, blend space, the ordered list of enabled effect kinds plus their compile-time options). Dragging a slider must never change it. `engine.test.ts` guards this. If you add a compile-time branch to a shader, add it to `effectKey()`.
2. **Everything resolution-dependent is relative to artboard height** (blob size, warp scale, halftone/dither cells via `ctx.unit`, glow radius, grain) so preview and a 4x export match. Never use raw pixel constants in a shader; `scripts/verify/parity.mjs` and the 400px-vs-1600px comparison in `docs/testing.md` check this.
3. **"Enabled effects" always means `enabledEffects(settings)`** (`state/effects.ts`), which also honours the master switch `Settings.effectsHidden`. Never filter `effect.enabled` yourself in rendering or export code, or hiding the stack will silently stop applying there. **Effect passes bind to a *position* among enabled effects** (`effectAt(i)`), not to an id. That is why swapping two effects of the same kind needs no rebuild. Don't capture an effect object from build time inside an `update` closure; read it from the current `Settings`.
4. **Coordinate effects (warp 2D, warp 3D, lens; `COORDINATE_KINDS` in `state/effects.ts`) at the top of the stack are folded into the gradient shader** (`createBasePass`), others resample the previous image. Folded effects must be applied in **reverse** stack order (a chain of passes samples the previous result, so the last one moves the coordinate first); 3D shading terms compose accordingly. `parity.mjs` checks folded == post-pass. The lens maths lives in `gl/lens.ts` (pure, unit-tested: `r·(1 + a·r²)^±½` never folds over itself at any strength; with `repeat` on a barrel is scaled to stay inside the frame at zoom ≥ 1, with it off the outside shows the document background) and is shared by the folded and post-pass forms (`gl/nodes/lens.ts`). With `repeat` off the folded form returns a coverage mask that the base pass uses to blend in the background.
5. **The effect stack holds linear, premultiplied colour in half-float targets.** Effects that think in display terms (halftone, dither, grain) convert in and out (`toDisplay`/`fromDisplay` in `nodes/post.ts`). The last pass (`createOutputPass`) encodes sRGB itself and `configureRenderer` sets the renderer to *linear output* so nothing is converted twice. Canvas gets premultiplied alpha, readback gets straight alpha.
6. **WebGL2 `readRenderTargetPixelsAsync` returns rows bottom-up; WebGPU top-down.** `export/raster.ts` flips WebGL rows. Any new readback path must too.
7. **`uv()` inside a `QuadMesh` pass has its origin top-left, v pointing down.** Shader-space positions (`posFromUv` in `gl/context.ts`) are aspect-corrected with **y up**, x in [-aspect/2, aspect/2], y in [-0.5, 0.5]. Layer positions in `Settings` are 0..1 fractions of the artboard with (0,0) top-left.
8. **An effect's discriminant is `kind`, not `type`.** Warp 2D has its own `type` parameter (liquid/noise/waves/swirl); naming the discriminant `type` collapses the union to `never`. User-visible names live in `state/effects.ts`.
9. **Settings are untrusted on the way in.** Everything from localStorage, JSON import and share links goes through `normalizeSettings` (merge onto defaults, drop unknown keys, validate enums, clamp sizes, repair ids, migrate the pre-stack format). Bump `Settings.version` and extend `normalize.ts` if you change the schema; don't rename the localStorage keys (`gradienttool:doc:v1` is a historical name, the schema version is inside the document).
10. **Randomness is seeded.** No `Math.random` in shaders or render state; hashes take `ctx.seed` (+ a per-position salt so repeated glitch/dither/grain effects differ). Needed for reproducible export and for animation.
11. **Time never reaches a shader.** There is no `ctx.time`: it enters in exactly one place, `resolveSettings(settings, t)` in `state/animation.ts`, which returns plain `Settings` with the keyframed fields set to their value at `t` (and the very same object when nothing is animated). Everything that renders or exports a frame goes through it: `EngineDriver` (the playhead), `renderPixels(…, time)` (every raster export and the harness) and the native SVG. A parameter that should move over time is a plain number the user keyframes (`phase`, `shuffle`), never `time * speed` in a shader. Playback state lives in its own store (`state/playback.ts`) so a 60 Hz playhead doesn't wake the document's subscribers.
12. **Preview vs export use the same engine** (`GradientEngine`); export builds a throwaway instance (`renderPixels`). Don't fork the render path.
13. **On phones the editing sheet must never cover the canvas.** Visual editing is the point of the tool, so the mobile sheet is an ordinary flex item *under* the workspace (never a fixed overlay) and its height is capped by `sheetHeights()` in `ui/mobile/sheetLayout.ts` so the canvas keeps at least 40% of the shared space (the play and scrub strip, when shown, is reserved out of it). There is no full-height state; long content scrolls inside the sheet. In landscape the sheet docks to the side instead. Don't replace it with an overlaying drawer (Base UI's `Drawer` is one: it is used only for the transient right-hand menu, capped at 75% width). `scripts/verify/mobile.mjs` asserts the rule (`canvasClear`) in every sheet state at every size.
14. **Two layouts share one set of panels.** `App.tsx` picks `desktop` (>= 1024px wide), `bottom` (narrower: phones, portrait tablets, narrow windows) or `side` (landscape phones) via `hooks/useLayoutMode.ts`. The desktop and mobile shells both render the same `LayerEditor`, `EffectBody`, `CanvasPanel` and `ExportPanel`, so a new effect panel appears in both automatically. `EFFECT_ICONS` (`ui/effectIcons.ts`) is an exhaustive `Record`, so a new effect kind fails the type check until it has an icon.
15. **Touch drag needs `touch-action: none` to win.** HTML5 drag-and-drop does not fire on phones, so mobile lists use pointer events (`SortableList`) on a grip with `touch-none`. The global `@media (pointer: coarse)` rule that sets `touch-action: manipulation` on buttons lives in `@layer base` **on purpose**: unlayered, it overrides the `touch-none` utility and the browser cancels every drag (`pointercancel`) the moment it moves.
16. **Animated fields must be uniform-only.** Keyframes can target any number or `#rrggbb` of a layer or effect (`isAnimatableField`); enums, switches and ids can't. So animating never changes `topologyKey()` (`engine.test.ts` sweeps every numeric field of every effect and layer shape with extreme values). The one numeric compile-time branch, Fluted glass `frost > 0`, has a range floor in `state/animatable.ts` applied by `resolveSettings`; any new numeric setting that picks a shader branch needs a floor there too (or must not be a plain number).
17. **Edits to an animated field become keyframes, in the store.** `patchLayer`/`patchEffect` check for a track on each patched field and write a keyframe at the playhead instead (pausing playback); the static value is untouched while a track exists. So sliders, typed values, the colour picker, handle drags and arrow keys all keyframe with no component code. Controls and handles must *display* animated values through `useAnimatedValue` / `useResolvedLayer` (`ui/useAnimated.ts`), not by reading the layer or effect directly. Deleting or duplicating a layer or effect deletes or copies its tracks (in the same commit). Clock off bakes the value at the playhead, rounded to the slider's step. A key that an edit inserts takes the easing of the key before it (`easeForNewKey`; the first key of a property is linear). Snapping (`prefs.snap`) is applied through `seek(t, 'grid' | 'frame' | 'free')` and `snapToGrid`; don't snap to frames anywhere a user places a time, only where they step.
18. **The timeline never covers the canvas either.** On the desktop it is a flex item under the workspace, capped by `panelHeight()` (`ui/timeline/timelineLayout.ts`) so the canvas keeps at least 40% of the column; its inspector row keeps its height when empty so selecting never shifts the tracks. On phones the scrub strip is shared space: `sheetHeights(available, STRIP_HEIGHT)` makes the sheet give up the strip's height. Anything that can appear or disappear under the pointer mid-gesture (a double-click needs the row to stay put) must keep its height.


## Conventions and gotchas

- **TypeScript 7 (native), `erasableSyntaxOnly`**: no enums, no constructor parameter properties. Path alias `@/` -> `src/`.
- **TSL is loosely typed on purpose.** `gl/tsl.ts` re-exports TSL as `any` (`type N = any`) because the published typings fight dynamic graph building. Keep `any` confined to `src/gl`. Shader code builds graphs in plain JS: loops are unrolled in TS, `Fn(() => …)()` wraps a pass, `uniform()` values are mutated through `.value`.
- **Don't use three's `BloomNode`**: it sizes itself from the drawing buffer, so glow would change with resolution. `nodes/glow.ts` has its own fixed ~320px pyramid.
- **shadcn here is the "base-nova" style on `@base-ui/react`**, and `cn` comes from the `cn` npm package (re-exported by `@/lib/utils`). Generated files we edited by hand (re-running `shadcn add` will overwrite them): `slider.tsx` (forwards `aria-label` to the thumb input so sliders have an accessible name), `accordion.tsx` (header `flex-1`), `scroll-area.tsx` (dropped an unused import; children sit in `ScrollArea.Content` so the bars follow content that grows, and it takes `viewportProps`, `contentClassName`, `horizontal` and `prominent`), `select.tsx` and `dropdown-menu.tsx` (items use `cursor-pointer`, not shadcn's `cursor-default`).
- **Scrollbars**: every scrolling region on the desktop uses `ScrollArea` (left and right sidebars, timeline tracks, the Add effect modal's list), never a bare `overflow-auto`, so they all share one thin overlay scrollbar instead of the browser's. Base UI only re-measures when the *viewport* resizes, so the content must stay inside `ScrollArea.Content` (the component does that) or the bars won't appear/disappear as content grows. The bars overlay the content by 10px: keep a gutter (the timeline lane has `LANE_PAD`, panels have padding). The timeline passes its `scroller` ref and test id through `viewportProps`, and uses `prominent` (visible track, brighter thumb, 12px) because the default faint bar vanishes against its rows; its viewport is `isolate` so the playhead, ruler and keys (z-indexed) stay under the bar. Left as native on purpose: select/dropdown popups and the touch panes of the phone layout.
- **Cursors**: Tailwind v4 leaves buttons with the default arrow, so `src/index.css` has a `@layer base` rule that gives every clickable thing (buttons, `role=` tab/menuitem/option/checkbox/switch/combobox…, sliders) `cursor: pointer`, and the slider thumb `grab`. It is in the base layer on purpose: utilities (`cursor-grab` on grips, `cursor-not-allowed`, the resize cursors) still win. A new custom control with a `div` and an `onClick` needs a `role` (or `cursor-pointer`) to get one; disabled controls are excluded.
- **Fonts**: General Sans is hot-linked from Fontshare in `index.html` (not on npm; the build sandbox could not reach it). JetBrains Mono is self-hosted. Falls back to system sans.
- **No React StrictMode** (`main.tsx`): it would create and destroy the GPU device twice in dev.
- **Dev hook**: in `npm run dev` only, `window.__gt = { gl, engine, store, renderPixels, defaults, buildSvg, makeEffect, presets }` (see `gl/Scene.tsx`). The verification scripts depend on it; it is tree-shaken from production builds.
- **Lazy loading**: `gl/Scene` and `export/raster` pull in three.js and are loaded on demand so the UI paints first. Keep three.js imports out of `ui/`, `state/` and `export/{encode,size,svg,exportImage,avif*}.ts`. `import type` is fine.
- **AVIF**: no browser can encode it from a canvas (Chrome's `toBlob('image/avif')` silently returns a PNG), so `export/avif.ts` uses `@jsquash/avif` (libavif WASM). It runs in a throwaway module worker (`avif.worker.ts`, started by `avifClient.ts`) because the encoder is synchronous, and is loaded only on AVIF export. `vite.config.ts` therefore has `optimizeDeps.exclude: ['@jsquash/avif']` (pre-bundling breaks its `new URL('….wasm', import.meta.url)`) and `worker.format: 'es'` (the worker uses a dynamic import). The library reads only `data.buffer` and ignores `byteOffset`, so `encodeAvif` copies views first; a test guards this. Speed is fixed at 8: file size is the same from 6 to 10 but speed 6 is ~4x slower and 5 is a 60 s cliff. With cross-origin-isolation headers (COOP/COEP) it switches to its multi-threaded build automatically; both paths were tested on the production build.
- **Offline / PWA** (`vite-plugin-pwa`, config in `vite.config.ts`, runtime in `src/pwa.ts`):
  - **Production only.** `registerPwa()` returns early unless `import.meta.env.PROD`; dev has no service worker (a stale one would serve old modules). `e2e.mjs` checks that. Try it with `npm run build && npm run preview`.
  - **Everything is precached**, including lazy chunks and both AVIF `.wasm` files (~9.9 MiB raw, 31 entries). `globPatterns` lists the extensions: **a new asset type (e.g. `.ttf`, `.avif`, `.json`) must be added there or it won't work offline.** `maximumFileSizeToCacheInBytes` is raised to 6 MiB because the default 2 MiB cap would silently skip the WASM. If install size ever matters, the multi-threaded `avif_enc_mt*` files are only used on cross-origin-isolated hosts and could be excluded in favour of runtime caching.
  - **`registerType: 'prompt'`**: a new service worker waits; the user presses Reload in the toast (`onNeedRefresh`), which calls `updateServiceWorker(true)`. Do not switch to auto-update/skipWaiting: it reloads pages mid-edit. Navigations fall back to `index.html`.
  - **Fontshare** (General Sans) is cross-origin and only cached at runtime: `fontshare-css` (StaleWhileRevalidate) and `fontshare-fonts` (CacheFirst), both accepting opaque responses (the stylesheet link is no-cors). A page that is not yet controlled by the worker bypasses it, so the font is cached from the *second* online visit. The robust fix is self-hosting the woff2 files (then precache handles them).
  - **Registration happens in `App`'s effect**, after mount, so the toasts have a `<Toaster>`.
  - **Dev audit note:** `workbox-build` brings `glob`/`minimatch` advisories (4 moderate, build-time only; `npm audit --omit=dev` is clean). The offered fix downgrades `vite-plugin-pwa` below Vite 8 support, so it was not applied.
  - **Icons** are generated PNGs (`scripts/icons/generate.mjs`); maskable/Apple icons are full-bleed because the OS applies the mask. Regenerate after changing `favicon.svg`.
  - Verify with `scripts/verify/pwa.mjs` (serves `dist/`, goes offline, exports PNG/AVIF/SVG, tests the update prompt and font caching against a local Fontshare stand-in).
- **SVG is not an image format.** `RASTER_FORMATS` is `png | jpeg | webp | avif`; SVG has its own panel, button (`exportSvg`) and `svgMode` pref in `ui/ExportPanel.tsx`. `droppedByNativeSvg()` (also used by the UI) lists the effects the vector approximation can't draw. Saved prefs go through `normalizeExportPrefs` (an old `format: 'svg'` becomes PNG).
- **Comments**: only where the *why* isn't obvious. The code already follows that; keep it.
- **Tests**: vitest runs in node, so GPU code can't be tested there. Factor decisions into pure functions (`topologyKey`, `pickTier`, `exportSize`, `matchPreset`…) and test those; verify shaders with `scripts/verify`.

## Status and known gaps

Done: installable, offline-capable PWA, a phone layout (bottom sheet + tab bar), animation (clock per property, keyframes with seven easings, timeline on desktop and phone, playback; stills export the frame under the playhead), colour layers (5 shapes, 13 blend modes, OKLab/sRGB/linear), ordered repeatable effect stack (warp 2D/3D, fluted glass, glitch, chromatic aberration, glow, vignette, halftone, dithering, grain), draggable artboard + size presets, preview-quality tiers with an automatic benchmark, PNG/JPEG/WebP/SVG export, undo/redo, presets, share links, autosave, migration of older saved documents.

Things a future agent should know are **unverified or open**:

- **WebGPU on-screen presentation was never seen on a real GPU.** The sandbox's headless Chromium runs WebGPU shaders (SwiftShader) but cannot present a WebGPU canvas, so WebGPU was verified through offscreen render + readback, and the visible UI through WebGL2. Worth a manual check in a real browser.
- **Preview-quality tier budgets (`gl/quality.ts`) and benchmark thresholds were never tuned on real hardware.** Only the logic is tested (`benchmark.test.ts`).
- **Size-preset dimensions** (`ui/sizePresets.ts`) are recommended platform sizes from memory; re-check the platform-specific ones.
- **SVG export is an approximation** by design: 3D warp, fluted glass, glitch, chromatic aberration, halftone, dithering and the swirl warp are dropped and reported. Conic/diamond layers are approximated with wedges/stacked polygons.
- A warp placed *after* other effects can't show gradient beyond the frame (it mirrors edges); only leading warps are exact.
- Export is capped at 8192 px per side and 36 MP (`state/types.ts`); there is no tiled rendering.
- **The phone layout was verified only in touch-emulated headless Chromium** (`mobile.mjs`: taps, CDP touch drags and pinches, viewport-shrink keyboard emulation). Not tried on real iOS/Android: the feel of the sheet drag, haptics, the real on-screen keyboard (iOS ignores `interactive-widget`; `useVisibleViewport` compensates) and safe-area insets are untested there.
- No CI yet; `scripts/verify` is run by hand.
- **PWA**: verified in headless Chromium only (offline reload, exports, update prompt, phone layout offline). Not tried on Safari/iOS, on a real installed app, or on a real host. General Sans is only guaranteed offline after a second online visit (see above).
- **Animation was verified headless only.** Frames are checked by readback in `parity.mjs` (WebGPU = WebGL2; a frame at `t` = the same values rendered as a still; an animated frame at 400px and at 1600px agrees as well as a still does). Real playback smoothness and frame pacing, on-screen WebGPU presentation and the feel of touch scrubbing and diamond dragging are unverified on real hardware.
- **Looped noise warps jump at the loop point** unless the phase keys line up (warp noise isn't periodic). There is no loop-safe mode. Integer-looking sliders (`count`, `slices`, `levels`, `shuffle`) animate through fractions; `shuffle` floors in the shader, the others are used as they come.
- The timeline shows keyframe edits live while you drag a slider, but dragging a *diamond* applies the new time on release.

Ideas not started: video export (WebCodecs: a reusable frame renderer + Mediabunny, MP4/WebM; `resolveSettings` + `renderPixels(…, t)` already produce any frame), per-effect mix/opacity, effect presets, image/text layers, tiled export, self-hosted General Sans.
