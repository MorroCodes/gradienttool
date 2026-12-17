import { getMaxTextureSize, whenRenderer } from '@/gl/renderer'
import { usePlayback } from '@/state/playback'
import { useStore } from '@/state/store'
import { bitrateFor, flattenAlpha, gifDelays, planMotion } from './clip'
import { downloadBlob } from './encode'
import type { ExportOutcome } from './exportImage'
import { endMotionJob, startMotionJob, updateMotionJob } from './motionJob'

interface FrameSink {
  addFrame(rgba: Uint8ClampedArray): Promise<void>
  finish(): Promise<Blob>
  cancel(): unknown
}

const EXTENSION = { mp4: 'mp4', webm: 'webm', gif: 'gif' } as const

/**
 * Renders the whole timeline, one frame after another, into an MP4, WebM or GIF and downloads it.
 * It works from a snapshot of the document taken now, so editing while it runs changes nothing, and
 * it returns null when the user cancelled. The heavy parts (three.js, the video muxer, the GIF
 * encoder) are loaded only when an export starts.
 */
export async function exportMotion(): Promise<ExportOutcome | null> {
  const { settings, prefs } = useStore.getState()
  const motion = prefs.exportPrefs.motion
  const renderer = await whenRenderer()
  const plan = planMotion(settings, motion, getMaxTextureSize(renderer))
  if (plan.problem) throw new Error(plan.problem)

  const controller = startMotionJob(plan.format, plan.frames)
  // The preview would otherwise carry on moving behind the progress bar.
  usePlayback.getState().setPlaying(false)

  let sink: FrameSink | null = null
  let codec = 'GIF'
  try {
    const { FrameRenderer } = await import('./frames')
    if (plan.format === 'gif') {
      const { startGifSession } = await import('./gifClient')
      sink = startGifSession({ width: plan.width, height: plan.height, dither: motion.gifDither, delays: gifDelays(plan.frames, plan.fps) })
    } else {
      const { startVideoSession } = await import('./video')
      const video = await startVideoSession({ format: plan.format, width: plan.width, height: plan.height, fps: plan.fps, bitrate: bitrateFor(plan.width, plan.height, plan.fps, motion.quality) })
      codec = video.codec
      sink = video
    }

    updateMotionJob({ phase: 'rendering' })
    const frames = new FrameRenderer(renderer, settings, plan.width, plan.height)
    try {
      for (let i = 0; i < plan.frames; i++) {
        if (controller.signal.aborted) throw new DOMException('Export cancelled', 'AbortError')
        const rgba = await frames.frame(i / plan.fps)
        // None of these formats has transparency: it goes onto the background colour.
        if (settings.background.transparent) flattenAlpha(rgba, settings.background.hex)
        await sink.addFrame(rgba)
        updateMotionJob({ frame: i + 1 })
      }
    } finally {
      frames.dispose()
    }

    if (controller.signal.aborted) throw new DOMException('Export cancelled', 'AbortError')
    updateMotionJob({ phase: 'finishing' })
    const blob = await sink.finish()
    sink = null
    const filename = `gradient-${plan.width}x${plan.height}.${EXTENSION[plan.format]}`
    downloadBlob(blob, filename)
    return { filename, width: plan.width, height: plan.height, bytes: blob.size, dropped: [], limited: plan.limited, clip: { frames: plan.frames, fps: plan.fps, seconds: plan.seconds, codec } }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return null
    throw err
  } finally {
    // Only reached with a sink still open when something went wrong or the user cancelled.
    if (sink) void Promise.resolve(sink.cancel()).catch(() => {})
    endMotionJob()
  }
}
