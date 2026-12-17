import { TypeIcon } from 'lucide-react'
import { useMemo } from 'react'
import { measureText, textParams } from '@/gl/textRaster'
import { useFonts } from '@/fonts/registry'
import { useLayoutMode } from '@/hooks/useLayoutMode'
import { cn } from '@/lib/utils'
import { enabledEffects } from '@/state/effects'
import { useStore } from '@/state/store'
import type { Effect } from '@/state/types'
import { useMobileNav } from './mobile/mobileNav'
import { useResolvedEffect } from './useAnimated'
import { useHandleDrag } from './useHandleDrag'

interface Props {
  /** On-screen size of the artboard in CSS pixels. */
  width: number
  height: number
}

/** Outline of the selected text, laid out at the on-screen size so it matches what the renderer draws. Positioned relative to the anchor. */
function Extent({ effect, width, height }: { effect: Effect<'text'>; width: number; height: number }) {
  const fontVersion = useFonts((s) => s.version)
  const { text, font, align, size, letterSpacing, lineHeight, x, y } = effect
  const box = useMemo(
    () => (text.trim() ? measureText(textParams({ text, font, align, size, letterSpacing, lineHeight, x, y }, width, height)).block.box : null),
    // The measure depends on whether the face has loaded yet.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [text, font, align, size, letterSpacing, lineHeight, x, y, width, height, fontVersion],
  )
  if (!box) return null
  return (
    <div
      className="pointer-events-none absolute border border-dashed border-white/70 mix-blend-difference"
      style={{ left: box.left - x * width, top: box.top - y * height, width: box.right - box.left, height: box.bottom - box.top }}
    />
  )
}

function Handle({ effect: stored, width, height }: { effect: Effect<'text'>; width: number; height: number }) {
  // The handle sits where the animation has the text right now.
  const effect = useResolvedEffect(stored)
  const selected = useStore((s) => !!s.expandedEffects[effect.id])
  const expand = useStore((s) => s.expandEffect)
  const patchEffect = useStore((s) => s.patchEffect)
  const desktop = useLayoutMode() === 'desktop'

  const handlers = useHandleDrag({
    width,
    height,
    // Opening a phone's sheet would resize the canvas under the finger, so there it waits for the release.
    onStart: () => desktop && expand(effect.id),
    onDrag: (x, y) => patchEffect(effect.id, { x, y }),
    onNudge: (dx, dy) => patchEffect(effect.id, { ...(dx ? { x: effect.x + dx } : {}), ...(dy ? { y: effect.y + dy } : {}) }),
    onTap: () => {
      if (desktop) return
      const nav = useMobileNav.getState()
      if (nav.tab !== 'effects') nav.dispatch({ type: 'openTab', tab: 'effects' })
      useMobileNav.getState().dispatch({ type: 'push', route: { type: 'effect', id: effect.id } })
    },
  })

  return (
    <div className="absolute" style={{ left: `${effect.x * 100}%`, top: `${effect.y * 100}%` }}>
      {selected && <Extent effect={effect} width={width} height={height} />}
      <button
        type="button"
        data-testid="text-handle"
        aria-label={`Move text ${effect.text.split('\n')[0].slice(0, 24)}`}
        className={cn(
          'pointer-events-auto absolute grid size-6 pointer-coarse:before:absolute pointer-coarse:before:-inset-3 pointer-coarse:before:content-[""] -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none place-items-center rounded-md border-2 bg-black/55 text-white shadow-[0_0_0_1px_rgba(0,0,0,0.5),0_2px_6px_rgba(0,0,0,0.5)] outline-none active:cursor-grabbing',
          selected ? 'z-10 scale-110 border-white' : 'border-white/70 hover:scale-110',
        )}
        {...handlers}
      >
        <TypeIcon className="size-3.5" />
      </button>
    </div>
  )
}

export function TextHandles({ width, height }: Props) {
  const effects = useStore((s) => s.settings.effects)
  const hidden = useStore((s) => s.settings.effectsHidden)
  const texts = useMemo(() => enabledEffects({ effects, effectsHidden: hidden }).filter((e): e is Effect<'text'> => e.kind === 'text'), [effects, hidden])
  if (texts.length === 0) return null
  return (
    <div className="pointer-events-none absolute inset-0" data-testid="text-handles">
      {texts.map((e) => (
        <Handle key={e.id} effect={e} width={width} height={height} />
      ))}
    </div>
  )
}
