import type { PreviewQuality } from '@/state/types'

interface Tier {
  /** Render scale relative to on-screen CSS pixels, before the device pixel ratio is considered. */
  scale: (dpr: number) => number
  /** Maximum number of rendered pixels. */
  budget: number
  /** Median GPU frame time (ms) the benchmark requires to pick this tier. */
  frameBudgetMs: number
}

export const TIERS: Record<PreviewQuality, Tier> = {
  low: { scale: () => 0.5, budget: 0.8e6, frameBudgetMs: 24 },
  medium: { scale: () => 1, budget: 2.2e6, frameBudgetMs: 16 },
  high: { scale: (dpr) => Math.min(Math.max(dpr, 1), 2), budget: 5e6, frameBudgetMs: 16 },
  extreme: { scale: (dpr) => Math.max(dpr, 2), budget: 12e6, frameBudgetMs: 8 },
}

/** Pixel ratio to hand to the canvas for a given tier and on-screen artboard size. */
export function previewPixelRatio(tier: PreviewQuality, cssWidth: number, cssHeight: number, dpr: number, interactionScale = 1): number {
  const t = TIERS[tier]
  const area = Math.max(1, cssWidth * cssHeight)
  const byBudget = Math.sqrt(t.budget / area)
  return Math.max(0.1, Math.min(t.scale(dpr) * interactionScale, byBudget))
}
