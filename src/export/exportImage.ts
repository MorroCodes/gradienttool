import { getMaxTextureSize, whenRenderer } from '@/gl/renderer'
import { resolveSettings } from '@/state/animation'
import { usePlayback } from '@/state/playback'
import { useStore } from '@/state/store'
import { downloadBlob, encodeImage, extensionFor } from './encode'
import { exportSize } from './size'
import { buildSvg, embedRasterSvg } from './svg'

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

export type ExportPhase = 'rendering' | 'encoding'

export interface ExportOutcome {
  filename: string
  width: number
  height: number
  bytes: number
  /** Effects an approximate SVG could not represent. */
  dropped: string[]
  limited: boolean
  /** Set for an animated export. */
  clip?: { frames: number; fps: number; seconds: number; codec: string }
}

interface ExportOptions {
  /** Called when the export moves on, so the UI can say what is taking the time. */
  onPhase?: (phase: ExportPhase) => void
}

/** Renders the current document at full size and returns straight RGBA pixels. */
async function renderCurrent(scale: number, onPhase?: (phase: ExportPhase) => void) {
  const { settings } = useStore.getState()
  const renderer = await whenRenderer()
  const size = exportSize(settings, scale, getMaxTextureSize(renderer))
  onPhase?.('rendering')
  // Loaded on demand: pulls in three.js, which the rest of the UI doesn't need.
  const { renderPixels } = await import('./raster')
  const image = await renderPixels(renderer, settings, size.width, size.height, usePlayback.getState().playhead)
  return { image, size, settings }
}

/** The main download: PNG, JPEG, WebP or AVIF. */
export async function exportImage({ onPhase }: ExportOptions = {}): Promise<ExportOutcome> {
  const { format, quality, scale } = useStore.getState().prefs.exportPrefs
  const { image, size, settings } = await renderCurrent(scale, onPhase)
  onPhase?.('encoding')
  const blob = await encodeImage(image, format, quality, settings.background.hex)
  const filename = `gradient-${size.width}x${size.height}.${extensionFor(format)}`
  downloadBlob(blob, filename)
  return { filename, width: size.width, height: size.height, bytes: blob.size, dropped: [], limited: size.limited }
}

/**
 * The SVG download. "native" is a vector approximation (fast, no GPU needed); "embedded" wraps a
 * full-resolution PNG at the chosen raster scale.
 */
export async function exportSvg({ onPhase }: ExportOptions = {}): Promise<ExportOutcome> {
  const { svgMode, scale } = useStore.getState().prefs.exportPrefs

  if (svgMode === 'native') {
    const { settings } = useStore.getState()
    const { svg, dropped } = buildSvg(resolveSettings(settings, usePlayback.getState().playhead), settings.width, settings.height)
    const blob = new Blob([svg], { type: 'image/svg+xml' })
    const filename = `gradient-${settings.width}x${settings.height}.svg`
    downloadBlob(blob, filename)
    return { filename, width: settings.width, height: settings.height, bytes: blob.size, dropped, limited: false }
  }

  const { image, size, settings } = await renderCurrent(scale, onPhase)
  onPhase?.('encoding')
  const png = await encodeImage(image, 'png', 1, settings.background.hex)
  const svg = embedRasterSvg(await blobToDataUrl(png), size.width, size.height)
  const blob = new Blob([svg], { type: 'image/svg+xml' })
  const filename = `gradient-${size.width}x${size.height}.svg`
  downloadBlob(blob, filename)
  return { filename, width: size.width, height: size.height, bytes: blob.size, dropped: [], limited: size.limited }
}
