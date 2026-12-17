import { useEffect } from 'react'
import { roundTime } from '@/state/animation'
import { usePlayback } from '@/state/playback'
import { useStore } from '@/state/store'
import { connectTransport } from '@/state/transport'

/**
 * Advances the playhead while playing. Playback follows the clock, not the frame count: a slow
 * GPU drops frames instead of slowing the animation down. Also keeps the playhead inside the
 * timeline when it gets shorter (see `connectTransport`), and stops when the tab is hidden.
 */
export function usePlaybackLoop() {
  const playing = usePlayback((s) => s.playing)

  useEffect(connectTransport, [])

  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      // A stall (or a background tab) must not make the animation jump ahead.
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const { duration, tracks } = useStore.getState().settings.timeline
      const p = usePlayback.getState()
      if (tracks.length === 0) {
        p.setPlaying(false)
        return
      }
      let next = p.playhead + dt
      if (next >= duration) {
        if (!p.loop) {
          usePlayback.setState({ playhead: duration, playing: false })
          return
        }
        next %= duration
      }
      p.setPlayhead(roundTime(next))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    const onVisibility = () => {
      if (document.hidden) usePlayback.getState().setPlaying(false)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [playing])
}
