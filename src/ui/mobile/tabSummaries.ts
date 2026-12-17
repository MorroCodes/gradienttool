import type { ExportPrefs, Settings } from '@/state/types'
import type { Tab } from './mobileNav'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The small mono line under each tab label. */
export function tabSummaries(settings: Pick<Settings, 'layers' | 'effects' | 'width' | 'height' | 'effectsHidden' | 'timeline'>, exportPrefs: Pick<ExportPrefs, 'format' | 'scale'>): Record<Tab, string> {
  const enabled = settings.effects.filter((e) => e.enabled).length
  const total = settings.effects.length
  const seconds = `${Number(settings.timeline.duration.toFixed(1))} s`
  return {
    colors: plural(settings.layers.length, 'colour', 'colours'),
    effects: total === 0 ? 'none' : settings.effectsHidden ? 'hidden' : enabled === total ? `${enabled} on` : `${enabled}/${total} on`,
    timeline: settings.timeline.tracks.length === 0 ? `${seconds}` : `${settings.timeline.tracks.length} · ${seconds}`,
    canvas: `${settings.width}×${settings.height}`,
    export: `${exportPrefs.format.toUpperCase()} ${exportPrefs.scale}×`,
  }
}
