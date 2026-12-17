# Extending the tool

Checklists for the common changes. TypeScript does a lot of the policing: most of the `switch` statements below are exhaustive, so a missing case shows up as a compile error. Run `npm run typecheck` and `npm test` as you go, then `scripts/verify` (see `docs/testing.md`) for anything that touches rendering or UI.

## Add an effect kind

Example: a "pixelate" effect.

1. **Model**: `src/state/types.ts`. Define the params interface (put `enabled: boolean` first; enums as `as const` arrays like the existing ones), add the name to `EFFECT_TYPES` and `EffectParams`.
2. **Defaults**: `src/state/defaults.ts`, `EFFECT_DEFAULTS[kind]` (with `enabled: true`: it's what "Add effect" creates).
3. **Validation**: `src/state/normalize.ts`, add enum fields to `EFFECT_ENUMS`. Numbers, booleans and `#rrggbb` strings are validated generically from the defaults, so give every colour a hex default.
4. **Name and blurb**: `src/state/effects.ts`, `EFFECT_LABELS` and `EFFECT_DESCRIPTIONS` (one short line, shown in the desktop Add effect modal).
5. **Shader pass**: a `createXPass(ctx, effect, src, get[, salt])` in `src/gl/nodes/` returning `{ node, update }` (`PassModule`).
   - `src` is a `TextureNode` of the previous result: **linear, premultiplied** RGBA. Return the same. If you think in display terms, use `toDisplay`/`fromDisplay` from `nodes/post.ts`.
   - Work in shader position `P` (`posFromUv`) or use `ctx.unit` for "reference pixels"; never raw pixel constants (invariant 2).
   - Create uniforms once; set them in `update(settings, frame)` from `get(settings)` (the getter is `effectAt(i)`; don't close over the build-time effect there). Only options that change the *code* (an enum, a boolean branch) may come from the build-time `effect`.
   - Any randomness: `hash2(x, y, ctx.seed.add(salt * 977))`, with `salt` = stack position so duplicates differ.
   - **No time in shaders** (invariant 11): there is no `ctx.time`. If the effect should flow or flicker, give it a plain number the user keyframes (`phase`, `shuffle`), not a speed.
6. **Engine**: `src/gl/engine.ts`, add a `case` in `build()` and, if you read compile-time options, a `case` in `effectKey()`. Forgetting `effectKey` means toggling that option won't rebuild the shader (it will look broken, not crash).
7. **UI**: add a panel in `src/ui/EffectPanels.tsx` (`NumField`, `BoolField`, `HexField`, `EnumField`, bound to `effect`), option lists in `src/ui/options.ts`, and a `case` in `EffectBody` in `src/ui/EffectsPanel.tsx`. Add an icon in `src/ui/effectIcons.ts` (an exhaustive `Record`: the type check fails until you do). That is all the add-effect pickers need: the phone's detail pane and add-effect list and the desktop "Add effect" modal (`AddEffectDialog`) reuse `EffectBody`, `EFFECT_ICONS` and `EFFECT_TYPES`. **The clock comes for free**: `NumField` and `HexField` give every number and colour an animation clock, labelled with the field's label (a bare `SliderField` or `ColorField` needs `animation={{ owner, id, field }}` to get one).
8. **SVG**: `src/export/svg.ts`. Either implement a native approximation (a new `case` in the effect loop that wraps `art`) or do nothing: unsupported kinds are reported in `dropped` automatically.
9. **Animation check**: every numeric field of your effect is animatable automatically, and `engine.test.ts` ("never rebuilds shaders, whatever value any animated effect parameter takes") sweeps all of them with extreme values. If it fails for yours, a *number* is choosing a shader branch (like Fluted glass `frost > 0`): either make it an enum or boolean, or add a floor in `state/animatable.ts` (`FLOORS`) that keeps the animated value on one side of the branch.
10. **Tests**: `normalize.test.ts` (enum fallback), `engine.test.ts` if there are compile-time options (`topologyKey` changes), `svg.test.ts` (dropped list or the new filter). Add a case to `CASES` in `scripts/verify/parity.mjs` so both backends are compared.
11. **Docs**: README effect list; `docs/architecture.md` if it introduces a new concept.

If the effect only moves coordinates (a warp, the lens), also decide whether it can be folded into the gradient: add its kind to `COORDINATE_KINDS`, give `createBasePass` a module for it (see `gl/nodes/lens.ts` for the smallest example) and remember the **reverse-order** rule. Keep the maths in a pure function so it can be unit-tested (`gl/lens.ts`).

## Add a bundled font face

1. `src/fonts/bundled.json`: add `{ "name", "slug", "family", "weight", "italic"?, "group" }`. `slug` is the family's id on [fontshare.com](https://www.fontshare.com/fonts) (the last part of its URL), `weight` is 100–900 and `italic` selects the italic of that weight; `name` is what documents store and the picker shows, so **never rename one** (old documents would lose their font); `group` is `Sans`, `Display`, `Serif` or `Script` (the picker's headings, and the generic family an SVG falls back to).
2. `npm run fonts` downloads what is missing into `public/fonts/` (git-ignored: the ITF Free Font License doesn't allow redistributing the files, only self-hosting them; see `AGENTS.md`). Only fonts whose licence permits self-hosting belong here, and an OFL font could be committed instead if you prefer.
3. `fonts.test.ts` checks names and files are unique; `text.mjs` loads every face in the manifest. A new group needs adding to `GROUPS` in `ui/FontPicker.tsx` (and `GENERIC_BY_GROUP` in `fonts/registry.ts` if it needs its own generic family).

A text effect's default font (`EFFECT_DEFAULTS.text.font`) must stay in the manifest (a test checks it).

## Add a string field to an effect

Numbers and `#rrggbb` colours are animatable and validated generically; a free string is neither. Like `text` and `font` of the text effect: sanitise it in `normalize.ts` (see `normalizeText`: length, control characters), and if it can look like a colour add its name to `IDENTITY_FIELDS` in `state/animatable.ts` so no clock or track can target it.

## Add an easing

`EASINGS` in `state/types.ts` → `CURVES` in `state/easing.ts` (a `Record`, so the compiler asks for it; it must return exactly 0 at 0 and 1 at 1, `ease()` guarantees the ends) → `EASING_LABELS`. The desktop inspector, the phone chips and the curve glyph (`ui/timeline/EasingGlyph.tsx`) pick it up from those; add it to the expectations in `easing.test.ts` and the order assertions in `e2e.mjs` / `mobile.mjs`.

## Make another kind of property animatable

Tracks point at a field of a colour layer or an effect (`TrackTarget`), and `resolveSettings` only knows those two owners. To animate something else (say, a root setting): extend `TrackTarget.owner`, teach `resolveSettings` (`state/animation.ts`) and `normalizeTimeline` (`state/normalize.ts`) about it, route its edits through the store interception (`keyframeEdit` in `state/store.ts`, invariant 17), cascade its deletion like `removeLayer` does, and give its control an `animation` prop. A value that picks a shader branch needs a range floor first (see "Add an effect kind", step 9).

## Add a layer shape

1. `SHAPES` in `state/types.ts`.
2. `layerAlpha()` in `src/gl/nodes/gradient.ts`: add the distance function `t` (0 centre → 1 edge); feather is applied for you.
3. UI: `SHAPE_OPTIONS` in `ui/options.ts`; which sliders show for the shape in `ui/ColorsPanel.tsx`; the extent outline in `ui/ColorHandles.tsx`.
4. SVG: a `xLayer()` in `export/svg.ts` and the dispatch in `buildSvg`. If it has no SVG primitive, approximate (see diamond/conic) and say so.
5. `SHAPES_WEIGHTED` in `state/randomize.ts` if "Randomise" should be able to pick it. `normalize.ts` picks up `SHAPES` automatically. Extend `svg.test.ts`.

## Add a blend mode

`BLEND_MODES` (`state/types.ts`) → `blendColors()` in `gl/color.ts` (W3C formulas, inputs in [0,1]) → `BLEND_OPTIONS` (`ui/options.ts`) → `CSS_BLEND` in `export/svg.ts` (typed as a `Record`, so the compiler reminds you).

## Add or change a size preset

`src/ui/sizePresets.ts`: add `p(id, label, width, height, icon)` to a group (or a new group). Ids must be unique and sizes must be renderable (`sizePresets.test.ts` enforces both). Brand icons come from `react-icons/fa6`; lucide has no brand icons (and simple-icons dropped LinkedIn). The platform sizes there are recommended upload sizes recalled from memory: verify against the platform if accuracy matters.

## Add an export format

**Raster image format**: add it to `RASTER_FORMATS` (`state/types.ts`; `normalizeExportPrefs` picks it up) → `encodeImage` in `export/encode.ts`. If browsers can encode it from a canvas, add its MIME to `CANVAS_MIME`; if not (AVIF is the example), add an encoder module + worker like `export/avif*.ts`, keep it lazy, and check `vite.config.ts` copes with any WASM it ships (`optimizeDeps.exclude`, `worker.format`). Then `FORMAT_LABELS` / `LOSSY` / `FLATTENS_ALPHA` in `ui/ExportPanel.tsx`, an export check in `scripts/verify/e2e.mjs` (decode the real download with sharp) and a node unit test of the encoder if it runs there (see `avif.test.ts`: Node needs the .wasm handed to `init`).

**Vector format**: it does not belong in the image format row. Follow the SVG pattern: its own function in `exportImage.ts`, its own panel and button in `ui/ExportPanel.tsx`, and a way to tell the user what is not supported.

**Animated format (video or GIF)**: add it to `MOTION_FORMATS` (`state/types.ts`; `normalizeMotionPrefs` picks it up) and give it a *frame sink* (`addFrame(rgba)`, `finish() → Blob`, `cancel()`; see `video.ts` and `gifClient.ts`). Plan its size and limits in `clip.ts` (`planMotion`, with a unit test), pick the sink in `exportMotion.ts`, and add its label and options to `ui/MotionExport.tsx`. Frames come from `FrameRenderer` at `t = i / fps` and are straight-alpha RGBA, top row first; flatten them with `flattenAlpha` if the format has no transparency. Keep every encoder behind a dynamic import (no three.js and nothing heavy at start-up), and if it is a dependency only imported lazily add it to `optimizeDeps.include` in `vite.config.ts` so the dev server doesn't reload the page the first time it is used. Check it with a real download in `e2e.mjs` (decode it: a `<video>` in the page for video, sharp for GIF) and offline in `pwa.mjs`.

## Change the document schema

Anything that changes the shape of `Settings` must stay loadable from old saves and share links:

1. Bump `version` in `Settings` and `createDefaultSettings`.
2. Teach `normalizeSettings` to read the previous shape (see `migrateLegacyEffects` for the pattern) and cover it in `normalize.test.ts`.
3. Keep the localStorage key names (`gradienttool:doc:v1`, `gradienttool:prefs:v1`): the schema version lives inside the document.

## Add a store action

Mutations of `Settings` go through `commit(next, key)`. The `key` groups rapid changes into one undo step (same key within 700 ms), so make it specific to the thing being edited (`fx:<id>:<fields>`), and unique for discrete actions (`add…:<id>`, `move…:<id>:<timestamp>`). UI-only state should use plain `set` so it stays out of history.

## Add a shadcn component

`npx shadcn@latest add <name>`. The style is Base UI based; API differs from Radix-flavoured examples you may remember (`onValueChange` payloads, `render` prop instead of `asChild`, arrays for slider/toggle-group values). Re-adding an existing component overwrites our hand edits; see `AGENTS.md` for the list.

## Add a new kind of static asset or lazy chunk

New JS chunks and imported assets are picked up by the service worker automatically **if their extension is in `workbox.globPatterns`** (`vite.config.ts`: `js,css,html,wasm,woff2,svg,png,webmanifest`). Add the extension there for anything else (fonts in other formats, JSON data, etc.), keep each file under `maximumFileSizeToCacheInBytes` (6 MiB) or raise it, and then run `node scripts/verify/pwa.mjs` after `npm run build`: it fails if the app can no longer load or export offline. Resources fetched from other origins are *not* available offline unless they get a `runtimeCaching` rule.

## Change the app icon

Edit `public/favicon.svg`, then `npm i --no-save sharp && node scripts/icons/generate.mjs` to regenerate `public/icons/*` and `public/apple-touch-icon.png`.
