import { create } from 'zustand'

export interface KeySelection {
  trackId: string
  /** Identifies the key: keys on one track never share a time. */
  t: number
}

interface PlaybackState {
  /** Seconds. */
  playhead: number
  playing: boolean
  loop: boolean
  selectedKey: KeySelection | null
  /** Desktop timeline panel. */
  showTimeline: boolean
  timelineCollapsed: boolean
  /** Height the user dragged the panel to, in px. */
  timelineHeight: number
  timelineZoom: number
  /** Collapsed timeline groups, by `layer:<id>` / `effect:<id>`. Not saved. */
  collapsedGroups: Record<string, boolean>
  setPlayhead: (t: number) => void
  setPlaying: (playing: boolean) => void
  setLoop: (loop: boolean) => void
  selectKey: (key: KeySelection | null) => void
  setShowTimeline: (show: boolean) => void
  setTimelineCollapsed: (collapsed: boolean) => void
  setTimelineHeight: (height: number) => void
  setTimelineZoom: (zoom: number) => void
  setGroupCollapsed: (group: string, collapsed: boolean) => void
}

/**
 * Where the animation is right now. Kept apart from the document store on purpose: the playhead
 * changes up to 60 times a second and must not wake every subscriber of the document (autosave,
 * every slider). UI state only: not saved, not undoable, back at 0 on load. The actions that need
 * the timeline's duration live in `transport.ts`.
 */
export const usePlayback = create<PlaybackState>((set) => ({
  playhead: 0,
  playing: false,
  loop: true,
  selectedKey: null,
  showTimeline: true,
  timelineCollapsed: false,
  timelineHeight: 250,
  timelineZoom: 1,
  collapsedGroups: {},
  setPlayhead: (playhead) => set((s) => (s.playhead === playhead ? s : { playhead })),
  setPlaying: (playing) => set((s) => (s.playing === playing ? s : { playing })),
  setLoop: (loop) => set({ loop }),
  selectKey: (selectedKey) =>
    set((s) => (s.selectedKey?.trackId === selectedKey?.trackId && s.selectedKey?.t === selectedKey?.t ? s : { selectedKey })),
  setShowTimeline: (showTimeline) => set({ showTimeline }),
  setTimelineCollapsed: (timelineCollapsed) => set({ timelineCollapsed }),
  setTimelineHeight: (timelineHeight) => set({ timelineHeight }),
  setTimelineZoom: (timelineZoom) => set({ timelineZoom }),
  setGroupCollapsed: (group, collapsed) =>
    set((s) => (!!s.collapsedGroups[group] === collapsed ? s : { collapsedGroups: { ...s.collapsedGroups, [group]: collapsed } })),
}))
