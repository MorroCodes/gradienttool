# Gradient Tool

A browser tool for building glowing gradients. Live preview runs on **WebGPU** through react-three-fiber (with an automatic WebGL2 fallback); the UI uses **shadcn/ui** and **Tailwind CSS v4**.

```bash
npm install
npm run dev        # Vite prints the URL (usually http://localhost:5173)
npm run build      # type-check + production build
npm run typecheck  # types only, fast
npm test           # unit tests (vitest)
npm run lint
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

**Effects** – a stack you control. Add as many as you like, use the same effect several times, drag them (or use the arrow keys on the grip) to change the order, and switch each one on or off with its checkbox. Effects are applied from top to bottom, so order changes the result: *Fluted glass → Warp 2D (swirl)* twists the flutes themselves, while *Warp 2D → Fluted glass* leaves them straight over a swirled gradient.

Available: warp 2D (liquid / noise / waves / swirl), warp 3D (tilt, perspective, displaced surface with lighting), fluted glass, glitch, chromatic aberration, glow, vignette, halftone (mono / colour dots / CMYK), dithering (Bayer 2/4/8, blue noise, white noise) and grain.

Warps at the very top of the stack move the gradient's own coordinates, so they stay perfectly sharp. A warp placed after another effect resamples the image produced so far (edges mirror), which is what lets it distort things like glass.

**Canvas** – the Canvas panel sits at the top right, above Export. Drag any edge or corner of the artboard to resize it (`Shift` keeps the aspect ratio, `Alt` resizes from the centre), type a size, or pick a preset: LinkedIn, Instagram (story, post formats, profile), Facebook, X, YouTube, Pinterest, phone wallpapers (iPhone and Android), desktop wallpapers and general ratios, each with an icon. Scroll to pan, `Ctrl`/pinch to zoom. Background colour and transparency, colour blending space and the noise seed are in the same panel.

**Preview quality** – *Low / Medium / High / Extreme*, or *Auto*. On first visit Auto runs a short GPU benchmark of a demanding effect stack and picks the highest tier that holds its frame budget; the result is cached per device. While you drag something, the render scale drops temporarily if frames get slow. Export is always full resolution, whatever the preview quality.

**Export** – in the panel on the right (hide it from the toolbar): PNG, JPEG, WebP at 1–4× (capped by the GPU texture limit and a 36 MP budget), with transparency for PNG/WebP. SVG comes in two flavours:

- *Vector approximation* uses native gradients, blend modes and filters. Colours, feather, opacity, blend modes, 2D warp, glow, vignette and grain carry over and look close to the render. 3D warp, fluted glass, glitch, chromatic aberration, halftone and dithering are shader-only and are left out (the export panel lists which ones).
- *Embedded image* wraps a full-resolution PNG in an SVG.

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
  ui/       sidebars (colours, effect stack, canvas + export), artboard (resize, zoom/pan, colour handles), toolbar
scripts/verify/   Playwright harness: UI end-to-end and WebGPU/WebGL2 render parity
```

Shaders are written in TSL, so the same graph runs on WebGPU and WebGL2; the two backends were compared pixel by pixel and match. Slider values are uniforms: only structural changes (adding a layer, changing a shape or blend mode, adding, removing, enabling or reordering effects of different kinds) rebuild the shader graph, so dragging never recompiles. Swapping two effects of the same kind just swaps their parameters.

Everything that depends on resolution is expressed relative to the artboard height (blob sizes, warp scale, halftone/dither cells, glow radius, grain), so the preview and a 4× export look the same.

### Ready for animation

Stills are the only output today, but the engine is built for motion later: a single `time` uniform drives every time-dependent effect, rendering is a pure function (`engine.render({ target, width, height, time })`), noise is seeded rather than random, and the settings are plain serialisable data that keyframes can later target. A video export would loop over `time` using the same offscreen path as image export.

## Notes

- WebGPU is used when the browser provides it; otherwise the WebGL2 backend takes over (the toolbar badge shows which one is active).
- Fonts: the interface uses [General Sans](https://www.fontshare.com/fonts/general-sans), loaded from Fontshare via the stylesheet link in `index.html` (system sans-serif until it arrives, or if it's blocked). Numeric readouts, hex codes and small labels use [JetBrains Mono](https://www.jetbrains.com/lp/mono/), self-hosted through `@fontsource-variable/jetbrains-mono`. To self-host General Sans instead, download it from Fontshare, add an `@font-face` for it in `src/index.css` and remove the two Fontshare `<link>` tags.
- Very large exports allocate several full-size GPU textures. The tool caps exports at 8192 px per side and 36 MP.
- `navigator` APIs such as the eyedropper are used only where available.
