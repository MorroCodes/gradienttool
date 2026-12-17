import { DEFAULT_DURATION, DEFAULT_FPS, type ColorLayer, type Effect, type EffectParams, type EffectType, type Settings, type Timeline } from './types'

let counter = 0
export const uid = () => `l${Date.now().toString(36)}${(counter++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`

export const makeLayer = (partial: Partial<ColorLayer> = {}): ColorLayer => ({
  id: uid(),
  visible: true,
  hex: '#ffffff',
  shape: 'radial',
  x: 0.5,
  y: 0.5,
  size: 0.5,
  feather: 0.8,
  opacity: 1,
  blend: 'normal',
  aspect: 1,
  angle: 0,
  sweep: 360,
  ...partial,
})

/** Parameters a freshly added effect starts with. */
export const EFFECT_DEFAULTS: { [K in EffectType]: EffectParams[K] } = {
  warp2d: { enabled: true, type: 'liquid', amount: 0.16, scale: 1.2, phase: 0, octaves: 2 },
  warp3d: {
    enabled: true,
    rotateX: 35,
    rotateY: 0,
    rotateZ: -12,
    perspective: 0.5,
    zoom: 1,
    displace: 0.18,
    scale: 1.6,
    phase: 0,
    shade: 0.6,
    lightAngle: 45,
    lightHeight: 0.6,
    fresnel: 0.3,
  },
  lens: { enabled: true, amount: 0.5, zoom: 1, repeat: true, cx: 0.5, cy: 0.5 },
  fluted: { enabled: true, count: 28, angle: 0, strength: 0.75, profile: 'round', frost: 0.15, highlight: 0, gap: 0.25 },
  glitch: { enabled: true, amount: 0.35, slices: 24, shift: 0.06, rgb: 0.35, scanlines: 0.2, shuffle: 0 },
  chromatic: { enabled: true, mode: 'radial', amount: 0.012, angle: 0, cx: 0.5, cy: 0.5, spectral: true },
  glow: { enabled: true, intensity: 0.9, threshold: 0.25, radius: 0.7, softness: 0.6, tint: '#fff2e0', blend: 'add' },
  vignette: { enabled: true, intensity: 0.5, radius: 0.85, softness: 0.6, roundness: 0.5, cx: 0.5, cy: 0.5, hex: '#000000', blend: 'multiply' },
  halftone: { enabled: true, mode: 'mono', shape: 'circle', size: 9, angle: 45, contrast: 1, mix: 1, invert: false, ink: '#0a0f2e', paper: '#fff4e0' },
  dither: { enabled: true, algorithm: 'bayer4', levels: 5, pixelSize: 2, mono: false, shadow: '#0a0f2e', highlight: '#ffe9b8', strength: 1 },
  grain: { enabled: true, amount: 0.045, size: 1, mono: true },
  text: { enabled: true, text: 'Gradient', font: 'Satoshi Bold', hex: '#ffffff', align: 'center', size: 160, letterSpacing: 0, lineHeight: 1.1, x: 0.5, y: 0.5, opacity: 1, blend: 'normal' },
}

export const makeEffect = <T extends EffectType>(type: T, over: Partial<EffectParams[T]> = {}, id = uid()): Effect<T> =>
  ({ id, kind: type, ...EFFECT_DEFAULTS[type], ...over }) as Effect<T>

export const createTimeline = (partial: Partial<Timeline> = {}): Timeline => ({ duration: DEFAULT_DURATION, fps: DEFAULT_FPS, tracks: [], ...partial })

export const createDefaultSettings = (): Settings => ({
  version: 2,
  width: 1600,
  height: 1000,
  background: { hex: '#0b1038', transparent: false },
  blendSpace: 'oklab',
  seed: 7,
  layers: [
    makeLayer({ id: 'blue', hex: '#2f52ff', x: 0.86, y: 0.14, size: 0.9, feather: 1, aspect: 1.3, angle: -20 }),
    makeLayer({ id: 'red', hex: '#ff2a3f', x: 0.12, y: 0.84, size: 0.85, feather: 1, aspect: 1.2, angle: 25 }),
    makeLayer({ id: 'yellow', hex: '#ffd23f', x: 0.58, y: 0.98, size: 0.55, feather: 1, blend: 'screen', aspect: 1.7 }),
  ],
  effects: [makeEffect('warp2d', {}, 'fx-warp'), makeEffect('glow', {}, 'fx-glow'), makeEffect('grain', {}, 'fx-grain')],
  effectsHidden: false,
  timeline: createTimeline(),
})

const layers = (...l: Partial<ColorLayer>[]) => l.map((p) => makeLayer(p))

export interface Preset {
  name: string
  build: () => Settings
}

const withBase = (over: Partial<Settings>): Settings => ({ ...createDefaultSettings(), ...over, version: 2 })

export const PRESETS: Preset[] = [
  { name: 'Sunset Glow', build: createDefaultSettings },
  {
    name: 'Aurora Glass',
    build: () =>
      withBase({
        background: { hex: '#050816', transparent: false },
        layers: layers(
          { hex: '#12e0a8', x: 0.25, y: 0.3, size: 0.6, feather: 0.95, aspect: 1.6, angle: -30 },
          { hex: '#6a3dff', x: 0.75, y: 0.55, size: 0.65, feather: 0.95, aspect: 1.3, angle: 35 },
          { hex: '#ff6ad5', x: 0.5, y: 0.95, size: 0.45, feather: 0.9, blend: 'screen', opacity: 0.85 },
        ),
        effects: [
          makeEffect('warp2d', { type: 'noise', amount: 0.2, scale: 1.1, octaves: 3 }),
          makeEffect('fluted', { count: 22, strength: 0.85, frost: 0.2, highlight: 0.5, gap: 0.3 }),
          makeEffect('glow', { intensity: 0.5, threshold: 0.4, radius: 0.7, softness: 0.5, tint: '#ffffff' }),
          makeEffect('grain'),
        ],
      }),
  },
  {
    name: 'Swirled Glass',
    build: () =>
      withBase({
        background: { hex: '#10061f', transparent: false },
        layers: layers(
          { hex: '#ff7a2f', x: 0.2, y: 0.25, size: 0.7, feather: 1, aspect: 1.3, angle: 30 },
          { hex: '#e02a9a', x: 0.78, y: 0.4, size: 0.7, feather: 1, aspect: 1.2, angle: -25 },
          { hex: '#5a3cff', x: 0.5, y: 0.95, size: 0.6, feather: 1, blend: 'screen', aspect: 1.6 },
        ),
        // Glass first, swirl second: the flutes themselves get twisted.
        effects: [
          makeEffect('fluted', { count: 30, strength: 1, frost: 0.2, highlight: 0.5, gap: 0.3 }),
          makeEffect('warp2d', { type: 'swirl', amount: 0.3, scale: 0.9 }),
          makeEffect('glow', { intensity: 0.6, threshold: 0.3, radius: 0.7, softness: 0.5 }),
          makeEffect('grain', { amount: 0.04 }),
        ],
      }),
  },
  {
    name: 'Pop Halftone',
    build: () =>
      withBase({
        background: { hex: '#fff4e0', transparent: false },
        layers: layers(
          { hex: '#ff3b5c', x: 0.25, y: 0.3, size: 0.55, feather: 0.8 },
          { hex: '#2d5bff', x: 0.78, y: 0.7, size: 0.6, feather: 0.8, blend: 'multiply' },
          { hex: '#ffd23f', x: 0.5, y: 0.5, size: 0.4, feather: 0.7, blend: 'multiply', opacity: 0.9 },
        ),
        effects: [
          makeEffect('warp2d', { type: 'sine', amount: 0.08, scale: 1.2, octaves: 2 }),
          makeEffect('halftone', { mode: 'cmyk', size: 8, angle: 15, contrast: 1.1, ink: '#101018', paper: '#fff4e0' }),
        ],
      }),
  },
  {
    name: 'Dream Dither',
    build: () =>
      withBase({
        background: { hex: '#120a2a', transparent: false },
        layers: layers(
          { hex: '#ff4fa3', x: 0.3, y: 0.35, size: 0.6, feather: 0.95 },
          { hex: '#41c9ff', x: 0.75, y: 0.7, size: 0.6, feather: 0.95, blend: 'screen' },
        ),
        effects: [
          makeEffect('warp2d', { type: 'liquid', amount: 0.18, scale: 1.2, octaves: 2 }),
          makeEffect('glow', { intensity: 0.5, threshold: 0.4, radius: 0.6, softness: 0.5, tint: '#ffffff' }),
          makeEffect('dither', { algorithm: 'bayer8', levels: 4, pixelSize: 3, shadow: '#120a2a', highlight: '#ffe9b8' }),
        ],
      }),
  },
]
