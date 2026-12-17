# Gradient Tool

A browser tool for building glowing gradients. Live preview runs on **WebGPU** through react-three-fiber (with an automatic WebGL2 fallback); the UI uses **shadcn/ui** and **Tailwind CSS v4**.

```bash
npm install
npm run dev        # Vite prints the URL (usually http://localhost:5173); first fetches the text fonts (see "Text and fonts")
npm run build      # type-check + production build
npm run typecheck  # types only, fast
npm test           # unit tests (vitest)
npm run lint
npm run fonts      # (re)download the bundled text fonts into public/fonts; dev and build do it automatically
npm run preview    # after a build: serve the production build (service worker / offline works here, not in dev)
```

Append `?backend=webgl` to the URL to force the WebGL2 backend.

## Features

**Colors** – any number of free-floating layers. Each has a hex colour, position (drag the handle on the canvas), size, feather, opacity, shape and blend mode.

| Shape | Behaviour |
|---|---|
| Radial | Ellipse with stretch and rotation |
| Linear | Fades out along a direction |
| Conic | Angular fade around the centre, with sweep |
| Reflected | Linear gradient mirrored about the centre line |
| Diamond | Manhattan-distance falloff, with stretch and rotation |

Blend modes match CSS `mix-blend-mode` (multiply, screen, overlay, dodge, burn, soft/hard light, difference, exclusion) plus *Add*. Layers can be blended in OKLab (default), sRGB or linear light, and the background can be transparent.

**Effects** – a stack you control. Add as many as you like, use the same effect several times, drag them (or use the arrow keys on the grip) to change the order, and switch each one on or off with its checkbox. *Add effect* opens a modal showing every effect with its icon. The eye next to it hides or shows the whole stack at once (handy for comparing against the plain gradient): each effect keeps its own on/off setting, and hidden effects are left out of exports too. Effects are applied from top to bottom, so order changes the result: *Fluted glass → Warp 2D (swirl)* twists the flutes themselves, while *Warp 2D → Fluted glass* leaves them straight over a swirled gradient.

Available: warp 2D (liquid / noise / waves / swirl), warp 3D (tilt, perspective, displaced surface with lighting), lens distortion (barrel / pincushion, adjustable centre and zoom, optionally leaving the outside empty for a globe look), fluted glass, glitch, chromatic aberration, glow, vignette, halftone (mono / colour dots / CMYK), dithering (Bayer 2/4/8, blue noise, white noise), grain and **text** (below).

**Text** is an effect like the others, so it can be placed anywhere in the stack, repeated, reordered and animated: put it above a warp and the warp bends it, below and it stays straight. It has the text itself (several lines are fine), a font, colour, left / centre / right alignment, font size, letter spacing, line height, opacity, a blend mode (the same thirteen as colours) and a position. A **handle on the canvas** (a small *T*) drags the text; it sits at the point the alignment is anchored to, and the selected text shows a dashed outline of its box. Font size is in px on a 1000 px tall canvas (like halftone cells), and every number on it can be keyframed.

### Text and fonts

The font picker is searchable and has four sources:

- **Bundled** – 32 faces from [Fontshare](https://www.fontshare.com) (sans, display, serif, script: Satoshi, General Sans, Cabinet Grotesk, Clash Display, Erode, Gambetta, Boska, Zodiak…), hosted with the app and available offline. Their licence (ITF Free Font License) allows self-hosting but not redistribution, so the files are **not in the repository**: `npm run dev` and `npm run build` download them into `public/fonts/` (git-ignored) with `scripts/fonts/fetch.mjs`, and `npm run fonts` does it on demand. If you are offline when you build, the missing faces fall back to a system font and the picker says so. The list is `src/fonts/bundled.json`.
- **System** – generic sans-serif, serif and monospace.
- **Upload font** – any `.ttf`, `.otf`, `.woff` or `.woff2` file. It stays on your device (IndexedDB), is checked by loading it, and is there again after a reload. It is not part of the saved document or a share link, only its name is, so someone opening the link needs the same font.
- **Installed fonts** – *Use installed fonts* lists the fonts on your computer through the browser's Local Font Access API. That exists in Chrome, Edge and Opera on desktop only (not Firefox, Safari or phones; the button isn't shown elsewhere), asks permission the first time, and remembers it. Nothing is uploaded.

Text is drawn by the browser's own text engine at the exact pixel size of the picture, so it is as crisp as page text and kerning and ligatures are right; what you see is what a 4× export draws (up to the browser's glyph hinting: strokes at very small preview sizes can be a few percent heavier). A document that names a font this browser doesn't have still renders, with a fallback font and a warning on the panel. The preview resolution follows the quality setting, so text is softer in *Low* than in an export.

Warps at the very top of the stack move the gradient's own coordinates, so they stay perfectly sharp. A warp placed after another effect resamples the image produced so far (edges mirror), which is what lets it distort things like glass.

**Animation** – the timeline sits under the canvas (hide it from the toolbar, drag its top edge to resize it).

- *Clocks.* Every slider and every colour of a colour layer or an effect has a clock. Click it and that property becomes a row on the timeline, with one keyframe holding its current value. Click it again to take the row off: the value at the playhead becomes the property's plain value.
- *Keyframes.* Move the playhead (click or drag the ruler; it snaps to a grid, see *Snapping* below), then change the slider, type a value, pick a colour or drag the colour's handle on the canvas, and a keyframe appears at the playhead. Only properties whose clock is on get keyframes; everything else edits as it always did, wherever the playhead is. Select a keyframe to set its time and value; drag it to move it, double-click a row to add one, `Delete` removes it. Colours blend in OKLab.
- *Easing.* Each keyframe has an easing for the stretch from it to the next: linear, ease in, ease out, ease in-out, circ, bounce or elastic (bounce and elastic overshoot, but never past the slider's range). A property starts linear, and a keyframe you add takes the easing of the one before it, so once you pick bounce the next keyframes of that property are bounce too (other properties are unaffected).
- *Snapping.* Scrubbing, moving keyframes and adding them by double-click land on a grid, 10 per second by default (1 to 20 per second in the Animation panel). The magnet button in the transport bar turns it off so keyframes can be placed exactly; hold `Shift` to bypass it for a single gesture. The arrow keys and step buttons always move by one frame. The choice is remembered.
- *Groups.* Each colour or effect on the timeline is a heading that folds away with its arrow; the folded heading keeps grey copies of the keyframes inside it. Turning on a clock inside a folded group unfolds it.
- *Playback.* `Space` plays and pauses, `←`/`→` step a frame (`Shift`: a second), `Home`/`End` jump to the ends. Playback follows the clock, so a slow GPU drops frames instead of slowing the animation. Loop is on by default.
- *Length.* 10 s by default; the length and the frame rate are in the **Animation** panel in the right-hand sidebar, under Canvas. Shortening the timeline keeps keyframes past the new end (drawn dimmed, never reached).
- *What moves.* Everything numeric or a colour. The effects that flow over time have an explicit parameter to keyframe instead of a speed: **Flow** (warp 2D), **Wave phase** (warp 3D) and **Shuffle** (glitch). Switches and menus (shape, blend, an effect's on/off…) can't be animated.
- *Also.* Duplicating a colour or an effect copies its animation, deleting one deletes it, and *Randomise colours* (which replaces the colours) takes their animations with it; presets and *Reset* start with an empty timeline.
- *Exports.* A still (PNG, JPEG, WebP, AVIF, SVG) is the frame under the playhead. The whole timeline exports as **MP4, WebM or GIF** from the Video & GIF section of the Export panel (below).

**Canvas** – the Canvas panel sits at the top right, above Export. Drag any edge or corner of the artboard to resize it (`Shift` keeps the aspect ratio, `Alt` resizes from the centre), type a size, or pick a preset: LinkedIn, Instagram (story, post formats, profile), Facebook, X, YouTube, Pinterest, phone wallpapers (iPhone and Android), desktop wallpapers and general ratios, each with an icon. Scroll to pan, `Ctrl`/pinch to zoom. Background colour and transparency, colour blending space and the noise seed are in the same panel.

**Preview quality** – *Low / Medium / High / Extreme*, or *Auto*. On first visit Auto runs a short GPU benchmark of a demanding effect stack and picks the highest tier that holds its frame budget; the result is cached per device. While you drag something, the render scale drops temporarily if frames get slow. Export is always full resolution, whatever the preview quality.

**Export** – in the panel on the right (hide it from the toolbar; on a phone it is the Export tab).

- *Image*: PNG, JPEG, WebP or AVIF at 1–4× (capped by the GPU texture limit and a 36 MP budget), with a quality slider for the lossy formats. PNG, WebP and AVIF keep transparency; JPEG fills it with the background colour (the panel says so). AVIF is encoded with libavif compiled to WebAssembly in a Web Worker, because browsers can't encode AVIF from a canvas; it is only downloaded when you export one, and files are small but encode slower than the other formats (about 6 s for 25 MP).
- *Video & GIF* exports the whole timeline, frame by frame, with the same renderer as a still (so a frame is exactly what you would get by parking the playhead there and exporting a PNG). It needs at least one animated property; otherwise the panel says so.
  - *MP4* (H.264) plays everywhere; *WebM* (VP9, falling back to VP8 or AV1) is the open alternative. Both are encoded in the browser with WebCodecs, so the buttons are greyed out if your browser can't encode that format. The frame rate is the timeline's (set in the Animation panel). Size is 0.5×, 1× or 2× the canvas (rounded to even numbers, capped at 4K), and the quality slider trades file size for detail.
  - *GIF* has its own size (0.25×, 0.5×, 1×; at most 1920×1080) and frame rate (10 to 30), up to 1000 frames, and loops forever. A GIF has 256 colours per frame, so a smooth gradient is *dithered* (the checkbox turns it off) to avoid visible bands; the dither pattern is fixed, so it doesn't shimmer from frame to frame. Frame times are rounded so the clip is exactly as long as the timeline. Expect large files: use a smaller size or a lower frame rate, or choose MP4 or WebM.
  - Video and GIF have no transparency here: a transparent background is filled with the background colour (the panel says so). While exporting, a progress bar and **Cancel** replace the button, playback pauses, and the other downloads wait. Nothing in your document changes.
- *SVG* has its own panel and download button, marked "Partial support", because it can't reproduce everything:
  - *Vector approximation* uses native gradients, blend modes and filters. Colours, feather, opacity, blend modes, 2D warp, glow, vignette, grain and text carry over and look close to the render. Text is kept as live `<text>` in the font's family, weight and slant, so the SVG looks right wherever that font is installed and falls back to a generic family elsewhere (an SVG can't carry a font). 3D warp, fluted glass, glitch, chromatic aberration, halftone, dithering and the swirl warp are shader-only and are left out (the panel lists which ones are in your document).
  - *Embedded image* wraps a full-resolution PNG in an SVG, at the scale chosen in the image section.

**Also** – settings saved by earlier versions are migrated automatically; undo/redo (`Ctrl+Z`, `Ctrl+Shift+Z`), presets, randomise, save/load settings as JSON, shareable links, autosave.

## Architecture and contributing

Start with [`AGENTS.md`](AGENTS.md) (map, invariants, conventions, known gaps). Details: [`docs/architecture.md`](docs/architecture.md), [`docs/extending.md`](docs/extending.md) (checklists for adding effects, shapes, presets…), [`docs/testing.md`](docs/testing.md) (unit tests and the browser verification harness in `scripts/verify/`).

```
src/
  state/    zustand store (settings, history, prefs), defaults/presets, normalisation of untrusted input
  fonts/    the font registry: bundled faces (fetched from Fontshare), system, uploaded (IndexedDB) and installed fonts, lazy loading
  gl/       engine, TSL shader modules, preview quality tiers, device benchmark
    engine.ts        builds one pass per enabled effect from the stack, renders to the canvas or an offscreen target
    nodes/           gradient (layers, blend modes), warp, distort (fluted/glitch/chromatic), glow, post (vignette, halftone, dither, grain, output), text (canvas-drawn bitmap blended in a pass)
  export/   raster encoding, SVG generation, export sizing, the frame renderer, video (Mediabunny) and GIF (worker) export
  ui/       sidebars (colours, effect stack, canvas + animation + export), artboard (resize, zoom/pan/pinch, colour handles, hideable for a clean view), toolbar
  ui/timeline/ the desktop timeline: transport, ruler, tracks, keyframes and their inspector (the phone reuses its keyframe and scrub parts)
  ui/mobile/ the phone layout: editing sheet under the canvas, tab bar, touch reordering, scrub strip, right-hand menu
scripts/verify/   Playwright harness: UI end-to-end, phone layout, the text effect, offline/PWA and WebGPU/WebGL2 render parity
scripts/fonts/    fetches the bundled fonts from Fontshare (they are licensed for self-hosting, not for committing)
```

Shaders are written in TSL, so the same graph runs on WebGPU and WebGL2; the two backends were compared pixel by pixel and match. Slider values are uniforms: only structural changes (adding a layer, changing a shape or blend mode, adding, removing, enabling or reordering effects of different kinds) rebuild the shader graph, so dragging never recompiles. Swapping two effects of the same kind just swaps their parameters.

Everything that depends on resolution is expressed relative to the artboard height (blob sizes, warp scale, halftone/dither cells, glow radius, grain), so the preview and a 4× export look the same.

### Animation under the hood

Time enters in exactly one place, `resolveSettings(settings, t)`: the document's keyframed fields are replaced by their value at `t`, and the engine just renders the result. Shaders never see a clock, so the preview, a still export and every frame of a video or GIF all come from the same function, and the keyframes are plain serialisable data in `Settings.timeline` (saved, shared and undoable like everything else). Animated values are only ever uniforms, so playing never recompiles a shader: the one numeric setting that would (Fluted glass *Frost*, which switches a blur on at any value above 0) is kept just above 0 while it is animated.

### Video and GIF under the hood

A clip is a loop over `FrameRenderer.frame(t)` (`src/export/frames.ts`): the engine and the render target are built once, and every frame is `resolveSettings(settings, i / fps)`, a render and a read-back. `renderPixels`, used by every still, is one frame of the same class. MP4 and WebM are muxed by [Mediabunny](https://mediabunny.dev) from WebCodecs `VideoEncoder` output (a lazy chunk, loaded on the first export). GIFs are written by a small encoder of ours on top of [gifenc](https://github.com/mattdesl/gifenc) (its quantiser and writer, with our own dithering and palette mapping), in a Web Worker: each frame gets its own palette and an 8×8 ordered dither, so frames never flicker against each other and compress well. The pure parts (sizes, frame counts, GIF delays, bitrate, the GIF palette and dither) are unit-tested; the real encoders are checked end to end in `scripts/verify`.

## On a phone

Below 1024px wide (and on any landscape phone) the app switches to a touch layout built around the canvas:

- The gradient is on top and **the editing sheet never covers it**: the sheet sits under the canvas and the canvas re-fits above it, always keeping at least 40% of the screen. Long panels scroll inside the sheet. Drag the handle (or tap it) to switch between half and tall; drag it down to close.
- A tab bar at the bottom opens **Colors, Effects, Timeline, Canvas** and **Export**, each with an icon and a small status line (`3 colours`, `4 on`, `2 · 10 s`, `1080×1350`, `PNG 2×`). Tap the open tab to collapse the sheet. Colors is open by default.
- Colors and effects are lists you reorder by dragging the grip. Tapping one slides its controls over the list, with a back arrow; "Add effect" shows a grid of every effect.
- Animation: the clock sits at the end of each slider and colour row (a full-size touch target). Once something is animated, a **play and scrub strip** appears between the canvas and the sheet: play, the time, a bar to drag along (ticks mark the keyframes) and loop. It takes its height from the sheet, so the canvas still keeps its 40%. The Timeline tab lists the animated properties as lanes: drag along a lane to scrub, tap a diamond for its pane (easing chips, time with one-frame steps, value), drag a diamond to move it, or use **+** to add a keyframe at the playhead. Titles fold away (their grey keyframes stay beside them), and the magnet button in the tab's header turns snapping on and off. Length and frame rate are at the bottom of the Canvas tab.
- Video & GIF export lives in the Export tab, under the image export. It keeps running if you switch tabs.
- Floating icons on the canvas: undo, redo, hide/show the interface (a clean view of just the gradient), and **⋯**, which opens a drawer from the right with presets, randomise, share/save/load/reset, preview quality and the performance test, and the install option.
- Pinch to zoom, drag to pan, double-tap to fit; drag the corners of the canvas to resize it. In landscape the sheet docks to the side with a vertical tab rail.

## Offline and installable (PWA)

The app works with no internet connection. It is a static, fully client-side site (see "Architecture"), so a service worker (Workbox, via `vite-plugin-pwa`) saves the whole thing on the device the first time you open it: the interface, the renderer, the AVIF encoder, the video and GIF encoders, the fonts we host and the icons and the bundled text fonts, about 11 MB uncompressed and ~5 MB over the wire. After that you can open it, edit, and export PNG, JPEG, WebP, AVIF, SVG, MP4, WebM and GIF with the network off. Your work is autosaved in the browser as before.

- **Install it**: Chrome/Edge offer an install button in the address bar and an *Install app* item in the toolbar's *Document* menu; on Safari use *Share → Add to Dock / Home Screen*. The toolbar shows an *Offline* badge when you have no connection.
- **Updates** download quietly in the background. A toast then offers *Reload*; nothing changes until you press it, so an update never interrupts an edit.
- **Only in production builds.** The service worker is disabled in `npm run dev`. To try it: `npm run build && npm run preview`, then open the printed URL (service workers need `localhost` or HTTPS).
- **The General Sans font is the one thing that isn't guaranteed offline.** It is loaded from Fontshare, so it is cached the second time you open the app online (the first visit installs the worker, and only pages controlled by the worker get their requests cached). Until then, or if you go offline straight after the very first visit, the UI uses your system sans-serif font. Everything works either way. To make it fully self-contained, self-host the font (see *Notes*): files in `src/` or `public/` are precached automatically.
- **Hosting**: any static host works. Serve `.wasm` as `application/wasm`. The app assumes it is served from the site root; for a sub-path, set Vite's `base` and the manifest's `start_url`/`scope` together.
- It is a desktop-style interface (two fixed side panels). It installs on phones, but the layout isn't responsive yet.

## Notes

- WebGPU is used when the browser provides it; otherwise the WebGL2 backend takes over (the toolbar badge shows which one is active).
- Fonts: the interface uses [General Sans](https://www.fontshare.com/fonts/general-sans), loaded from Fontshare via the stylesheet link in `index.html` (system sans-serif until it arrives, or if it's blocked). Numeric readouts, hex codes and small labels use [JetBrains Mono](https://www.jetbrains.com/lp/mono/), self-hosted through `@fontsource-variable/jetbrains-mono`. To self-host General Sans instead, download it from Fontshare, add an `@font-face` for it in `src/index.css` and remove the two Fontshare `<link>` tags.
- Very large exports allocate several full-size GPU textures. The tool caps exports at 8192 px per side and 36 MP (video: 4096 px per side and 4K; GIF: 1920×1080 and 1000 frames). Video is encoded by the browser (WebCodecs), so which formats are offered depends on the browser and device; GIF works everywhere.
- `navigator` APIs such as the eyedropper are used only where available.
