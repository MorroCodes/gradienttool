import { effectNames } from '@/state/effects'
import type { Settings, Track } from '@/state/types'
import { SHAPE_OPTIONS } from '../options'

export type Row =
  | { type: 'group'; key: string; label: string; swatch?: string; /** When any of the group's keyframes are, merged, for the grey summary beside the title. */ times: number[] }
  | { type: 'track'; key: string; track: Track; label: string }

const CAMEL = /([a-z])([A-Z])/g

/** The times of all keyframes in `tracks`, each once, in order. */
export const keyTimes = (tracks: readonly Track[]): number[] => [...new Set(tracks.flatMap((t) => t.keys.map((k) => k.t)))].sort((a, b) => a - b)

/** The rows to show: the rows of a collapsed group are left out, its heading stays. */
export function visibleRows(rows: readonly Row[], collapsed: Readonly<Record<string, boolean>>): Row[] {
  let hidden = false
  return rows.filter((row) => {
    if (row.type === 'group') {
      hidden = !!collapsed[row.key]
      return true
    }
    return !hidden
  })
}

/** A readable name for a track whose label was lost (hand-edited documents): `lightAngle` becomes "Light angle". */
export const fallbackLabel = (field: string): string => {
  const spaced = field.replace(CAMEL, '$1 $2').toLowerCase()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/**
 * The timeline's rows: a heading per animated colour or effect (colours first, top layer first, like
 * the colour list; then effects in stack order), each followed by its animated properties.
 */
export function buildRows(s: Pick<Settings, 'layers' | 'effects' | 'timeline'>): Row[] {
  const { tracks } = s.timeline
  if (tracks.length === 0) return []
  const rows: Row[] = []
  const owned = (owner: 'layer' | 'effect', id: string) => tracks.filter((t) => t.target.owner === owner && t.target.id === id)
  const push = (group: Row, own: Track[]) => {
    if (own.length === 0) return
    rows.push(group, ...own.map((track): Row => ({ type: 'track', key: track.id, track, label: track.label ?? fallbackLabel(track.target.field) })))
  }

  for (const layer of [...s.layers].reverse()) {
    const shape = SHAPE_OPTIONS.find((o) => o.value === layer.shape)?.label ?? layer.shape
    const own = owned('layer', layer.id)
    push({ type: 'group', key: `layer:${layer.id}`, label: `${layer.hex.toUpperCase()} · ${shape}`, swatch: layer.hex, times: keyTimes(own) }, own)
  }
  const names = effectNames(s.effects)
  s.effects.forEach((effect, i) => {
    const own = owned('effect', effect.id)
    push({ type: 'group', key: `effect:${effect.id}`, label: names[i], times: keyTimes(own) }, own)
  })
  return rows
}
