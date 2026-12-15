import { DownloadIcon, Loader2Icon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { runExport } from '@/export/exportImage'
import { exportSize } from '@/export/size'
import { buildSvg } from '@/export/svg'
import { getRenderer, getMaxTextureSize } from '@/gl/renderer'
import { useStore } from '@/state/store'
import { EXPORT_FORMATS, type ExportFormat } from '@/state/types'
import { SelectField, SliderField } from './bound'

const FORMAT_LABELS: Record<ExportFormat, string> = { png: 'PNG', jpeg: 'JPEG', webp: 'WebP', svg: 'SVG' }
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

const megapixels = (w: number, h: number) => ((w * h) / 1e6).toFixed(1)

export function ExportPanel() {
  const settings = useStore((s) => s.settings)
  const prefs = useStore((s) => s.prefs.exportPrefs)
  const patchExport = useStore((s) => s.patchExport)
  const [busy, setBusy] = useState(false)

  const { format, quality, scale, svgMode } = prefs
  const nativeSvg = format === 'svg' && svgMode === 'native'
  const renderer = getRenderer()
  const size = useMemo(() => exportSize(settings, nativeSvg ? 1 : scale, renderer ? getMaxTextureSize(renderer) : 4096), [settings, scale, nativeSvg, renderer])
  const dropped = useMemo(() => (nativeSvg ? buildSvg(settings, settings.width, settings.height).dropped : []), [nativeSvg, settings])

  const download = async () => {
    setBusy(true)
    // Let the button repaint before the synchronous parts of the render start.
    await new Promise((r) => setTimeout(r, 30))
    try {
      const out = await runExport()
      const kb = out.bytes > 1e6 ? `${(out.bytes / 1e6).toFixed(1)} MB` : `${Math.round(out.bytes / 1e3)} KB`
      toast.success(`Saved ${out.filename}`, {
        description: [`${out.width} × ${out.height}px · ${kb}`, out.limited ? 'Reduced to fit GPU limits.' : '', out.dropped.length ? `Not in SVG: ${out.dropped.join(', ')}.` : '']
          .filter(Boolean)
          .join(' '),
      })
    } catch (err) {
      toast.error('Export failed', { description: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-3" data-testid="export-panel">
      <Segmented
        label="Format"
        value={format}
        options={EXPORT_FORMATS.map((f) => ({ value: f, label: FORMAT_LABELS[f] }))}
        onChange={(v) => patchExport({ format: v as ExportFormat })}
      />
      {(format === 'jpeg' || format === 'webp') && (
        <SliderField label="Quality" value={quality} min={0.1} max={1} step={0.01} displayScale={100} unit="%" onChange={(v) => patchExport({ quality: v })} />
      )}
      {format === 'svg' && (
        <SelectField
          label="SVG type"
          value={svgMode}
          options={[
            { value: 'native', label: 'Vector approximation' },
            { value: 'embedded', label: 'Embedded image' },
          ]}
          onChange={(v) => patchExport({ svgMode: v })}
        />
      )}
      {!nativeSvg && (
        <Segmented label="Scale" value={String(scale)} options={SCALES.map((s) => ({ value: String(s), label: `${s}×` }))} onChange={(v) => patchExport({ scale: Number(v) })} />
      )}
      <p className="font-mono text-[11px] text-muted-foreground" data-testid="export-size">
        {size.width} × {size.height}px · {megapixels(size.width, size.height)} MP{size.limited ? ' (reduced to fit GPU limits)' : ''}
      </p>
      {nativeSvg && (
        <p className="text-[11px] text-muted-foreground">
          Colours, feather, blend modes, 2D warp, glow, vignette and grain are approximated with native SVG; it will look similar, not identical.
          {dropped.length > 0 && <span className="text-amber-400"> Not included: {dropped.join(', ')}.</span>}
        </p>
      )}
      <Button onClick={download} disabled={busy} className="w-full" data-testid="download">
        {busy ? <Loader2Icon className="animate-spin" data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
        {busy ? 'Rendering…' : `Download ${FORMAT_LABELS[format]}`}
      </Button>
    </div>
  )
}
