import { describe, expect, it } from 'vitest'
import { createDefaultSettings } from '@/state/defaults'
import { topologyKey } from './engine'

describe('topologyKey', () => {
  it('ignores slider-style values so dragging never recompiles shaders', () => {
    const a = createDefaultSettings()
    const b = createDefaultSettings()
    b.glow.intensity = 2
    b.warp2d.amount = 0.4
    b.layers[0].x = 0.9
    b.layers[0].hex = '#00ff00'
    b.layers[0].feather = 0.1
    b.seed = 99
    b.width = 800
    expect(topologyKey(b)).toBe(topologyKey(a))
  })

  it('changes when the shader graph has to change', () => {
    const base = topologyKey(createDefaultSettings())
    const variants: ((s: ReturnType<typeof createDefaultSettings>) => void)[] = [
      (s) => (s.fluted.enabled = true),
      (s) => (s.layers[0].shape = 'conic'),
      (s) => (s.layers[0].blend = 'multiply'),
      (s) => (s.layers[0].visible = false),
      (s) => s.layers.push({ ...s.layers[0], id: 'extra' }),
      (s) => (s.warp2d.type = 'swirl'),
      (s) => (s.blendSpace = 'srgb'),
      (s) => (s.halftone.enabled = true),
      (s) => (s.glow.enabled = false),
    ]
    for (const change of variants) {
      const s = createDefaultSettings()
      change(s)
      expect(topologyKey(s)).not.toBe(base)
    }
  })
})
