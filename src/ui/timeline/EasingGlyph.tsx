import { useMemo } from 'react'
import { cn } from '@/lib/utils'
import { ease } from '@/state/easing'
import type { Easing } from '@/state/types'

const W = 28
const H = 18
const SAMPLES = 32

/** The path of an easing curve in a 28 x 18 box, leaving room above and below for the overshoot of bounce and elastic. */
function curvePath(name: Easing): string {
  const ys = Array.from({ length: SAMPLES + 1 }, (_, i) => ease(name, i / SAMPLES))
  const lo = Math.min(0, ...ys)
  const hi = Math.max(1, ...ys)
  return ys
    .map((y, i) => {
      const px = 2 + (i / SAMPLES) * (W - 4)
      const py = H - 3 - ((y - lo) / (hi - lo)) * (H - 6)
      return `${i === 0 ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)}`
    })
    .join(' ')
}

/** A tiny picture of what an easing does, so the choice can be made by eye. */
export function EasingGlyph({ name, className }: { name: Easing; className?: string }) {
  const d = useMemo(() => curvePath(name), [name])
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={cn('h-[18px] w-7 shrink-0', className)} aria-hidden>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
