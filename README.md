# Gradient Tool

A browser tool for building glowing gradients. Live preview runs on **WebGPU** through react-three-fiber (with an automatic WebGL2 fallback); the UI uses **shadcn/ui** and **Tailwind CSS v4**.

```bash
npm install
npm run dev        # Vite prints the URL (usually http://localhost:5173)
npm run build      # type-check + production build
npm run typecheck  # types only, fast
npm test           # unit tests (vitest)
npm run lint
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

**Effects** – a stack you control. Add as many as you like, use the same effect several times, drag them (or use the arrow keys on the grip) to change the order, and switch each one on or off with its checkbox. The eye next to *Add effect* hides or shows the whole stack at once (handy for comparing against the plain gradient): each effect keeps its own on/off setting, and hidden effects are left out of exports too. Effects are applied from top to bottom, so order changes the result: *Fluted glass → Warp 2D (swirl)* twists the flutes themselves, while *Warp 2D → Fluted glass* leaves them straight over a swirled gradient.

Available: warp 2D (liquid / noise / waves / swirl), warp 3D (tilt, perspective, displaced surface with lighting), lens distortion (barrel / pincushion, adjustable centre and zoom, optionally leaving the outside empty for a globe look), fluted glass, glitch, chromatic aberration, glow, vignette, halftone (mono / colour dots / CMYK), dithering (Bayer 2/4/8, blue noise, white noise) and grain.

Warps at the very top of the stack move the gradient's own coordinates, so they stay perfectly sharp. A warp placed after another effect resamples the image produced so far (edges mirror), which is what lets it distort things like glass.

**Canvas** – the Canvas panel sits at the top right, above Export. Drag any edge or corner of the artboard to resize it (`Shift` keeps the aspect ratio, `Alt` resizes from the centre), type a size, or pick a preset: LinkedIn, Instagram (story, post formats, profile), Facebook, X, YouTube, Pinterest, phone wallpapers (iPhone and Android), desktop wallpapers and general ratios, each with an icon. Scroll to pan, `Ctrl`/pinch to zoom. Background colour and transparency, colour blending space and the noise seed are in the same panel.

**Preview quality** – *Low / Medium / High / Extreme*, or *Auto*. On first visit Auto runs a short GPU benchmark of a demanding effect stack and picks the highest tier that holds its frame budget; the result is cached per device. While you drag something, the render scale drops temporarily if frames get slow. Export is always full resolution, whatever the preview quality.

**Export** – in the panel on the right (hide it from the toolbar; on a phone it is the Export tab).

- *Image*: PNG, JPEG, WebP or AVIF at 1–4× (capped by the GPU texture limit and a 36 MP budget), with a quality slider for the lossy formats. PNG, WebP and AVIF keep transparency; JPEG fills it with the background colour (the panel says so). AVIF is encoded with libavif compiled to WebAssembly in a Web Worker, because browsers can't encode AVIF from a canvas; it is only downloaded when you export one, and files are small but encode slower than the other formats (about 6 s for 25 MP).
- *SVG* has its own panel and download button, marked "Partial support", because it can't reproduce everything:
  - *Vector approximation* uses native gradients, blend modes and filters. Colours, feather, opacity, blend modes, 2D warp, glow, vignette and grain carry over and look close to the render. 3D warp, fluted glass, glitch, chromatic aberration, halftone, dithering and the swirl warp are shader-only and are left out (the panel lists which ones are in your document).
  - *Embedded image* wraps a full-resolution PNG in an SVG, at the scale chosen in the image section.

**Also** – settings saved by earlier versions are migrated automatically; undo/redo (`Ctrl+Z`, `Ctrl+Shift+Z`), presets, randomise, save/load settings as JSON, shareable links, autosave.

## Architecture and contributing

Start with [`AGENTS.md`](AGENTS.md) (map, invariants, conventions, known gaps). Details: [`docs/architecture.md`](docs/architecture.md), [`docs/extending.md`](docs/extending.md) (checklists for adding effects, shapes, presets…), [`docs/testing.md`](docs/testing.md) (unit tests and the browser verification harness in `scripts/verify/`).

```
src/
  state/    zustand store (settings, history, prefs), defaults/presets, normalisation of untrusted input
  gl/       engine, TSL shader modules, preview quality tiers, device benchmark
    engine.ts        builds one pass per enabled effect from the stack, renders to the canvas or an offscreen target
    nodes/           gradient (layers, blend modes), warp, distort (fluted/glitch/chromatic), glow, post (vignette, halftone, dither, grain, output)
  export/   raster encoding, SVG generation, export sizing
  ui/       sidebars (colours, effect stack, canvas + export), artboard (resize, zoom/pan/pinch, colour handles, hideable for a clean view), toolbar
  ui/mobile/ the phone layout: editing sheet under the canvas, tab bar, touch reordering, right-hand menu
scripts/verify/   Playwright harness: UI end-to-end, phone layout, offline/PWA and WebGPU/WebGL2 render parity
```

Shaders are written in TSL, so the same graph runs on WebGPU and WebGL2; the two backends were compared pixel by pixel and match. Slider values are uniforms: only structural changes (adding a layer, changing a shape or blend mode, adding, removing, enabling or reordering effects of different kinds) rebuild the shader graph, so dragging never recompiles. Swapping two effects of the same kind just swaps their parameters.

Everything that depends on resolution is expressed relative to the artboard height (blob sizes, warp scale, halftone/dither cells, glow radius, grain), so the preview and a 4× export look the same.

### Ready for animation

Stills are the only output today, but the engine is built for motion later: a single `time` uniform drives every time-dependent effect, rendering is a pure function (`engine.render({ target, width, height, time })`), noise is seeded rather than random, and the settings are plain serialisable data that keyframes can later target. A video export would loop over `time` using the same offscreen path as image export.

## On a phone

Below 1024px wide (and on any landscape phone) the app switches to a touch layout built around the canvas:

- The gradient is on top and **the editing sheet never covers it**: the sheet sits under the canvas and the canvas re-fits above it, always keeping at least 40% of the screen. Long panels scroll inside the sheet. Drag the handle (or tap it) to switch between half and tall; drag it down to close.
- A tab bar at the bottom opens **Colors, Effects, Canvas** and **Export**, each with an icon and a small status line (`3 colours`, `4 on`, `1080×1350`, `PNG 2×`). Tap the open tab to collapse the sheet. Colors is open by default.
- Colors and effects are lists you reorder by dragging the grip. Tapping one slides its controls over the list, with a back arrow; "Add effect" shows a grid of every effect.
- Floating icons on the canvas: undo, redo, hide/show the interface (a clean view of just the gradient), and **⋯**, which opens a drawer from the right with presets, randomise, share/save/load/reset, preview quality and the performance test, and the install option.
- Pinch to zoom, drag to pan, double-tap to fit; drag the corners of the canvas to resize it. In landscape the sheet docks to the side with a vertical tab rail.

## Offline and installable (PWA)

The app works with no internet connection. It is a static, fully client-side site (see "Architecture"), so a service worker (Workbox, via `vite-plugin-pwa`) saves the whole thing on the device the first time you open it: the interface, the renderer, the AVIF encoder, the fonts we host and the icons, about 10 MB uncompressed and ~4 MB over the wire. After that you can open it, edit, and export PNG, JPEG, WebP, AVIF and SVG with the network off. Your work is autosaved in the browser as before.

- **Install it**: Chrome/Edge offer an install button in the address bar and an *Install app* item in the toolbar's *Document* menu; on Safari use *Share → Add to Dock / Home Screen*. The toolbar shows an *Offline* badge when you have no connection.
- **Updates** download quietly in the background. A toast then offers *Reload*; nothing changes until you press it, so an update never interrupts an edit.
- **Only in production builds.** The service worker is disabled in `npm run dev`. To try it: `npm run build && npm run preview`, then open the printed URL (service workers need `localhost` or HTTPS).
- **The General Sans font is the one thing that isn't guaranteed offline.** It is loaded from Fontshare, so it is cached the second time you open the app online (the first visit installs the worker, and only pages controlled by the worker get their requests cached). Until then, or if you go offline straight after the very first visit, the UI uses your system sans-serif font. Everything works either way. To make it fully self-contained, self-host the font (see *Notes*): files in `src/` or `public/` are precached automatically.
- **Hosting**: any static host works. Serve `.wasm` as `application/wasm`. The app assumes it is served from the site root; for a sub-path, set Vite's `base` and the manifest's `start_url`/`scope` together.
- It is a desktop-style interface (two fixed side panels). It installs on phones, but the layout isn't responsive yet.

## Notes

- WebGPU is used when the browser provides it; otherwise the WebGL2 backend takes over (the toolbar badge shows which one is active).
- Fonts: the interface uses [General Sans](https://www.fontshare.com/fonts/general-sans), loaded from Fontshare via the stylesheet link in `index.html` (system sans-serif until it arrives, or if it's blocked). Numeric readouts, hex codes and small labels use [JetBrains Mono](https://www.jetbrains.com/lp/mono/), self-hosted through `@fontsource-variable/jetbrains-mono`. To self-host General Sans instead, download it from Fontshare, add an `@font-face` for it in `src/index.css` and remove the two Fontshare `<link>` tags.
- Very large exports allocate several full-size GPU textures. The tool caps exports at 8192 px per side and 36 MP.
- `navigator` APIs such as the eyedropper are used only where available.
