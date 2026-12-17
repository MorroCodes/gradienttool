import { useRef } from 'react'
import { cn } from '@/lib/utils'
import { useStore } from '@/state/store'
import type { ColorLayer } from '@/state/types'
import { useResolvedLayer } from './useAnimated'

interface Props {
  /** On-screen size of the artboard in CSS pixels. */
  width: number
  height: number
}

/** Outline of the selected layer's extent, so its size and direction can be judged against the canvas. */
function Extent({ layer, height }: { layer: ColorLayer; height: number }) {
  const px = layer.size * height
  const stretch = Math.sqrt(Math.max(layer.aspect, 0.05))
  const common = 'pointer-events-none absolute border border-dashed border-white/70 mix-blend-difference'
  if (layer.shape === 'radial') {
    return <div className={cn(common, 'rounded-full')} style={{ width: px * 2 * stretch, height: (px * 2) / stretch, transform: `translate(-50%, -50%) rotate(${-layer.angle}deg)` }} />
  }
  if (layer.shape === 'diamond') {
    const w = px * 2 * stretch
    const h = (px * 2) / stretch
    return (
      <svg
        className="pointer-events-none absolute mix-blend-difference"
        width={w}
        height={h}
        style={{ transform: `translate(-50%, -50%) rotate(${-layer.angle}deg)` }}
      >
        <polygon points={`${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`} fill="none" stroke="rgba(255,255,255,0.7)" strokeDasharray="4 3" />
      </svg>
    )
  }
  if (layer.shape === 'conic') {
    return <div className={cn(common, 'h-0 origin-left border-0 border-t')} style={{ width: height * 0.5, transform: `rotate(${-layer.angle}deg)` }} />
  }
  const len = layer.shape === 'reflected' ? px * 2 : px
  return (
    <div
      className={cn(common, 'h-0 border-0 border-t')}
      style={{ width: len, transformOrigin: layer.shape === 'reflected' ? 'center' : 'left center', transform: `translate(${layer.shape === 'reflected' ? '-50%' : '0'}, 0) rotate(${-layer.angle}deg)` }}
    />
  )
}

function Handle({ layer: stored, width, height }: { layer: ColorLayer; width: number; height: number }) {
  // Handles sit where the animation has the colour right now.
  const layer = useResolvedLayer(stored)
  const selected = useStore((s) => s.selectedLayerId === layer.id)
  const select = useStore((s) => s.selectLayer)
  const patchLayer = useStore((s) => s.patchLayer)
  const setInteracting = useStore((s) => s.setInteracting)
  const drag = useRef<{ dx: number; dy: number } | null>(null)

  return (
    <div className="absolute" style={{ left: `${layer.x * 100}%`, top: `${layer.y * 100}%` }}>
      {selected && <Extent layer={layer} height={height} />}
      <button
        type="button"
        data-testid="color-handle"
        aria-label={`Move colour ${layer.hex}`}
        className={cn(
          'pointer-events-auto absolute size-5 pointer-coarse:before:absolute pointer-coarse:before:-inset-3 pointer-coarse:before:content-[""] -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-full border-2 shadow-[0_0_0_1px_rgba(0,0,0,0.5),0_2px_6px_rgba(0,0,0,0.5)] outline-none active:cursor-grabbing',
          selected ? 'z-10 scale-125 border-white' : 'border-white/70 hover:scale-110',
        )}
        style={{ backgroundColor: layer.hex }}
        onPointerDown={(e) => {
          e.stopPropagation()
          e.currentTarget.setPointerCapture(e.pointerId)
          select(layer.id)
          setInteracting(true)
          const rect = e.currentTarget.parentElement!.getBoundingClientRect()
          drag.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top }
        }}
        onPointerMove={(e) => {
          if (!drag.current) return
          const area = e.currentTarget.parentElement!.parentElement!.getBoundingClientRect()
          const x = (e.clientX - drag.current.dx - area.left) / width
          const y = (e.clientY - drag.current.dy - area.top) / height
          patchLayer(layer.id, { x: Math.min(1.25, Math.max(-0.25, x)), y: Math.min(1.25, Math.max(-0.25, y)) })
        }}
        onPointerUp={() => {
          drag.current = null
          setInteracting(false)
        }}
        onPointerCancel={() => {
          drag.current = null
          setInteracting(false)
        }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.05 : 0.01
          const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
          const m = moves[e.key]
          if (!m) return
          e.preventDefault()
          // Only the axis that moves: patching the other one would key it too when it is animated.
          patchLayer(layer.id, { ...(m[0] ? { x: layer.x + m[0] } : {}), ...(m[1] ? { y: layer.y + m[1] } : {}) })
        }}
      />
    </div>
  )
}

export function ColorHandles({ width, height }: Props) {
  const layers = useStore((s) => s.settings.layers)
  const visible = layers.filter((l) => l.visible)
  return (
    <div className="pointer-events-none absolute inset-0" data-testid="color-handles">
      {visible.map((l) => (
        <Handle key={l.id} layer={l} width={width} height={height} />
      ))}
    </div>
  )
}
