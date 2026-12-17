import { useMemo } from 'react'
import { evaluateTrack, findTrack, resolveItem, roundToStep } from '@/state/animation'
import { usePlayback } from '@/state/playback'
import { useStore } from '@/state/store'
import type { ColorLayer, Effect, TrackTarget } from '@/state/types'

/**
 * What a control should show: the animated value at the playhead when its property has a clock,
 * otherwise `base`. Numbers are rounded to the slider step, so a control re-renders only when
 * what it shows would change.
 */
export function useAnimatedValue<T extends number | string>(target: TrackTarget | undefined, base: T): T {
  const track = useStore((s) => (target ? findTrack(s.settings.timeline, target) : undefined))
  return usePlayback((s) => {
    if (!track) return base
    const v = evaluateTrack(track, s.playhead)
    if (v === undefined || typeof v !== typeof base) return base
    return (typeof v === 'number' ? roundToStep(v, track.range) : v) as T
  })
}

/** A colour layer with its animated fields at the playhead, for the handles and swatches drawn over the canvas. */
export function useResolvedLayer(layer: ColorLayer): ColorLayer {
  const tracks = useStore((s) => s.settings.timeline.tracks)
  const own = useMemo(() => tracks.filter((t) => t.target.owner === 'layer' && t.target.id === layer.id), [tracks, layer.id])
  const t = usePlayback((s) => (own.length ? s.playhead : 0))
  return useMemo(() => (own.length ? resolveItem(layer, 'layer', own, t) : layer), [layer, own, t])
}

/** An effect with its animated fields at the playhead, for what is drawn over the canvas. */
export function useResolvedEffect<T extends Effect>(effect: T): T {
  const tracks = useStore((s) => s.settings.timeline.tracks)
  const own = useMemo(() => tracks.filter((t) => t.target.owner === 'effect' && t.target.id === effect.id), [tracks, effect.id])
  const t = usePlayback((s) => (own.length ? s.playhead : 0))
  return useMemo(() => (own.length ? resolveItem(effect, 'effect', own, t) : effect), [effect, own, t])
}
