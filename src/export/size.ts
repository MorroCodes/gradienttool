import { MAX_PIXELS, MAX_SIZE, type Settings } from '@/state/types'

export interface ExportSize {
  width: number
  height: number
  /** True when the requested scale had to be reduced to fit GPU or memory limits. */
  limited: boolean
}

export function exportSize(settings: Settings, scale: number, maxTexture = MAX_SIZE): ExportSize {
  let w = settings.width * scale
  let h = settings.height * scale
  const maxSide = Math.min(MAX_SIZE, maxTexture)
  let k = 1
  if (Math.max(w, h) > maxSide) k = Math.min(k, maxSide / Math.max(w, h))
  if (w * h * k * k > MAX_PIXELS) k = Math.min(k, Math.sqrt(MAX_PIXELS / (w * h)))
  if (k < 1) {
    w = Math.max(1, Math.floor(w * k))
    h = Math.max(1, Math.floor(h * k))
  }
  return { width: Math.round(w), height: Math.round(h), limited: k < 1 }
}
