import { roundTime } from '@/state/animation'
import type { Timeline } from '@/state/types'

export const LABEL_WIDTH = 196
export const RULER_HEIGHT = 26
export const ROW_HEIGHT = 30
export const TRANSPORT_HEIGHT = 44
export const INSPECTOR_HEIGHT = 40
/** Transport bar, ruler and one line of hint text. */
export const EMPTY_HEIGHT = TRANSPORT_HEIGHT + RULER_HEIGHT + 44
export const DEFAULT_PANEL_HEIGHT = 250
/** Room before 0 s and after the end of a lane, so keyframes at the ends aren't cut off. */
export const LANE_PAD = 10
export const MIN_ZOOM = 1
export const MAX_ZOOM = 16
/** The canvas always keeps at least this share of the column it shares with the timeline. */
export const MIN_CANVAS_SHARE = 0.4
const MIN_PANEL_HEIGHT = TRANSPORT_HEIGHT + INSPECTOR_HEIGHT + RULER_HEIGHT + ROW_HEIGHT * 2

/** The tallest the panel may be, so the canvas keeps its share of the column. */
export const maxPanelHeight = (available: number): number => Math.max(0, Math.floor(Math.max(0, available) * (1 - MIN_CANVAS_SHARE)))

export interface PanelState {
  collapsed: boolean
  hasTracks: boolean
  /** Height the user dragged the panel to. */
  preferred: number
}

/** Height of the panel. Never more than the canvas can spare, whatever else is asked for. */
export function panelHeight({ collapsed, hasTracks, preferred }: PanelState, available: number): number {
  const wanted = collapsed ? TRANSPORT_HEIGHT : hasTracks ? Math.max(MIN_PANEL_HEIGHT, preferred) : EMPTY_HEIGHT
  return Math.min(wanted, maxPanelHeight(available))
}

/** Keeps a dragged height between a usable minimum and the cap. */
export const clampPanelHeight = (height: number, available: number): number => Math.min(maxPanelHeight(available), Math.max(MIN_PANEL_HEIGHT, Math.round(height)))

/** The span the ruler shows: the duration, or further when keys were left past a shortened end. */
export function timelineSpan(timeline: Pick<Timeline, 'duration' | 'tracks'>): number {
  let span = timeline.duration
  for (const track of timeline.tracks) for (const key of track.keys) if (key.t > span) span = key.t
  return span
}

export const clampZoom = (zoom: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))

/** Pixels per second when `span` seconds are to fit a lane that is `fitWidth` px wide at zoom 1. */
export const pixelsPerSecond = (fitWidth: number, span: number, zoom: number): number => (span > 0 ? (Math.max(1, fitWidth - 2 * LANE_PAD) * clampZoom(zoom)) / span : 1)

/** Width of a lane showing `span` seconds. */
export const laneWidthFor = (span: number, pps: number): number => Math.round(span * pps + 2 * LANE_PAD)

/** Position inside a lane, from its left edge. */
export const timeToX = (t: number, pps: number): number => LANE_PAD + t * pps
export const xToTime = (x: number, pps: number): number => (pps > 0 ? (x - LANE_PAD) / pps : 0)

/** m:ss.cc, to the centisecond; rounds so 2.999 s reads 0:03.00. */
export function formatTime(t: number): string {
  const cs = Math.max(0, Math.round((Number.isFinite(t) ? t : 0) * 100))
  const m = Math.floor(cs / 6000)
  const s = Math.floor((cs % 6000) / 100)
  return `${m}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}

export interface Tick {
  t: number
  major: boolean
  label?: string
}

/** [seconds between labelled ticks, subdivisions between them]. */
const TICK_STEPS: readonly (readonly [number, number])[] = [
  [0.05, 5],
  [0.1, 5],
  [0.2, 4],
  [0.5, 5],
  [1, 5],
  [2, 4],
  [5, 5],
  [10, 5],
  [15, 3],
  [30, 6],
  [60, 6],
]
const MIN_LABEL_SPACING = 64

const tickLabel = (t: number, step: number): string => (step >= 1 ? `${t}s` : `${Number(t.toFixed(2))}s`)

/** Ruler ticks for a lane: labels no closer than 64px, with minor ticks between. */
export function rulerTicks(span: number, pps: number): Tick[] {
  const [step, divisions] = TICK_STEPS.find(([s]) => s * pps >= MIN_LABEL_SPACING) ?? TICK_STEPS[TICK_STEPS.length - 1]
  const minor = step / divisions
  const count = Math.floor(span / minor + 1e-9)
  const ticks: Tick[] = []
  for (let i = 0; i <= count; i++) {
    const t = roundTime(i * minor)
    const major = i % divisions === 0
    ticks.push(major ? { t, major, label: tickLabel(t, step) } : { t, major })
  }
  return ticks
}
