import { DownloadIcon, Loader2Icon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { FLATTENS_ALPHA } from '@/export/encode'
import { exportImage, exportSvg, type ExportOutcome, type ExportPhase } from '@/export/exportImage'
import { exportSize } from '@/export/size'
import { droppedByNativeSvg } from '@/export/svg'
import { getMaxTextureSize, getRenderer } from '@/gl/renderer'
import { useStore } from '@/state/store'
import { RASTER_FORMATS, type RasterFormat } from '@/state/types'
import { SelectField, SliderField } from './bound'

const FORMAT_LABELS: Record<RasterFormat, string> = { png: 'PNG', jpeg: 'JPEG', webp: 'WebP', avif: 'AVIF' }
const LOSSY: readonly RasterFormat[] = ['jpeg', 'webp', 'avif']
const SCALES = [1, 2, 3, 4]

function Segmented({ value, options, onChange, label }: { value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; label: string }) {
  return (
    <ToggleGroup aria-label={label} value={[value]} onValueChange={(v) => v[0] && onChange(v[0])} variant="outline" size="sm" spacing={0} className="w-full">
      {options.map((o) => (
        <ToggleGroupItem key={o.value} value={o.value} aria-label={`${label} ${o.label}`} className="flex-1 text-xs">
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

const megapixels = (w: number, h: number) => (w * h) / 1e6
const formatBytes = (bytes: number) => (bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.round(bytes / 1e3)} KB`)

function reportSuccess(out: ExportOutcome) {
  toast.success(`Saved ${out.filename}`, {
    description: [`${out.width} × ${out.height}px · ${formatBytes(out.bytes)}`, out.limited ? 'Reduced to fit GPU limits.' : '', out.dropped.length ? `Not in the SVG: ${out.dropped.join(', ')}.` : '']
      .filter(Boolean)
      .join(' '),
  })
}

type Job = 'image' | 'svg'

export function ExportPanel() {
  const settings = useStore((s) => s.settings)
  const prefs = useStore((s) => s.prefs.exportPrefs)
  const patchExport = useStore((s) => s.patchExport)
  const [job, setJob] = useState<Job | null>(null)
  const [phase, setPhase] = useState<ExportPhase>('rendering')

  const { format, quality, scale, svgMode } = prefs
  const renderer = getRenderer()
  const maxTexture = renderer ? getMaxTextureSize(renderer) : 4096
  const size = useMemo(() => exportSize(settings, scale, maxTexture), [settings, scale, maxTexture])
  const mp = megapixels(size.width, size.height)
  const dropped = useMemo(() => (svgMode === 'native' ? droppedByNativeSvg(settings) : []), [svgMode, settings])

  const run = async (kind: Job, action: (o: { onPhase: (p: ExportPhase) => void }) => Promise<ExportOutcome>) => {
    setPhase('rendering')
    setJob(kind)
    // Let the button repaint before the synchronous parts of the render start.
    await new Promise((r) => setTimeout(r, 30))
    try {
      reportSuccess(await action({ onPhase: setPhase }))
    } catch (err) {
      toast.error('Export failed', { description: err instanceof Error ? err.message : String(err) })
    } finally {
      setJob(null)
    }
  }

  const busyLabel = (name: string) => (phase === 'encoding' ? `Encoding ${name}…` : 'Rendering…')

  return (
    <div className="grid gap-5" data-testid="export-panel">
      <section className="grid gap-3" aria-label="Image export">
        <h3 className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Image</h3>
        <Segmented
          label="Format"
          value={format}
          options={RASTER_FORMATS.map((f) => ({ value: f, label: FORMAT_LABELS[f] }))}
          onChange={(v) => patchExport({ format: v as RasterFormat })}
        />
        {LOSSY.includes(format) && (
          <SliderField label="Quality" value={quality} min={0.1} max={1} step={0.01} displayScale={100} unit="%" onChange={(v) => patchExport({ quality: v })} />
        )}
        <Segmented label="Scale" value={String(scale)} options={SCALES.map((s) => ({ value: String(s), label: `${s}×` }))} onChange={(v) => patchExport({ scale: Number(v) })} />
        <p className="font-mono text-[11px] text-muted-foreground" data-testid="export-size">
          {size.width} × {size.height}px · {mp.toFixed(1)} MP{size.limited ? ' (reduced to fit GPU limits)' : ''}
        </p>
        {FLATTENS_ALPHA.includes(format) && settings.background.transparent && (
          <p className="text-[11px] text-amber-400">JPEG has no transparency: the background colour is used instead. Choose PNG, WebP or AVIF to keep it.</p>
        )}
        {format === 'avif' && (
          <p className="text-[11px] text-muted-foreground" data-testid="avif-note">
            AVIF files are small, but encoding takes longer than the other formats.
          </p>
        )}
        <Button onClick={() => run('image', exportImage)} disabled={job !== null} className="w-full" data-testid="download">
          {job === 'image' ? <Loader2Icon className="animate-spin" data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
          {job === 'image' ? busyLabel(FORMAT_LABELS[format]) : `Download ${FORMAT_LABELS[format]}`}
        </Button>
      </section>

      <Separator />

      <section className="grid gap-3" aria-label="SVG export" data-testid="svg-panel">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">SVG</h3>
          <span className="rounded-full border border-amber-500/40 px-2 py-0.5 font-mono text-[10px] tracking-wide text-amber-400 uppercase">Partial support</span>
        </div>
        <SelectField
          label="SVG type"
          value={svgMode}
          options={[
            { value: 'native', label: 'Vector approximation' },
            { value: 'embedded', label: 'Embedded image' },
          ]}
          onChange={(v) => patchExport({ svgMode: v })}
          triggerClassName="w-48"
        />
        {svgMode === 'native' ? (
          <p className="text-[11px] text-muted-foreground" data-testid="svg-note">
            Colours, feather, blend modes, 2D warp, glow, vignette and grain are approximated with native SVG, so it looks similar but not identical.
            {dropped.length > 0 && <span className="text-amber-400"> Not included: {dropped.join(', ')}.</span>}
          </p>
        ) : (
          <p className="text-[11px] text-muted-foreground" data-testid="svg-note">
            A pixel-perfect image wrapped in an SVG. Not scalable: it renders at the scale chosen above ({size.width} × {size.height}px).
          </p>
        )}
        <Button variant="outline" onClick={() => run('svg', exportSvg)} disabled={job !== null} className="w-full" data-testid="download-svg">
          {job === 'svg' ? <Loader2Icon className="animate-spin" data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
          {job === 'svg' ? busyLabel('SVG') : 'Download SVG'}
        </Button>
      </section>
    </div>
  )
}
