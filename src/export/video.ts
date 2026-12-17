import { BufferTarget, getFirstEncodableVideoCodec, Mp4OutputFormat, Output, Quality, VideoSample, VideoSampleSource, WebMOutputFormat, type VideoCodec } from 'mediabunny'

export type VideoFormat = 'mp4' | 'webm'

/** What each container is offered with, best first. MP4 means H.264 here: it is what the files are for, because it plays everywhere. */
const CODECS: Record<VideoFormat, VideoCodec[]> = {
  mp4: ['avc'],
  webm: ['vp9', 'vp8', 'av1'],
}

const MIME: Record<VideoFormat, string> = { mp4: 'video/mp4', webm: 'video/webm' }

const NAMES: Record<VideoCodec, string> = { avc: 'H.264', hevc: 'H.265', vp9: 'VP9', av1: 'AV1', vp8: 'VP8', prores: 'ProRes' }

export interface VideoOptions {
  format: VideoFormat
  width: number
  height: number
  fps: number
  /** Bits per second. */
  bitrate: number
}

export interface VideoSession {
  /** What the frames are encoded with, e.g. "H.264". */
  readonly codec: string
  /** Encodes the next frame: straight RGBA, `width * height` pixels. Resolves when the encoder is ready for more. */
  addFrame(rgba: Uint8ClampedArray): Promise<void>
  finish(): Promise<Blob>
  cancel(): Promise<void>
}

/** The codec this browser would use for the clip, or null when it can't make this kind of video at this size. */
export async function pickCodec(options: VideoOptions): Promise<VideoCodec | null> {
  return getFirstEncodableVideoCodec(CODECS[options.format], { width: options.width, height: options.height, quality: new Quality({ bitrate: options.bitrate }), frameRate: options.fps })
}

/** Starts a video file. Frames go through WebCodecs, so encoding happens off the main thread. */
export async function startVideoSession(options: VideoOptions): Promise<VideoSession> {
  const codec = await pickCodec(options)
  if (!codec) {
    const wanted = options.format === 'mp4' ? 'H.264 (MP4)' : 'WebM'
    throw new Error(`This browser can't encode ${wanted} video at ${options.width} × ${options.height}. Try a smaller size or another format.`)
  }

  const output = new Output({ format: options.format === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target: new BufferTarget() })
  const source = new VideoSampleSource({ codec, quality: new Quality({ bitrate: options.bitrate }) })
  output.addVideoTrack(source, { frameRate: options.fps })
  await output.start()

  let frame = 0
  return {
    codec: NAMES[codec],
    async addFrame(rgba) {
      const sample = new VideoSample(rgba, { format: 'RGBA', codedWidth: options.width, codedHeight: options.height, timestamp: frame / options.fps, duration: 1 / options.fps })
      frame++
      try {
        await source.add(sample)
      } finally {
        sample.close()
      }
    },
    async finish() {
      await output.finalize()
      return new Blob([output.target.buffer as ArrayBuffer], { type: MIME[options.format] })
    },
    cancel: () => output.cancel(),
  }
}
