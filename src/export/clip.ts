import type { MotionPrefs, Settings } from '@/state/types'

/** UHD 4K: what hardware H.264 encoders generally manage. Frame size is capped to this for video. */
export const MAX_VIDEO_PIXELS = 3840 * 2160
export const MAX_VIDEO_SIDE = 4096
/** A GIF is stored uncompressed in memory per frame and grows fast, so it is held to Full HD. */
export const MAX_GIF_PIXELS = 1920 * 1080
export const MAX_GIF_SIDE = 1920
export const MAX_GIF_FRAMES = 1000

export interface ClipSize {
  width: number
  height: number
  /** True when the requested scale had to be reduced to fit a limit. */
  limited: boolean
}

interface SizeLimits {
  maxSide: number
  maxPixels: number
  /** H.264 and most video encoders need even dimensions. */
  even: boolean
}

/** The size of a clip: the document scaled, brought under the limits, and made even when the format needs it. */
export function clipSize(docWidth: number, docHeight: number, scale: number, { maxSide, maxPixels, even }: SizeLimits): ClipSize {
  const w = docWidth * scale
  const h = docHeight * scale
  let k = 1
  if (Math.max(w, h) > maxSide) k = Math.min(k, maxSide / Math.max(w, h))
  if (w * h * k * k > maxPixels) k = Math.min(k, Math.sqrt(maxPixels / (w * h)))
  const fit = (v: number) => {
    const n = Math.max(even ? 2 : 1, Math.floor(v * k))
    return even ? n - (n % 2) : n
  }
  const width = fit(w)
  const height = fit(h)
  // An odd size rounded down for the encoder is not "limited": nothing the user asked for was lost.
  return { width, height, limited: k < 1 }
}

export const videoSize = (docWidth: number, docHeight: number, scale: number, maxTexture = MAX_VIDEO_SIDE): ClipSize =>
  clipSize(docWidth, docHeight, scale, { maxSide: Math.min(MAX_VIDEO_SIDE, maxTexture), maxPixels: MAX_VIDEO_PIXELS, even: true })

export const gifSize = (docWidth: number, docHeight: number, scale: number, maxTexture = MAX_GIF_SIDE): ClipSize =>
  clipSize(docWidth, docHeight, scale, { maxSide: Math.min(MAX_GIF_SIDE, maxTexture), maxPixels: MAX_GIF_PIXELS, even: false })

/** How many frames a clip of `seconds` has at `fps`. The end itself is not a frame, so a looped clip doesn't hold its first pose twice. */
export const frameCount = (seconds: number, fps: number): number => Math.max(1, Math.round(seconds * fps))

/**
 * A GIF stores each frame's delay in hundredths of a second, so 15 fps (6.67) can't be written exactly.
 * Rounding the running total instead of each frame gives 7, 7, 6, 7, 7, 6…, which averages out right and
 * keeps the clip as long as the timeline.
 */
export function gifDelays(frames: number, fps: number): number[] {
  const at = (i: number) => Math.round((i * 100) / fps)
  return Array.from({ length: frames }, (_, i) => Math.max(2, at(i + 1) - at(i)))
}

/**
 * The bitrate a video gets, in bits per second. Quality 0.1 to 1 spans 0.05 to 0.3 bits per pixel per
 * frame, so it follows the size and frame rate. A smooth gradient with grain is harder to encode than it looks, hence the generous top end.
 */
export function bitrateFor(width: number, height: number, fps: number, quality: number): number {
  const bitsPerPixel = 0.05 + ((Math.min(1, Math.max(0.1, quality)) - 0.1) / 0.9) * 0.25
  return Math.round(width * height * fps * bitsPerPixel)
}

export interface MotionPlan {
  format: MotionPrefs['format']
  width: number
  height: number
  /** Frame rate of the clip: the timeline's for video, the chosen one for a GIF. */
  fps: number
  frames: number
  seconds: number
  limited: boolean
  /** Why this can't be exported, if it can't. */
  problem: string | null
}

/** What an export of the current document would produce, and whether it can be done. */
export function planMotion(settings: Pick<Settings, 'width' | 'height' | 'timeline'>, prefs: MotionPrefs, maxTexture?: number): MotionPlan {
  const { duration, fps: timelineFps, tracks } = settings.timeline
  const gif = prefs.format === 'gif'
  const fps = gif ? prefs.gifFps : timelineFps
  const size = gif ? gifSize(settings.width, settings.height, prefs.gifScale, maxTexture) : videoSize(settings.width, settings.height, prefs.videoScale, maxTexture)
  const frames = frameCount(duration, fps)
  let problem: string | null = null
  if (tracks.length === 0) problem = 'Nothing is animated yet. Click a clock next to a slider or colour to animate it.'
  else if (gif && frames > MAX_GIF_FRAMES) problem = `A GIF can have at most ${MAX_GIF_FRAMES} frames and this has ${frames}. Shorten the timeline or choose a lower frame rate.`
  return { format: prefs.format, ...size, fps, frames, seconds: duration, problem }
}

const hexToBytes = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Composites straight-alpha RGBA onto an opaque background colour, in place. Formats without transparency (JPEG, video, GIF) need this. */
export function flattenAlpha(data: Uint8ClampedArray | Uint8Array, hex: string): void {
  const [r, g, b] = hexToBytes(hex)
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3]
    if (a === 255) continue
    const k = a / 255
    data[i] = data[i] * k + r * (1 - k)
    data[i + 1] = data[i + 1] * k + g * (1 - k)
    data[i + 2] = data[i + 2] * k + b * (1 - k)
    data[i + 3] = 255
  }
}
