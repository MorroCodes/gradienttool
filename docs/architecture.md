# Architecture

How the pieces fit and, more importantly, why. Companion to `AGENTS.md` (invariants) and `docs/extending.md` (checklists).

## 1. Data model (`src/state/types.ts`)

Everything the user can change that belongs to the *document* is one plain, serialisable `Settings` object:

```ts
Settings { version: 2, width, height, background {hex, transparent}, blendSpace, seed,
           layers: ColorLayer[],      // bottom to top
           effects: Effect[],         // applied first to last
           effectsHidden: boolean }   // master switch: apply none of them (each keeps its own `enabled`)
```

- **`ColorLayer`**: a free-floating gradient blob: `hex`, `x`/`y` (0..1 of the artboard, top-left origin), `size` (fraction of artboard *height*), `feather`, `opacity`, `blend`, `shape` (`radial | linear | conic | reflected | diamond`) and shape parameters (`aspect`, `angle`, `sweep`). Every shape is a distance function `t` (0 at the centre, 1 at the edge); alpha is `1 - smoothstep(1 - feather, 1, t)`, so feather behaves the same everywhere. Conic is symmetric about its direction so a full sweep has no seam.
- **`Effect<K>`**: `{ id, kind: K } & EffectParams[K]`, a discriminated union over the ten effect kinds. Each carries its own `enabled`. The list may contain any kind any number of times; order is meaningful.
- **Hiding the whole stack** is a document setting (`effectsHidden`), not UI state, so it is undoable, saved, shared and **applies to export**: what you see is what you download. It is read in exactly one place, `enabledEffects()` in `state/effects.ts`, which the engine (passes and `effectAt` positions), the SVG export and its "not included" list all use; with it on they see an empty stack, so the topology key, folded warps and everything else need no special case. Adding or duplicating an effect turns it back off (you add one to see it). Don't filter `effect.enabled` yourself anywhere that renders or exports.
- UI-only state (selected layer, which effect cards are open, panel visibility, benchmark status) and preferences (preview quality, export options) live in the store but **not** in `Settings`, so they are not undoable, not exported and not shared.

`state/defaults.ts` holds `EFFECT_DEFAULTS` (what a freshly added effect starts with), `makeEffect/makeLayer`, the default document (Sunset Glow) and the presets.

## 2. Rendering pipeline (`src/gl`)

`GradientEngine` (`engine.ts`) turns `Settings` into a chain of full-screen passes drawn with three's `QuadMesh` and TSL `NodeMaterial`s:

```
base pass ─► effect pass 1 ─► effect pass 2 ─► … ─► output pass ─► canvas / export target
 (rt0)         (rt1)            (rt0)                 (sRGB encode)
```

- **Base pass** (`nodes/gradient.ts`): evaluates all visible layers per pixel with W3C blend functions, compositing with straight colour + alpha (`Cs' = mix(Cs, B(Cb, Cs), αb)`, `αo = αs + αb(1-αs)`). Colour is blended in sRGB-encoded values (CSS-like) or linear light; for OKLab only the final alpha mix happens in OKLab. Output is linear premultiplied RGBA.
- **One pass per enabled effect**, ping-ponging between two half-float render targets (`rt0`, `rt1`, mirrored-repeat so warps and refraction don't smear border pixels). Modules: `nodes/warp.ts` (post-pass warps), `nodes/distort.ts` (fluted glass, glitch, chromatic aberration), `nodes/glow.ts` (blur pyramid + composite), `nodes/post.ts` (vignette, halftone, dither, grain, output).
- **Leading coordinate effects are folded into the base pass.** The run of warp 2D/3D and lens effects at the start of the stack changes only *coordinates*, so it is evaluated inside the gradient shader: perfectly sharp, no extra passes. They are applied in reverse order (see `AGENTS.md` invariant 4). A coordinate effect after any other effect is a normal pass that resamples the image so far.
- **Lens distortion** (`gl/lens.ts`, `gl/nodes/lens.ts`) maps each output position to `C + d·(1 + a·r²)^e·scale`, with `r` normalised to the farthest frame corner so the result doesn't depend on aspect or centre. `e = +½` is a barrel, `e = -½` a pincushion, and `a = 9·amount²`, so the far corner is sampled at up to 3.2× (or 1/3.2×) its distance. This family is increasing for any `a`, so unlike the classic `1 + k·r²` polynomial (which folds over itself for pincushion below k = -1/3) it can be pushed far. With *Repeat background* on, a barrel gets an automatic `1/√(1+a)` fill so the edges never show at zoom ≥ 1. With it off there is no fill and everything sampled outside the frame is replaced by the document background (premultiplied, so a transparent document stays transparent), with a one-pixel `fwidth`-based antialiased edge: a barrel at zoom ≤ 1 then looks like a globe. The switch is a uniform, so toggling it never rebuilds shaders.
- **Glow** (`GlowChain`): bright-pass + progressive 2x box downsample to a fixed ~320px buffer, then a 5-level blurred pyramid; the composite pass adds the weighted levels back. Because the pyramid is always ~320px wide, glow size is a fixed fraction of the image at any resolution. Pass counts depend on the output size, but sizes are uniforms, so resizing never recompiles; materials are rebuilt only if the number of downsample steps changes.
- **Output pass**: converts to straight sRGB, optionally premultiplies (canvas) and writes to the canvas or an export target.

### Rebuild vs update

`setSettings()` compares `topologyKey(settings)` to the last one. Equal ⇒ nothing to rebuild. Each render calls every module's `update(settings, frame)` to push current values into uniforms. See invariants 1 and 3 in `AGENTS.md`.

### Coordinates and units

| Space | Definition |
|---|---|
| `uv()` in a pass | 0..1, origin **top-left**, v down (QuadMesh convention). |
| shader position `P` (`posFromUv`) | aspect-corrected, **y up**, x ∈ [-aspect/2, aspect/2], y ∈ [-0.5, 0.5]. Warps, blobs, fluted glass, chromatic aberration all work here. |
| `ctx.unit` | render height / 1000: converts "px at 1000px tall" (halftone/dither/grain sizes) to real pixels. |
| `Settings` positions | 0..1 of the artboard, (0,0) top-left. Converted to `P` in each module's `update`. |

### Colour pipeline

Stack = linear premultiplied half-float. Halftone/dither/grain read it as straight sRGB (`toDisplay`) and write back (`fromDisplay`). Only the output pass encodes for display, and the renderer's own output transform is disabled (`configureRenderer`). Transparent backgrounds work because alpha is carried through every pass; glow adds to alpha, vignette in `normal` mode paints opaque.

### Backends

TSL compiles to WGSL (WebGPU) or GLSL (WebGL2) from the same graph. Both backends were compared pixel for pixel across 36 stacks (`scripts/verify/parity.mjs`); remaining differences are ≤ 1/255. `Scene.tsx` creates the renderer with R3F's async `gl` factory (`WebGPURenderer.init()`); three falls back to WebGL2 by itself when WebGPU is unavailable, or when `?backend=webgl` forces it. R3F runs `frameloop="demand"`; `EngineDriver` renders in a priority-1 `useFrame` (which stops R3F rendering its own empty scene) and invalidates on store changes.

## 3. Preview resolution (`gl/quality.ts`, `gl/benchmark.ts`, `hooks/useAdaptiveInteraction.ts`)

- The canvas gets a pixel ratio from `previewPixelRatio(tier, cssW, cssH, dpr, interactionScale)`: the tier's scale (low 0.5x CSS px; medium 1x; high min(dpr, 2); extreme max(dpr, 2)) capped by a pixel budget (0.8 / 2.2 / 5 / 12 MP). Export ignores all of this.
- **Auto** (`quality: 'auto'`): on first run `runBenchmark` renders `benchmarkSettings()` (a deliberately heavy stack) offscreen at each tier's resolution, forcing GPU completion with a 1-px readback, and keeps the highest tier whose median frame time fits its budget (24 / 16 / 16 / 8 ms). Cheap hints cap the search first (`startingCeiling`: software rasteriser ⇒ low, WebGL on ≤4 cores ⇒ high, ≤2 GB ⇒ medium). The result is cached in prefs under a device key; choosing "Auto" again re-runs it. The preview is held still while it runs. **These budgets are untuned guesses**; see "Status" in `AGENTS.md`.
- **Interaction scaling**: while `interacting` (slider, handle or artboard drag), if the median frame gap over 10 frames exceeds 34 ms the pixel ratio is multiplied by 0.6 until the interaction ends.

## 4. State (`state/store.ts`, `normalize.ts`)

- One zustand store. `commit()` pushes the previous `Settings` onto `past` unless the same *key* (e.g. `fx:<id>:intensity`) changed within 700 ms, so a slider drag is one undo step; history holds 100 entries.
- Persistence: document autosaves to `localStorage['gradienttool:doc:v1']` (300 ms debounce), prefs to `…prefs:v1`. Share links are `#s=<base64url(JSON)>`; on load the hash is imported, persisted, and removed so later edits survive a reload.
- `normalizeSettings(raw)` is the single gate for untrusted data and also migrates the pre-stack format (one fixed slot per effect: keep the enabled ones, in the old pipeline order, with their parameters).
- `selectQuality(state)` resolves `'auto'` to the benchmarked tier.

## 5. UI structure (`src/ui`)

Layout (`App.tsx`) depends on `useLayoutMode()`: **desktop** (>= 1024px) is a left `Sidebar` (Colors accordion, then the Effects stack), a centre `Workspace` (toolbar as `header`, artboard) and a right `RightSidebar` (Canvas settings above Export; hidden by a toolbar toggle). Narrower windows get the **phone layout** (section 5b), which is a lazily loaded chunk so desktop visitors never download it.

- **`bound.tsx`**: `NumField/BoolField/HexField/EnumField` bind a form control to one field of one effect *instance* (`effect.id`), so every copy of an effect edits itself. They read the value from the `effect` prop and write through `patchEffect`. `EffectPanels.tsx` has one small panel per kind; `EffectsPanel.tsx` picks the panel with a `switch` on `effect.kind`.
- **Effect stack**: cards reorder by HTML5 drag-and-drop (custom MIME type so layer drags are ignored; drop side = upper/lower half; `dropIndex` in `state/effects.ts` computes the target) and by ArrowUp/Down on the grip. Names come from `effectNames` ("Glow 1", "Glow 2" when repeated).
- **`Workspace.tsx`**: the artboard is displayed at `zoom ?? fit`. Dragging an edge/corner freezes the zoom (so the artboard doesn't rescale under the cursor), computes the new size in document pixels (Shift keeps aspect, Alt resizes from the centre, soft snap to multiples of 8), and compensates the pan so the opposite edge stays put; on release a "fit" view is restored. Wheel pans, Ctrl/pinch zooms around the cursor (non-passive listener).
- **`Workspace.tsx` props**: `header` (the desktop toolbar), `overlay` (floating controls), `padding` (per side, so the artboard can sit below floating icons), `chrome` (false hides colour handles, resize handles and zoom buttons: the phone's hide-interface mode) and `touch` (one finger pans only when zoomed, two fingers pinch, double tap refits, no zoom buttons). Gestures use pointer events with a `Map` of active pointers; the view is a pure function of `zoom`/`pan` relative to the centre of the padded area, so a changing viewport (the sheet resizing) re-fits automatically while `zoom` is null.
- **`ColorHandles.tsx`**: draggable handles over the artboard plus a dashed outline of the selected layer's extent.
- **`sizePresets.ts` + `SizePresetSelect.tsx`**: grouped presets with icons (`react-icons/fa6` for brands, lucide for generic). Several presets share dimensions, so the select remembers which one was picked (`matchPreset`).

## 5b. Phone layout (`src/ui/mobile`)

The one rule: **the editing sheet never covers the canvas.** The phone shell is a flex column `[Workspace][Sheet][TabBar]` (a row `[Workspace][Sheet][vertical rail]` in landscape), so the sheet takes space *from* the canvas instead of floating over it, and the artboard re-fits into what is left (the workspace's `ResizeObserver` does this; there is no special case).

- **`sheetLayout.ts`** (pure): `sheetHeights(available)` gives `closed` (0), `half` (44%) and `tall` (60%) of the area shared by canvas and sheet (the screen minus the tab bar); the canvas always keeps >= 40%. `snapTo` settles a drag (with a short velocity projection for flicks), `dockWidth` sizes the landscape dock. Integer arithmetic keeps the share exact; the unit test sweeps every height from 120 to 1600px.
- **`Sheet.tsx`**: the frame (drag handle with pointer events, tap cycles half/tall, keyboard support) and `PaneStack`. A closed sheet is exactly 0px (no border or shadow left behind). Panes of a tab stack in the same footprint: the overview, then detail panes sliding up over it; covered panes are `inert`.
- **`mobileNav.ts`** (pure reducer + a small zustand store, not persisted, not undoable): `{ tab, snap, stack: Route[], menuOpen, uiHidden }`. `Route` is a colour, an effect or the add-effect list. Tapping the open tab collapses the sheet; switching tabs drops the open panes; `prune` closes a pane whose item was deleted or undone away. `MobileApp`'s `useNavSync` subscribes to the main store (not a hook, so it doesn't re-render per slider tick) to prune and to make an open colour pane follow a handle tapped on the canvas.
- **Panels are reused**: `LayerEditor` and `EffectBody` (exported from the desktop panels) are the detail panes, `CanvasPanel`/`ExportPanel` fill their tabs. Only the lists (overview rows) are mobile-specific.
- **`SortableList.tsx`** + `reorder.ts`: touch reorder from a grip (`touch-action: none`, pointer capture). The dragged row follows the finger, rows between slide to open a gap, the list auto-scrolls near its edges, `navigator.vibrate` ticks when supported. Geometry (`targetIndex`, `shiftFor`, `autoScrollSpeed`) is pure and tested; arrow keys on the grip work as on desktop.
- **`MenuDrawer.tsx`**: the three-dots menu (presets, randomise, share/save/load/reset, install, canvas handles, preview quality, benchmark, backend and offline badges). It uses Base UI's `Drawer` via `components/ui/drawer.tsx`, capped at 75% of the width with a light scrim so the gradient stays visible while trying presets. It shares `useDocumentActions()` with the desktop toolbar.
- **Keyboard**: `useVisibleViewport` follows `visualViewport` and reports `keyboardOpen` (a text field has focus and the visible height dropped by > 120px); the shell sizes itself to the visible height and hides the tab bar while typing. `layoutMode` uses the physical *screen* (not the viewport) to detect landscape phones, so a portrait phone whose keyboard shrinks the viewport never flips to the side layout.
- **CSS** (`index.css`): under `@media (pointer: coarse)`: 16px inputs (iOS zooms on focus below that), bigger slider thumbs and checkboxes, 40px select triggers, no overscroll. The `touch-action: manipulation` rule is in `@layer base` deliberately (see `AGENTS.md` invariant 15).

## 6. Export (`src/export`)

- Two entry points in `exportImage.ts`, one per download button: `exportImage()` (PNG/JPEG/WebP/AVIF) and `exportSvg()`. Both read prefs, clamp the size (`size.ts`: ≤ min(8192, GPU max texture), ≤ 36 MP), dynamically import `raster.ts` and call `renderPixels` (offscreen `UnsignedByte` target at full size, straight alpha, readback, WebGL row flip). They report a phase (`rendering` → `encoding`) so the button can say what is taking time.
- `encode.ts` encodes: PNG/JPEG/WebP via canvas `toBlob` (JPEG flattens transparency onto the background colour; it throws if the browser silently returns another type), AVIF via `avifClient.ts` → `avif.worker.ts` → `avif.ts` (libavif WASM in a worker; pixels are transferred, not copied; see `AGENTS.md` for the Vite settings and the encoder-speed measurements).
- **SVG** (`svg.ts: buildSvg`): "native" mode approximates the document: radial/linear/reflected layers become gradients with CSS `mix-blend-mode`; diamond = stacked polygons + blur; conic = 180 abutting wedges + blur. Effects are applied in stack order, each wrapping the art below it: 2D warp (non-swirl) → `feTurbulence` + `feDisplacementMap`, glow → threshold + blur + blend filter, vignette → radial-gradient overlay, grain → noise overlay. Anything else is reported in `dropped` (`droppedByNativeSvg`, also shown in the UI before you export). "Embedded" mode wraps a full-resolution PNG at the raster scale. The UI keeps SVG visually apart from the image formats (own panel, "Partial support" badge) because it is an approximation.

## 7. Decisions worth remembering

| Decision | Why | Rejected |
|---|---|---|
| TSL graphs, not hand-written WGSL | one source for WebGPU + WebGL2 | raw WGSL |
| One pass per effect | arbitrary order and repeats fall out for free | the earlier fused "final" pass (faster, but a fixed order) |
| Fold leading warps and lens into the gradient | exactness and speed for the common case | always resampling (blurs, costs a pass) |
| Own glow pyramid at a fixed size | resolution-independent look | three's `BloomNode` (tied to drawing-buffer size), mip-chain sampling (needs mip generation on render targets) |
| `kind` discriminant | `type` clashes with warp 2D's parameter | `type` |
| Effects bound by position, not id | reorder without rebuild | id binding |
| Sizes relative to artboard height | preview == export, resizing reframes instead of stretching | pixel units |
| Seeded integer hashing (PCG via TSL `hash`) | identical results on both backends, reproducible | `sin`-based hash |
| Settings normalisation on every entry point | share links / JSON / localStorage are untrusted and old | trusting parsed JSON |
| Verification harness outside the app's dependencies | Playwright + sharp are heavy and environment-specific | adding them to the app |

## 8. Animation readiness (not built)

`ctx.time` is the only source of motion and `engine.render({ time })` is pure, so playback = a loop that sets `time` (R3F `frameloop="always"`), and video export = looping `time` through the offscreen path into a WebCodecs encoder. Parameters are plain numbers/colours in `Settings`, so keyframe tracks can be layered on later (`param(t)`), added as an optional field. No timeline UI exists yet.

## 9. Offline / PWA (`vite.config.ts`, `src/pwa.ts`, `public/`)

The app has no backend, so offline support is "cache the static site": `vite-plugin-pwa` (Workbox `generateSW`) emits `sw.js` and `manifest.webmanifest` at build time and injects the manifest link into `index.html`.

- **Precache**: every built file the app can ask for: HTML, JS (including the lazy `Scene`, `raster` and AVIF-worker chunks), CSS, woff2, the two AVIF `.wasm` files, icons. Hashed filenames give Workbox its revisions, so unchanged files are never downloaded again on an update. `cleanupOutdatedCaches` removes old versions.
- **Navigation**: any navigation (any query string, so `?backend=webgl` and share-link hashes work) is answered with the cached `index.html`.
- **Runtime cache**: the only cross-origin resources are the Fontshare stylesheet and font files; see the font caveat in `AGENTS.md`.
- **Lifecycle** (`registerType: 'prompt'`): first install precaches everything and then shows "Ready to work offline" (`onOfflineReady`). Later deployments install in the background and *wait*; the user chooses when to switch (`onNeedRefresh` toast, `updateServiceWorker(true)`), and tabs left open check for updates hourly. The first install does not claim the already-open page, so the page is controlled from its next load.
- **UI**: `useOnline()` drives an "Offline" badge in the toolbar; `useInstallPrompt()` captures `beforeinstallprompt` (Chromium) for an *Install app* item in the Document menu.
- **What can't be offline**: only the hot-linked General Sans on a fresh install, and the share-link flow's clipboard permission is the browser's, not ours. Everything else (rendering, benchmark, export of all formats) is local.
