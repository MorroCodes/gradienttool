import { toast } from 'sonner'
import type { ExportOutcome } from '@/export/exportImage'

export const formatBytes = (bytes: number) => (bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.round(bytes / 1e3)} KB`)

/** The toast after a successful download. */
export function reportSuccess(out: ExportOutcome) {
  toast.success(`Saved ${out.filename}`, {
    description: [
      `${out.width} × ${out.height}px · ${formatBytes(out.bytes)}`,
      out.clip ? `${out.clip.frames} frames · ${Number(out.clip.seconds.toFixed(1))} s · ${out.clip.codec}` : '',
      out.limited ? 'Reduced to fit limits.' : '',
      out.dropped.length ? `Not in the SVG: ${out.dropped.join(', ')}.` : '',
    ]
      .filter(Boolean)
      .join(' · '),
  })
}
