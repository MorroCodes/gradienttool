import { describe, expect, it } from 'vitest'
import { resolveSettings } from '@/state/animation'
import { createDefaultSettings, createTimeline, makeEffect, makeLayer } from '@/state/defaults'
import { EFFECT_TYPES, type EffectType, type Settings, type Track } from '@/state/types'
import { topologyKey } from './engine'

const withStack = (...kinds: EffectType[]): Settings => ({ ...createDefaultSettings(), effects: kinds.map((k) => makeEffect(k)) })

describe('topologyKey', () => {
  it('ignores slider-style values so dragging never recompiles shaders', () => {
    const a = createDefaultSettings()
    const b = createDefaultSettings()
    Object.assign(b.effects[1], { intensity: 2 })
    Object.assign(b.effects[0], { amount: 0.4 })
    b.layers[0].x = 0.9
    b.layers[0].hex = '#00ff00'
    b.layers[0].feather = 0.1
    b.seed = 99
    b.width = 800
    expect(topologyKey(b)).toBe(topologyKey(a))
  })

  it('changes when the shader graph has to change', () => {
    const base = topologyKey(createDefaultSettings())
    const variants: ((s: Settings) => void)[] = [
      (s) => s.effects.push(makeEffect('fluted')),
      (s) => (s.layers[0].shape = 'conic'),
      (s) => (s.layers[0].blend = 'multiply'),
      (s) => (s.layers[0].visible = false),
      (s) => s.layers.push({ ...s.layers[0], id: 'extra' }),
      (s) => Object.assign(s.effects[0], { type: 'swirl' }),
      (s) => (s.blendSpace = 'srgb'),
      (s) => s.effects.push(makeEffect('halftone')),
      (s) => (s.effects[1].enabled = false),
    ]
    for (const change of variants) {
      const s = createDefaultSettings()
      change(s)
      expect(topologyKey(s)).not.toBe(base)
    }
  })

  it('treats a lens as a plain shader-graph member: sliders and the repeat switch are uniforms, position in the stack is not', () => {
    const a = withStack('lens', 'glow')
    const b = withStack('lens', 'glow')
    Object.assign(b.effects[0], { amount: -0.8, zoom: 2, cx: 0.1, cy: 0.9, repeat: false })
    expect(topologyKey(b)).toBe(topologyKey(a))
    expect(topologyKey(withStack('glow', 'lens'))).not.toBe(topologyKey(a))
    expect(topologyKey(withStack('glow'))).not.toBe(topologyKey(a))
  })

  it('has no effect passes while the stack is hidden, whatever it contains, and is back when shown', () => {
    const none = topologyKey({ ...withStack(), effects: [] })
    const hidden = { ...withStack('glow', 'fluted', 'lens'), effectsHidden: true }
    expect(topologyKey(hidden)).toBe(none)
    expect(topologyKey({ ...hidden, effectsHidden: false })).toBe(topologyKey(withStack('glow', 'fluted', 'lens')))
    expect(topologyKey({ ...hidden, effectsHidden: false })).not.toBe(none)
  })

  it('treats everything about a text but its blend mode as a uniform or a bitmap, never a rebuild', () => {
    const a = withStack('text', 'glow')
    const b = withStack('text', 'glow')
    Object.assign(b.effects[0], { text: 'Something else\nentirely', font: 'Boska', hex: '#00ff00', align: 'right', size: 500, letterSpacing: 0.4, lineHeight: 2, x: 0.1, y: 0.9, opacity: 0.2 })
    expect(topologyKey(b)).toBe(topologyKey(a))
    Object.assign(b.effects[0], { blend: 'multiply' })
    expect(topologyKey(b)).not.toBe(topologyKey(a))
  })

  it('depends on the order of effects', () => {
    expect(topologyKey(withStack('fluted', 'warp2d'))).not.toBe(topologyKey(withStack('warp2d', 'fluted')))
  })

  it('counts repeated effects', () => {
    expect(topologyKey(withStack('glow', 'glow'))).not.toBe(topologyKey(withStack('glow')))
  })

  it('does not change when two effects of the same kind swap places', () => {
    const s = withStack('glow', 'fluted', 'glow')
    const swapped: Settings = { ...s, effects: [s.effects[2], s.effects[1], s.effects[0]] }
    expect(topologyKey(swapped)).toBe(topologyKey(s))
  })

  it('ignores disabled effects', () => {
    const s = withStack('glow', 'fluted')
    s.effects[1].enabled = false
    expect(topologyKey(s)).toBe(topologyKey(withStack('glow')))
  })
})

describe('animation', () => {
  const numericFields = (item: object) => Object.entries(item).filter(([, v]) => typeof v === 'number').map(([k]) => k)

  const animatedKeys = (s: Settings, owner: 'layer' | 'effect', id: string, field: string) => {
    const track: Track = {
      id: 'tr',
      target: { owner, id, field },
      keys: [
        { t: 0, value: -1e6, ease: 'linear' },
        { t: 1, value: 1e6, ease: 'bounce' },
        { t: 2, value: 0, ease: 'elastic' },
      ],
    }
    const animated = { ...s, timeline: createTimeline({ tracks: [track] }) }
    return [0, 0.25, 0.5, 1, 1.5, 2, 3].map((t) => topologyKey(resolveSettings(animated, t)))
  }

  it('never rebuilds shaders, whatever value any animated effect parameter takes', () => {
    for (const kind of EFFECT_TYPES) {
      const effect = makeEffect(kind, {}, 'fx-test')
      const s: Settings = { ...createDefaultSettings(), effects: [effect] }
      for (const field of numericFields(effect)) {
        for (const key of animatedKeys(s, 'effect', 'fx-test', field)) expect(key, `${kind}.${field}`).toBe(topologyKey(s))
      }
    }
  })

  it('never rebuilds shaders, whatever value any animated colour layer parameter takes', () => {
    for (const shape of ['radial', 'linear', 'conic', 'reflected', 'diamond'] as const) {
      const layer = makeLayer({ id: 'layer-test', shape })
      const s: Settings = { ...createDefaultSettings(), layers: [layer] }
      for (const field of numericFields(layer)) {
        for (const key of animatedKeys(s, 'layer', 'layer-test', field)) expect(key, `${shape}.${field}`).toBe(topologyKey(s))
      }
    }
  })

  it('needs the frost floor: frost at 0 really is a different shader', () => {
    const frosted: Settings = { ...createDefaultSettings(), effects: [makeEffect('fluted', { frost: 0.3 })] }
    const unfrosted: Settings = { ...createDefaultSettings(), effects: [makeEffect('fluted', { frost: 0 })] }
    expect(topologyKey(unfrosted)).not.toBe(topologyKey(frosted))
  })
})
