import { getMaxTextureSize, whenRenderer } from '@/gl/renderer'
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

export interface ExportOutcome {
  filename: string
  width: number
  height: number
  bytes: number
  /** Effects an approximate SVG could not represent. */
  dropped: string[]
  limited: boolean
}

export async function runExport(): Promise<ExportOutcome> {
  const { settings, prefs } = useStore.getState()
  const { format, quality, scale, svgMode } = prefs.exportPrefs

  if (format === 'svg' && svgMode === 'native') {
    const { svg, dropped } = buildSvg(settings, settings.width, settings.height)
    const blob = new Blob([svg], { type: 'image/svg+xml' })
    const filename = `gradient-${settings.width}x${settings.height}.svg`
    downloadBlob(blob, filename)
    return { filename, width: settings.width, height: settings.height, bytes: blob.size, dropped, limited: false }
  }

  const renderer = await whenRenderer()
  const size = exportSize(settings, scale, getMaxTextureSize(renderer))
  const stamp = `${size.width}x${size.height}`
  // Loaded on demand: pulls in three.js, which the rest of the UI doesn't need.
  const { renderPixels } = await import('./raster')
  const image = await renderPixels(renderer, settings, size.width, size.height, 0)

  if (format === 'svg') {
    const png = await encodeImage(image, 'png', 1, settings.background.hex)
    const svg = embedRasterSvg(await blobToDataUrl(png), size.width, size.height)
    const blob = new Blob([svg], { type: 'image/svg+xml' })
    const filename = `gradient-${stamp}.svg`
    downloadBlob(blob, filename)
    return { filename, width: size.width, height: size.height, bytes: blob.size, dropped: [], limited: size.limited }
  }

  const blob = await encodeImage(image, format, quality, settings.background.hex)
  const filename = `gradient-${stamp}.${extensionFor(format)}`
  downloadBlob(blob, filename)
  return { filename, width: size.width, height: size.height, bytes: blob.size, dropped: [], limited: size.limited }
}
