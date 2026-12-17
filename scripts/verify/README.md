# scripts/verify

Browser-level verification for Gradient Tool (UI end-to-end checks and WebGPU/WebGL2 render parity). It has its own `package.json` so Playwright and sharp stay out of the app's dependencies.

```bash
npm install && npx playwright install chromium
BASE_URL=http://localhost:<dev-server-port> npm run e2e            # UI, WebGL2 backend
BASE_URL=http://localhost:<dev-server-port> npm run e2e:webgpu     # same, WebGPU backend
BASE_URL=http://localhost:<dev-server-port> npm run parity         # render parity + effect-order checks
BASE_URL=http://localhost:<dev-server-port> npm run text           # the text effect: UI, fonts (upload, installed fonts stubbed), handle, keyframes, SVG, phone
BASE_URL=http://localhost:<dev-server-port> npm run mobile         # phone layout (touch emulation): the sheet never covers the canvas, drags, menu, export
(cd ../.. && npm run build) && npm run pwa                         # offline / PWA checks (serves the production build itself)
```

Needs `npm run dev` running (the scripts use the dev-only `window.__gt` hook). Read [`docs/testing.md`](../../docs/testing.md) first: it explains what headless Chromium can and cannot show (notably: WebGPU canvases are not captured in screenshots).
