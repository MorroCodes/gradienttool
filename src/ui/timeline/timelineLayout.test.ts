import { describe, expect, it } from 'vitest'
import { createDefaultSettings, createTimeline } from '@/state/defaults'
import type { Settings, Track } from '@/state/types'
import { buildRows, fallbackLabel, keyTimes, visibleRows } from './rows'
import { clampPanelHeight, DEFAULT_PANEL_HEIGHT, EMPTY_HEIGHT, formatTime, LANE_PAD, laneWidthFor, maxPanelHeight, panelHeight, pixelsPerSecond, rulerTicks, timelineSpan, timeToX, TRANSPORT_HEIGHT, xToTime } from './timelineLayout'

describe('formatTime', () => {
  it('shows minutes, seconds and centiseconds', () => {
    expect(formatTime(0)).toBe('0:00.00')
    expect(formatTime(3.2)).toBe('0:03.20')
    expect(formatTime(10)).toBe('0:10.00')
    expect(formatTime(75.456)).toBe('1:15.46')
    expect(formatTime(119.999)).toBe('2:00.00')
  })

  it('copes with nonsense', () => {
    expect(formatTime(-4)).toBe('0:00.00')
    expect(formatTime(Number.NaN)).toBe('0:00.00')
  })
})

describe('time and position', () => {
  it('converts both ways', () => {
    const pps = pixelsPerSecond(820, 10, 1)
    expect(pps).toBe(80)
    expect(timeToX(2.5, pps)).toBe(LANE_PAD + 200)
    expect(xToTime(timeToX(2.5, pps), pps)).toBe(2.5)
    expect(pixelsPerSecond(820, 10, 4)).toBe(320)
  })

  it('keeps zoom in range and survives an empty lane', () => {
    expect(pixelsPerSecond(800, 10, 1000)).toBe(pixelsPerSecond(800, 10, 16))
    expect(pixelsPerSecond(800, 10, 0)).toBe(pixelsPerSecond(800, 10, 1))
    expect(pixelsPerSecond(0, 10, 1)).toBeGreaterThan(0)
    expect(pixelsPerSecond(5, 10, 1)).toBeGreaterThan(0)
    expect(xToTime(10, 0)).toBe(0)
  })

  it('leaves room around the ends of a lane, and a lane that fits is exactly as wide as asked', () => {
    const pps = pixelsPerSecond(820, 10, 1)
    expect(timeToX(0, pps)).toBe(LANE_PAD)
    expect(laneWidthFor(10, pps)).toBe(820)
    expect(timeToX(10, pps) + LANE_PAD).toBe(820)
  })

  it('reaches as far as the last key when keys were left past a shortened end', () => {
    const tl = createTimeline({ duration: 5, tracks: [{ id: 't', target: { owner: 'layer', id: 'a', field: 'x' }, keys: [{ t: 2, value: 0, ease: 'linear' }, { t: 8, value: 1, ease: 'linear' }] }] })
    expect(timelineSpan(tl)).toBe(8)
    expect(timelineSpan({ duration: 10, tracks: [] })).toBe(10)
  })
})

describe('rulerTicks', () => {
  it('labels at a readable distance and always starts at 0', () => {
    for (const pps of [4, 20, 80, 300, 1500]) {
      const labelled = rulerTicks(10, pps).filter((t) => t.label)
      expect(labelled[0].t).toBe(0)
      for (let i = 1; i < labelled.length; i++) expect((labelled[i].t - labelled[i - 1].t) * pps).toBeGreaterThanOrEqual(63)
    }
  })

  it('has minor ticks between the labels and covers the whole span', () => {
    const ticks = rulerTicks(10, 80)
    expect(ticks.filter((t) => t.major).map((t) => t.label)).toEqual(Array.from({ length: 11 }, (_, i) => `${i}s`))
    expect(ticks.filter((t) => !t.major).length).toBe(40)
    expect(ticks[ticks.length - 1].t).toBe(10)
  })

  it('uses fractions of a second when zoomed in, and stays small when zoomed out', () => {
    expect(rulerTicks(2, 800).find((t) => t.t === 0.1)?.label).toBe('0.1s')
    expect(rulerTicks(120, 6).length).toBeLessThan(200)
  })
})

describe('panel height', () => {
  const full = { collapsed: false, hasTracks: true, preferred: DEFAULT_PANEL_HEIGHT }

  it('keeps the canvas at 40% of the column or more, in every state and at every window height', () => {
    for (let available = 120; available <= 2000; available += 7) {
      for (const state of [full, { ...full, preferred: 5000 }, { ...full, collapsed: true }, { ...full, hasTracks: false }]) {
        const h = panelHeight(state, available)
        expect((available - h) / available).toBeGreaterThanOrEqual(0.4 - 1e-9)
      }
    }
  })

  it('is as small as it can be while collapsed or empty, and as asked otherwise', () => {
    expect(panelHeight({ ...full, collapsed: true }, 1000)).toBe(TRANSPORT_HEIGHT)
    expect(panelHeight({ ...full, hasTracks: false }, 1000)).toBe(EMPTY_HEIGHT)
    expect(panelHeight({ ...full, preferred: 300 }, 1000)).toBe(300)
    expect(panelHeight({ ...full, preferred: 20 }, 1000)).toBeGreaterThan(100)
  })

  it('clamps a dragged height', () => {
    expect(clampPanelHeight(10, 1000)).toBeGreaterThan(100)
    expect(clampPanelHeight(9999, 1000)).toBe(maxPanelHeight(1000))
    expect(maxPanelHeight(1000)).toBe(600)
    expect(maxPanelHeight(-5)).toBe(0)
  })
})

describe('buildRows', () => {
  const tr = (id: string, owner: 'layer' | 'effect', target: string, field: string, label?: string): Track => ({
    id,
    target: { owner, id: target, field },
    ...(label ? { label } : {}),
    keys: [{ t: 0, value: 0, ease: 'linear' }],
  })
  const doc = (tracks: Track[]): Settings => ({ ...createDefaultSettings(), timeline: createTimeline({ tracks }) })

  it('has no rows without tracks', () => {
    expect(buildRows(createDefaultSettings())).toEqual([])
  })

  it('groups tracks under their colour or effect: top colour first, then effects in stack order', () => {
    const rows = buildRows(doc([tr('1', 'effect', 'fx-glow', 'intensity', 'Intensity'), tr('2', 'layer', 'blue', 'x', 'Position X'), tr('3', 'layer', 'yellow', 'size'), tr('4', 'layer', 'blue', 'y', 'Position Y'), tr('5', 'effect', 'fx-warp', 'phase', 'Flow')]))
    expect(rows.map((r) => (r.type === 'group' ? `# ${r.label}` : r.label))).toEqual(['# #FFD23F · Radial', 'Size', '# #2F52FF · Radial', 'Position X', 'Position Y', '# Warp 2D', 'Flow', '# Glow', 'Intensity'])
  })

  it('skips groups with nothing in them, and names unlabelled tracks from the field', () => {
    const rows = buildRows(doc([tr('1', 'effect', 'fx-warp', 'rotateX')]))
    expect(rows).toHaveLength(2)
    expect(rows[1]).toMatchObject({ type: 'track', label: 'Rotate x' })
    expect(fallbackLabel('lightAngle')).toBe('Light angle')
    expect(fallbackLabel('x')).toBe('X')
  })
})

describe('group rows', () => {
  const key = (t: number) => ({ t, value: 0, ease: 'linear' as const })
  const tr = (id: string, owner: 'layer' | 'effect', target: string, field: string, ...times: number[]): Track => ({ id, target: { owner, id: target, field }, keys: times.map(key) })
  const doc = (tracks: Track[]): Settings => ({ ...createDefaultSettings(), timeline: createTimeline({ tracks }) })

  it('lists every keyframe time of a group once, in order, whichever property it belongs to', () => {
    expect(keyTimes([tr('a', 'layer', 'blue', 'x', 4, 0), tr('b', 'layer', 'blue', 'y', 4, 2)])).toEqual([0, 2, 4])
    expect(keyTimes([])).toEqual([])
    const rows = buildRows(doc([tr('a', 'layer', 'blue', 'x', 0, 5), tr('b', 'layer', 'blue', 'y', 5, 7), tr('c', 'effect', 'fx-glow', 'intensity', 3)]))
    const groups = rows.filter((r) => r.type === 'group')
    expect(groups.map((g) => g.type === 'group' && g.times)).toEqual([[0, 5, 7], [3]])
  })

  it('leaves out the rows of a collapsed group but keeps its heading, and nothing else', () => {
    const rows = buildRows(doc([tr('a', 'layer', 'blue', 'x', 0), tr('b', 'layer', 'blue', 'y', 0), tr('c', 'effect', 'fx-glow', 'intensity', 0)]))
    expect(visibleRows(rows, {})).toEqual(rows)
    const folded = visibleRows(rows, { 'layer:blue': true })
    expect(folded.map((r) => (r.type === 'group' ? `# ${r.key}` : r.track.id))).toEqual(['# layer:blue', '# effect:fx-glow', 'c'])
    const allFolded = visibleRows(rows, { 'layer:blue': true, 'effect:fx-glow': true })
    expect(allFolded.every((r) => r.type === 'group')).toBe(true)
    expect(visibleRows(rows, { 'layer:ghost': true })).toEqual(rows)
  })
})
