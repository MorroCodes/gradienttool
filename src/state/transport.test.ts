import { beforeEach, describe, expect, it } from 'vitest'
import { createDefaultSettings, createTimeline } from './defaults'
import { usePlayback } from './playback'
import { useStore } from './store'
import { connectTransport, pause, play, seek, stepFrames, stepSeconds, togglePlay } from './transport'
import type { Settings } from './types'

const animated = (): Settings => ({
  ...createDefaultSettings(),
  timeline: createTimeline({ duration: 10, fps: 30, tracks: [{ id: 't', target: { owner: 'layer', id: 'blue', field: 'x' }, keys: [{ t: 0, value: 0.1, ease: 'linear' }] }] }),
})

beforeEach(() => {
  useStore.setState({ settings: animated(), past: [], future: [] })
  usePlayback.setState({ playhead: 0, playing: false, loop: true, selectedKey: null })
})

describe('transport', () => {
  it('keeps the playhead inside the timeline and on the snap grid', () => {
    seek(-3)
    expect(usePlayback.getState().playhead).toBe(0)
    seek(99)
    expect(usePlayback.getState().playhead).toBe(10)
    seek(1.51)
    expect(usePlayback.getState().playhead).toBe(1.5)
    seek(Number.NaN)
    expect(usePlayback.getState().playhead).toBe(0)
  })

  it('snaps as the preference says: to the grid, to the frame, or not at all', () => {
    seek(1.234)
    expect(usePlayback.getState().playhead).toBe(1.2) // 10 per second by default
    seek(1.234, 'frame')
    expect(usePlayback.getState().playhead).toBeCloseTo(1.233, 3) // 30 fps
    seek(1.234, 'free')
    expect(usePlayback.getState().playhead).toBe(1.234)

    useStore.getState().setSnap({ perSecond: 2 })
    seek(1.4)
    expect(usePlayback.getState().playhead).toBe(1.5)
    useStore.getState().setSnap({ enabled: false })
    seek(1.234)
    expect(usePlayback.getState().playhead).toBe(1.234)
    useStore.getState().setSnap({ enabled: true, perSecond: 10 })
  })

  it('never snaps past the end of a timeline whose length is not on the grid', () => {
    useStore.getState().setDuration(2.55)
    seek(2.54)
    expect(usePlayback.getState().playhead).toBeLessThanOrEqual(2.55)
    seek(99, 'free')
    expect(usePlayback.getState().playhead).toBe(2.55)
  })

  it('steps by frames and seconds, and pauses while doing so', () => {
    usePlayback.setState({ playing: true })
    stepFrames(3)
    expect(usePlayback.getState().playing).toBe(false)
    expect(usePlayback.getState().playhead).toBeCloseTo(0.1, 5)

    stepSeconds(2)
    expect(usePlayback.getState().playhead).toBeCloseTo(2.1, 5)
    stepFrames(-1000)
    expect(usePlayback.getState().playhead).toBe(0)
  })

  it('steps on frames even when the snap grid is something else', () => {
    useStore.getState().setSnap({ perSecond: 1 })
    stepFrames(4)
    expect(usePlayback.getState().playhead).toBeCloseTo(0.133, 3)
    useStore.getState().setSnap({ perSecond: 10 })
  })

  it('plays and pauses, restarting from the beginning at the end', () => {
    togglePlay()
    expect(usePlayback.getState().playing).toBe(true)
    pause()
    seek(10)
    play()
    expect(usePlayback.getState()).toMatchObject({ playing: true, playhead: 0 })
  })

  it('has nothing to play without animated properties', () => {
    useStore.setState({ settings: createDefaultSettings() })
    play()
    expect(usePlayback.getState().playing).toBe(false)
  })
})

describe('connectTransport', () => {
  it('stops playing when the last animated property goes away, whichever way it goes', () => {
    const off = connectTransport()
    for (const remove of [
      () => useStore.getState().disarmProperty('t'),
      () => useStore.getState().replaceSettings(createDefaultSettings()),
      () => useStore.getState().removeLayer('blue'),
    ]) {
      useStore.setState({ settings: animated(), past: [], future: [] })
      play()
      expect(usePlayback.getState().playing).toBe(true)
      remove()
      expect(usePlayback.getState().playing).toBe(false)
    }
    off()
  })

  it('stops playing on undo of the first clock, too', () => {
    const off = connectTransport()
    useStore.setState({ settings: createDefaultSettings(), past: [], future: [] })
    useStore.getState().armProperty({ owner: 'layer', id: 'blue', field: 'x' })
    play()
    expect(usePlayback.getState().playing).toBe(true)
    useStore.getState().undo()
    expect(usePlayback.getState().playing).toBe(false)
    off()
  })

  it('keeps playing while something is still animated', () => {
    const off = connectTransport()
    useStore.getState().armProperty({ owner: 'layer', id: 'red', field: 'x' })
    play()
    useStore.getState().disarmProperty('t')
    expect(usePlayback.getState().playing).toBe(true)
    off()
  })

  it('pulls the playhead inside a shortened timeline, and leaves it alone otherwise', () => {
    const off = connectTransport()
    seek(8)
    useStore.getState().setDuration(5)
    expect(usePlayback.getState().playhead).toBe(5)
    seek(2)
    useStore.getState().setDuration(4)
    expect(usePlayback.getState().playhead).toBe(2)
    useStore.getState().setDuration(30)
    expect(usePlayback.getState().playhead).toBe(2)
    off()
  })
})
