import { DownloadIcon, Loader2Icon, XIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { planMotion } from '@/export/clip'
import { exportMotion } from '@/export/exportMotion'
import { cancelMotionJob, useMotionJob } from '@/export/motionJob'
import { getMaxTextureSize, getRenderer } from '@/gl/renderer'
import { useStore } from '@/state/store'
import { GIF_FPS, GIF_SCALES, MOTION_FORMATS, VIDEO_SCALES, type MotionFormat } from '@/state/types'
import { CheckboxField, SliderField } from './bound'
import { reportSuccess } from './reportExport'
import { Segmented } from './Segmented'

const LABELS: Record<MotionFormat, string> = { mp4: 'MP4', webm: 'WebM', gif: 'GIF' }

interface VideoSupport {
  mp4: boolean
  webm: boolean
}

const supported = async (codec: string): Promise<boolean> => {
  try {
    return (await VideoEncoder.isConfigSupported({ codec, width: 640, height: 360, bitrate: 2_000_000, framerate: 30 })).supported === true
  } catch {
    return false
  }
}

let probe: Promise<VideoSupport> | null = null

/** Which video formats this browser can encode at all (WebCodecs, and a codec for each). The exact check, at the chosen size, happens when the export starts. */
function useVideoSupport(): VideoSupport | null {
  // Without WebCodecs there is nothing to probe.
  const [support, setSupport] = useState<VideoSupport | null>(() => (typeof VideoEncoder === 'undefined' ? { mp4: false, webm: false } : null))
  useEffect(() => {
    if (typeof VideoEncoder === 'undefined') return
    probe ??= Promise.all([supported('avc1.640028').then((ok) => ok || supported('avc1.42001f')), supported('vp09.00.10.08').then((ok) => ok || supported('vp8'))]).then(([mp4, webm]) => ({ mp4, webm }))
    let live = true
    void probe.then((s) => live && setSupport(s))
    return () => {
      live = false
    }
  }, [])
  return support
}

/** Video (MP4, WebM) and GIF export of the whole timeline. */
export function MotionExport({ busy }: { busy: boolean }) {
  const settings = useStore((s) => s.settings)
  const motion = useStore((s) => s.prefs.exportPrefs.motion)
  const patchMotion = useStore((s) => s.patchMotion)
  const job = useMotionJob()
  const support = useVideoSupport()
  const renderer = getRenderer()
  const maxTexture = renderer ? getMaxTextureSize(renderer) : 4096

  const available = (f: MotionFormat) => f === 'gif' || support === null || support[f]
  // A saved choice this browser can't honour falls back to GIF, which works everywhere.
  useEffect(() => {
    if (!available(motion.format)) patchMotion({ format: 'gif' })
  })

  const format = motion.format
  const plan = useMemo(() => planMotion(settings, motion, maxTexture), [settings, motion, maxTexture])
  const isGif = format === 'gif'
  const noVideoAtAll = support !== null && !support.mp4 && !support.webm

  const run = async () => {
    try {
      const out = await exportMotion()
      if (out) reportSuccess(out)
      else toast('Export cancelled')
    } catch (err) {
      toast.error('Export failed', { description: err instanceof Error ? err.message : String(err) })
    }
  }

  const done = job.frames > 0 ? job.frame / job.frames : 0
  const status = job.cancelling ? 'Cancelling…' : job.phase === 'finishing' ? `Finishing ${LABELS[format]}…` : job.phase === 'preparing' ? 'Getting ready…' : `Rendering frame ${job.frame} of ${job.frames}`

  return (
    <section className="grid gap-3" aria-label="Video and GIF export" data-testid="motion-panel">
      <h3 className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Video &amp; GIF</h3>
      <Segmented
        label="Animation format"
        value={format}
        disabled={job.running}
        options={MOTION_FORMATS.map((f) => ({
          value: f,
          label: LABELS[f],
          disabled: !available(f),
          title: available(f) ? undefined : `This browser can't encode ${f === 'mp4' ? 'H.264 (MP4)' : 'WebM'} video`,
        }))}
        onChange={(v) => patchMotion({ format: v as MotionFormat })}
      />
      {isGif ? (
        <>
          <Segmented label="GIF size" value={String(motion.gifScale)} disabled={job.running} options={GIF_SCALES.map((s) => ({ value: String(s), label: `${s}×` }))} onChange={(v) => patchMotion({ gifScale: Number(v) })} />
          <Segmented label="GIF frame rate" value={String(motion.gifFps)} disabled={job.running} options={GIF_FPS.map((f) => ({ value: String(f), label: `${f}` }))} onChange={(v) => patchMotion({ gifFps: Number(v) })} />
          <CheckboxField label="Dither, so gradients don't band" checked={motion.gifDither} disabled={job.running} onChange={(gifDither) => patchMotion({ gifDither })} />
        </>
      ) : (
        <>
          <Segmented label="Video size" value={String(motion.videoScale)} disabled={job.running} options={VIDEO_SCALES.map((s) => ({ value: String(s), label: `${s}×` }))} onChange={(v) => patchMotion({ videoScale: Number(v) })} />
          <SliderField label="Video quality" value={motion.quality} min={0.1} max={1} step={0.01} displayScale={100} unit="%" disabled={job.running} onChange={(quality) => patchMotion({ quality })} />
        </>
      )}

      <p className="font-mono text-[11px] text-muted-foreground" data-testid="motion-summary">
        {plan.width} × {plan.height}px · {Number(plan.seconds.toFixed(1))} s · {plan.frames} frames at {plan.fps} fps{plan.limited ? ' (reduced to fit limits)' : ''}
      </p>
      {!isGif && <p className="-mt-1.5 text-[11px] text-muted-foreground">The frame rate is the timeline&apos;s (set in the Animation panel).</p>}
      {isGif && <p className="-mt-1.5 text-[11px] text-muted-foreground">A GIF has 256 colours per frame and grows quickly: use a smaller size or a lower frame rate for a smaller file. MP4 and WebM are far smaller.</p>}
      {settings.background.transparent && <p className="text-[11px] text-amber-400">No transparency in {LABELS[format]}: the background colour is used.</p>}
      {noVideoAtAll && <p className="text-[11px] text-amber-400" data-testid="motion-no-video">This browser can&apos;t encode video, so only GIF is available.</p>}
      {plan.problem && !job.running && (
        <p className="text-[11px] text-amber-400" data-testid="motion-problem">
          {plan.problem}
        </p>
      )}

      {job.running ? (
        <div className="grid gap-2" data-testid="motion-progress">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Export progress" aria-valuemin={0} aria-valuemax={job.frames} aria-valuenow={job.frame}>
            <div className="h-full rounded-full bg-primary transition-[width] duration-150" style={{ width: `${Math.round(done * 100)}%` }} />
          </div>
          <p className="font-mono text-[11px] text-muted-foreground" data-testid="motion-status">
            {status}
          </p>
          <Button variant="outline" className="w-full" disabled={job.cancelling} onClick={cancelMotionJob} data-testid="motion-cancel">
            <XIcon data-icon="inline-start" /> Cancel
          </Button>
        </div>
      ) : (
        <Button variant="outline" className="w-full" disabled={busy || plan.problem !== null || !available(format)} onClick={run} data-testid="motion-download">
          {busy ? <Loader2Icon className="animate-spin" data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
          Download {LABELS[format]}
        </Button>
      )}
    </section>
  )
}
