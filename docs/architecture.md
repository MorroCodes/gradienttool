# Architecture

How the pieces fit and, more importantly, why. Companion to `AGENTS.md` (invariants) and `docs/extending.md` (checklists).

## 1. Data model (`src/state/types.ts`)

Everything the user can change that belongs to the *document* is one plain, serialisable `Settings` object:

```ts
Settings { version: 2, width, height, background {hex, transparent}, blendSpace, seed,
           layers: ColorLayer[],      // bottom to top
           effects: Effect[],         // applied first to last
           effectsHidden: boolean,    // master switch: apply none of them (each keeps its own `enabled`)
           timeline: Timeline }       // keyframed properties (section 8)
```

- **`ColorLayer`**: a free-floating gradient blob: `hex`, `x`/`y` (0..1 of the artboard, top-left origin), `size` (fraction of artboard *height*), `feather`, `opacity`, `blend`, `shape` (`radial | linear | conic | reflected | diamond`) and shape parameters (`aspect`, `angle`, `sweep`). Every shape is a distance function `t` (0 at the centre, 1 at the edge); alpha is `1 - smoothstep(1 - feather, 1, t)`, so feather behaves the same everywhere. Conic is symmetric about its direction so a full sweep has no seam.
- **`Effect<K>`**: `{ id, kind: K } & EffectParams[K]`, a discriminated union over the ten effect kinds. Each carries its own `enabled`. The list may contain any kind any number of times; order is meaningful.
- **Hiding the whole stack** is a document setting (`effectsHidden`), not UI state, so it is undoable, saved, shared and **applies to export**: what you see is what you download. It is read in exactly one place, `enabledEffects()` in `state/effects.ts`, which the engine (passes and `effectAt` positions), the SVG export and its "not included" list all use; with it on they see an empty stack, so the topology key, folded warps and everything else need no special case. Adding or duplicating an effect turns it back off (you add one to see it). Don't filter `effect.enabled` yourself anywhere that renders or exports.
- **`Timeline`**: `{ duration, fps, tracks: Track[] }`, a `Track` being `{ id, target: { owner: 'layer' | 'effect', id, field }, range?, label?, keys: { t, value, ease }[] }`. Additive to the schema: documents without it get an empty 10 s, 30 fps timeline from `normalizeSettings`, so `version` stays 2.
- UI-only state (selected layer, which effect cards are open, panel visibility, benchmark status) and preferences (preview quality, export options) live in the store but **not** in `Settings`, so they are not undoable, not exported and not shared.

`state/defaults.ts` holds `EFFECT_DEFAULTS` (what a freshly added effect starts with), `makeEffect/makeLayer`, the default document (Sunset Glow) and the presets.

## 2. Rendering pipeline (`src/gl`)

`GradientEngine` (`engine.ts`) turns `Settings` into a chain of full-screen passes drawn with three's `QuadMesh` and TSL `NodeMaterial`s:

```
base pass ─► effect pass 1 ─► effect pass 2 ─► … ─► output pass ─► canvas / export target
 (rt0)         (rt1)            (rt0)                 (sRGB encode)
```

- **Base pass** (`nodes/gradient.ts`): evaluates all visible layers per pixel with W3C blend functions, compositing with straight colour + alpha (`Cs' = mix(Cs, B(Cb, Cs), αb)`, `αo = αs + αb(1-αs)`). Colour is blended in sRGB-encoded values (CSS-like) or linear light; for OKLab only the final alpha mix happens in OKLab. Output is linear premultiplied RGBA.
- **No clock in the shaders.** Nothing here reads time. Parameters that should move (`phase` of warp 2D and 3D, `shuffle` of glitch) are plain uniforms like any other, and the animation system sets them (section 8).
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

TSL compiles to WGSL (WebGPU) or GLSL (WebGL2) from the same graph. Both backends were compared pixel for pixel across 36 stacks (`scripts/verify/parity.mjs`); remaining differences are ≤ 1/255. `Scene.tsx` creates the renderer with R3F's async `gl` factory (`WebGPURenderer.init()`); three falls back to WebGL2 by itself when WebGPU is unavailable, or when `?backend=webgl` forces it. R3F runs `frameloop="demand"`; `EngineDriver` renders in a priority-1 `useFrame` (which stops R3F rendering its own empty scene) and invalidates on store changes and when the playhead moves. It renders `resolveSettings(settings, playhead)`.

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
- **`ColorHandles.tsx`**: draggable handles over the artboard plus a dashed outline of the selected layer's extent. Handles follow the animation (`useResolvedLayer`); dragging one at the playhead keys its X and Y if they have clocks.
- **`CentreColumn.tsx`** stacks the `Workspace` and the **timeline** (`ui/timeline/`): `TimelinePanel` (resizable top edge, collapsible, hideable from the toolbar), `TransportBar`, `TrackArea` (a sticky ruler, one row per animated property grouped under its colour or effect, diamonds for keyframes, a playhead; each group heading folds away, and `GroupKeys` draws grey inert copies of the group's keyframes on the heading's own row, folded or not, with the fold state in `playback.ts` and `visibleRows()` leaving out the rows of folded groups; label column and ruler stay put while it scrolls, zoom 1-16x, ctrl+wheel zooms), `KeyframeInspector` (easing, time, value, delete of the selected key; the row keeps its height when nothing is selected). The panel is a layout item and `panelHeight()` caps it so the canvas keeps 40% of the column. Pure parts (`timelineLayout.ts`: time/pixel maths, ruler ticks, panel height; `rows.ts`: which rows exist) are unit-tested. Shortcuts (`transportKeys.ts` + `useAppShortcuts`) only act when the key isn't aimed at a control that wants it (sliders keep their arrows, buttons their Space).
- **Clocks and live values**: `bound.tsx`'s `SliderField`/`ColorField` take an optional `animation` target and then show an `AnimateButton` and the animated value at the playhead (`useAnimatedValue`, rounded to the slider step so a control re-renders only when what it shows changes). `NumField`/`HexField`/`LayerEditor` pass the target, so every layer and effect control has a clock.
- **`sizePresets.ts` + `SizePresetSelect.tsx`**: grouped presets with icons (`react-icons/fa6` for brands, lucide for generic). Several presets share dimensions, so the select remembers which one was picked (`matchPreset`).

## 5b. Phone layout (`src/ui/mobile`)

The one rule: **the editing sheet never covers the canvas.** The phone shell is a flex column `[canvas column: Workspace + scrub strip][Sheet][TabBar]` (a row `[canvas column][Sheet][vertical rail]` in landscape; the strip only exists while something is animated), so the sheet takes space *from* the canvas instead of floating over it, and the artboard re-fits into what is left (the workspace's `ResizeObserver` does this; there is no special case).

- **`sheetLayout.ts`** (pure): `sheetHeights(available, reserved = 0)` gives `closed` (0), `half` (44%) and `tall` (60% minus `reserved`) of the area shared by canvas and sheet (the screen minus the tab bar); the canvas always keeps >= 40%. `reserved` is the scrub strip's height: space that is neither canvas nor sheet. `snapTo` settles a drag (with a short velocity projection for flicks), `dockWidth` sizes the landscape dock. Integer arithmetic keeps the share exact; the unit test sweeps every height from 120 to 1600px.
- **`Sheet.tsx`**: the frame (drag handle with pointer events, tap cycles half/tall, keyboard support) and `PaneStack`. A closed sheet is exactly 0px (no border or shadow left behind). Panes of a tab stack in the same footprint: the overview, then detail panes sliding up over it; covered panes are `inert`.
- **`mobileNav.ts`** (pure reducer + a small zustand store, not persisted, not undoable): `{ tab, snap, stack: Route[], menuOpen, uiHidden }`. `Route` is a colour, an effect or the add-effect list. Tapping the open tab collapses the sheet; switching tabs drops the open panes; `prune` closes a pane whose item was deleted or undone away. `MobileApp`'s `useNavSync` subscribes to the main store (not a hook, so it doesn't re-render per slider tick) to prune and to make an open colour pane follow a handle tapped on the canvas.
- **Panels are reused**: `LayerEditor` and `EffectBody` (exported from the desktop panels) are the detail panes, `CanvasPanel`/`ExportPanel` fill their tabs. Only the lists (overview rows) are mobile-specific.
- **`SortableList.tsx`** + `reorder.ts`: touch reorder from a grip (`touch-action: none`, pointer capture). The dragged row follows the finger, rows between slide to open a gap, the list auto-scrolls near its edges, `navigator.vibrate` ticks when supported. Geometry (`targetIndex`, `shiftFor`, `autoScrollSpeed`) is pure and tested; arrow keys on the grip work as on desktop.
- **Animation on the phone**: a fifth tab, **Timeline** (`TimelineSheet.tsx`): one card per animated property with a lane that scrubs on a horizontal drag (`touch-action: pan-y` so vertical scrolling still works), tap-able and draggable diamonds (the shared `KeyDiamond`, 36px targets), "+" to key the playhead and a clock to turn it off. A diamond opens a `keyframe` pane (easing chips, time with one-frame steps, value). Group headings fold here too (a fixed-width title, so every group's grey lane covers the same stretch of time), and the tab header has the snap toggle. `ScrubStrip.tsx` (play, time, a bar with a tick per keyframe, loop) shows whenever anything is animated; it sits in the canvas column between the workspace and the sheet and is **reserved out of the shared space**: `sheetHeights(available, STRIP_HEIGHT)` shrinks the sheet by exactly its height, so the canvas keeps >= 40%. `mobileNav`'s `prune` also receives the existing key ids so a keyframe pane closes when its key is deleted or undone away (and the pane re-points itself when the key is retimed).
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

## 8. Animation (`state/animation.ts`, `state/playback.ts`, `ui/timeline`)

The idea: **animation is a pure function of `(Settings, t)`.** `resolveSettings(settings, t)` returns the document with every keyframed field replaced by its value at `t`, and the same object when nothing is animated. The engine, every export and the harness render *that*; shaders never see time (a `phase` parameter that the user keyframes replaces the old `time * speed`).

- **Model**: tracks in `Settings.timeline` (section 1). A track targets one number or `#rrggbb` field of a layer or an effect (`isAnimatableField`: enums, switches and ids are excluded). Keys are sorted, one per time (to the millisecond), each with the easing of the stretch that starts at it. Before the first key and after the last the value holds. Numbers are an eased lerp clamped to the range of the slider the track was armed from (so bounce and elastic can't leave it); colours mix in OKLab with the factor clamped to 0..1 (`state/oklab.ts`, the same maths as the shader). A track keeps the slider's `min/max/step` and its label, which is also how the timeline names the row and how a baked value is rounded.
- **Snapping** is a preference (`prefs.snap`: on or off, 1 to 20 per second; saved with the other prefs, not in the document). `seek(t, 'grid' | 'frame' | 'free')` in `transport.ts` applies it: scrubbing and diamond drags and a double-click to add use `snapToGrid`, Shift and clicks on a key are `free` (to the millisecond), and stepping is always `frame`. With it off a keyframe goes exactly where it is put.
- **Easings** (`state/easing.ts`): linear; ease in/out/in-out are cubic; circ is in-out; bounce is out; elastic is out. `ease()` returns exactly 0 and 1 at the ends.
- **Keyframe gestures** (`ui/timeline/KeyDiamond.tsx`, shared by desktop and phone): press selects and moves the playhead, drag retimes (the preview is held in a ref as well as state, so a fast release isn't mistaken for a tap), the keyboard nudges a key but only up to a frame short of its neighbours (so it never passes or replaces one), and a double-click on a key is not a double-click on the lane (which would add a key). Typing a time or dropping a drag onto another key *does* replace it. Diamonds are keyed by index, so a move that changes the order drops focus rather than let a later Delete hit the key now under that button.
- **Editing**: `patchLayer`/`patchEffect` check each patched field for a track and write a keyframe at the playhead instead (updating the key within half a frame, else inserting one whose easing is that of the key before it, or linear for the first key of a property: `easeForNewKey`), pause playback, and select the key. Because this is in the store, sliders, typed values, the colour picker, handle drags and arrow keys all keyframe unchanged. Arming a property (`armProperty`) adds a one-key track at the playhead holding the current value; disarming (`disarmProperty`) bakes the value at the playhead, rounded to the step; deleting the last key disarms. Deleting or duplicating a layer or effect deletes or copies its tracks in the same undo step, and `patchRoot` sweeps orphaned tracks (`dropOrphanTracks`), which is how Randomise (it makes brand-new layers) takes the colours' animations with it while the effects' stay. Every timeline edit is an undo step, coalesced like sliders (a drag at one time is one step).
- **Compile-time safety**: animated values may only be uniforms, or playing would recompile shaders. `frost` (a nine-tap blur that a value above 0 switches on) is the one numeric exception, and `FLOORS` in `state/animatable.ts` keeps it at 0.001 or more while animated (applied by `resolveSettings`; the keys keep what the user typed). `engine.test.ts` proves the topology key never changes for any animated numeric field.
- **Time and playback** live in their own store, `playback.ts` (playhead, playing, loop, the selected key, timeline panel state), not in the document: the playhead changes up to 60 times a second and must not wake the document's subscribers. `transport.ts` has the actions that need the duration (`seek` clamps and snaps as asked: to the user's grid, to a frame, or not at all, `play` needs a track and restarts at the end, `stepFrames`) and `connectTransport()`, which keeps playback consistent with the document however it changes (stops when the last track goes away, whether by clock off, undo, a preset or a reset; pulls the playhead inside a shortened timeline). `usePlaybackLoop` advances the playhead by the clock (a frame is never skipped by slowing the animation down; steps are capped at 100 ms; hidden tabs pause; looping wraps) and `useAdaptiveInteraction` treats playing as interacting so the render scale drops when frames are slow.
- **One frame, everywhere**: `renderPixels(renderer, settings, w, h, time)` resolves at `time`, so PNG/JPEG/WebP/AVIF and the embedded SVG export the frame under the playhead; the native SVG resolves too. `parity.mjs` checks a frame at `t` equals the same values as a still, on both backends and at two resolutions.
- **Not built**: video export. It needs a reusable frame renderer (one engine and target for the whole clip; `renderPixels` builds a throwaway engine per call), WebCodecs encoding (MP4/WebM, e.g. via Mediabunny, feature-detected, lazy, with a size cap, progress and cancel) and a Video section in the export panel. `resolveSettings(settings, i / fps)` already gives each frame.

## 9. Offline / PWA (`vite.config.ts`, `src/pwa.ts`, `public/`)

The app has no backend, so offline support is "cache the static site": `vite-plugin-pwa` (Workbox `generateSW`) emits `sw.js` and `manifest.webmanifest` at build time and injects the manifest link into `index.html`.

- **Precache**: every built file the app can ask for: HTML, JS (including the lazy `Scene`, `raster` and AVIF-worker chunks), CSS, woff2, the two AVIF `.wasm` files, icons. Hashed filenames give Workbox its revisions, so unchanged files are never downloaded again on an update. `cleanupOutdatedCaches` removes old versions.
- **Navigation**: any navigation (any query string, so `?backend=webgl` and share-link hashes work) is answered with the cached `index.html`.
- **Runtime cache**: the only cross-origin resources are the Fontshare stylesheet and font files; see the font caveat in `AGENTS.md`.
- **Lifecycle** (`registerType: 'prompt'`): first install precaches everything and then shows "Ready to work offline" (`onOfflineReady`). Later deployments install in the background and *wait*; the user chooses when to switch (`onNeedRefresh` toast, `updateServiceWorker(true)`), and tabs left open check for updates hourly. The first install does not claim the already-open page, so the page is controlled from its next load.
- **UI**: `useOnline()` drives an "Offline" badge in the toolbar; `useInstallPrompt()` captures `beforeinstallprompt` (Chromium) for an *Install app* item in the Document menu.
- **What can't be offline**: only the hot-linked General Sans on a fresh install, and the share-link flow's clipboard permission is the browser's, not ours. Everything else (rendering, benchmark, export of all formats) is local.
