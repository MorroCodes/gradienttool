import { useEffect, useRef, useState } from 'react'
import { useVisibleViewport } from '@/hooks/useVisibleViewport'
import { cn } from '@/lib/utils'
import { useStore } from '@/state/store'
import { Workspace, type Padding } from '../Workspace'
import { CanvasSheet, ExportSheet } from './CanvasExportSheets'
import { ColorDetail, ColorsSheet } from './ColorsSheet'
import { AddEffectPane, EffectDetail, EffectsSheet } from './EffectsSheet'
import { FloatingControls } from './FloatingControls'
import { MenuDrawer } from './MenuDrawer'
import { keyId, useMobileNav, type Route } from './mobileNav'
import { ScrubStrip } from './ScrubStrip'
import { PaneStack, Sheet } from './Sheet'
import { dockWidth, sheetHeights, STRIP_HEIGHT } from './sheetLayout'
import { TabBar } from './TabBar'
import { KeyframeDetail, TimelineSheet } from './TimelineSheet'

// Room for the floating icons above the artboard, and for its resize handles around it.
const PADDING: Padding = { top: 56, right: 22, bottom: 22, left: 22 }
const CLEAN_PADDING: Padding = { top: 12, right: 12, bottom: 12, left: 12 }
const TAB_BAR_ESTIMATE = 64

const routeKey = (r: Route) => (r.type === 'addEffect' ? 'add-effect' : r.type === 'keyframe' ? `keyframe:${r.trackId}:${r.t}` : `${r.type}:${r.id}`)

function RoutePane({ route }: { route: Route }) {
  if (route.type === 'layer') return <ColorDetail id={route.id} />
  if (route.type === 'effect') return <EffectDetail id={route.id} />
  if (route.type === 'keyframe') return <KeyframeDetail trackId={route.trackId} t={route.t} />
  return <AddEffectPane />
}

/**
 * Keeps the open panes honest: a pane whose colour, effect or keyframe disappeared (deleted, moved,
 * or undone away) is closed, and tapping a colour handle on the canvas switches an open colour pane to that colour.
 * Done with a store subscription so MobileApp does not re-render on every slider tick.
 */
function useNavSync() {
  useEffect(
    () =>
      useStore.subscribe((s, prev) => {
        if (s.settings.layers === prev.settings.layers && s.settings.effects === prev.settings.effects && s.settings.timeline.tracks === prev.settings.timeline.tracks && s.selectedLayerId === prev.selectedLayerId) return
        const layerIds = new Set(s.settings.layers.map((l) => l.id))
        const effectIds = new Set(s.settings.effects.map((e) => e.id))
        const keyIds = new Set(s.settings.timeline.tracks.flatMap((t) => t.keys.map((k) => keyId(t.id, k.t))))
        const { dispatch } = useMobileNav.getState()
        dispatch({ type: 'prune', layerIds, effectIds, keyIds })
        const top = useMobileNav.getState().stack.at(-1)
        if (top?.type === 'layer' && s.selectedLayerId && s.selectedLayerId !== top.id && layerIds.has(top.id)) {
          dispatch({ type: 'replace', route: { type: 'layer', id: s.selectedLayerId } })
        }
      }),
    [],
  )
}

/**
 * The phone layout. The canvas is the main thing: it sits above an editing sheet that shares the
 * screen with it instead of covering it (see sheetLayout.ts), with a tab bar at the bottom. In
 * landscape the sheet docks to the side next to a vertical tab rail.
 */
export default function MobileApp({ mode }: { mode: 'bottom' | 'side' }) {
  const { height: viewportHeight, keyboardOpen } = useVisibleViewport()
  const tab = useMobileNav((s) => s.tab)
  const snap = useMobileNav((s) => s.snap)
  const stack = useMobileNav((s) => s.stack)
  const uiHidden = useMobileNav((s) => s.uiHidden)
  const dispatch = useMobileNav((s) => s.dispatch)
  const animated = useStore((s) => s.settings.timeline.tracks.length > 0)
  useNavSync()

  // The area the canvas and the sheet share: the screen minus the tab bar.
  const main = useRef<HTMLDivElement>(null)
  const [area, setArea] = useState(() => ({ w: window.innerWidth, h: Math.max(0, viewportHeight - TAB_BAR_ESTIMATE) }))
  useEffect(() => {
    const el = main.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setArea({ w: entry.contentRect.width, h: entry.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // The strip belongs to neither the canvas nor the sheet, so the sheet gives its height up (see sheetHeights).
  const strip = animated && !uiHidden
  const heights = sheetHeights(area.h, strip ? STRIP_HEIGHT : 0)
  const shownSnap = uiHidden ? 'closed' : snap

  const root = tab === 'colors' ? <ColorsSheet /> : tab === 'effects' ? <EffectsSheet /> : tab === 'timeline' ? <TimelineSheet /> : tab === 'canvas' ? <CanvasSheet /> : <ExportSheet />

  return (
    <div
      data-testid="mobile-app"
      data-layout={mode}
      className="flex w-screen flex-col overflow-hidden bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] text-foreground"
      style={{ height: viewportHeight }}
    >
      <div ref={main} className={cn('flex min-h-0 min-w-0 flex-1', mode === 'side' ? 'flex-row' : 'flex-col')}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Workspace touch chrome={!uiHidden} padding={uiHidden ? CLEAN_PADDING : PADDING} overlay={<FloatingControls />} />
          {strip && <ScrubStrip />}
        </div>
        <Sheet mode={mode} heights={heights} dock={dockWidth(area.w)} snap={shownSnap} onSnap={(s) => dispatch({ type: 'setSnap', snap: s })}>
          <div role="tabpanel" aria-label={tab} className="size-full">
            <PaneStack root={root} panes={stack.map((r) => ({ key: routeKey(r), node: <RoutePane route={r} /> }))} />
          </div>
        </Sheet>
        {mode === 'side' && !uiHidden && <TabBar orientation="vertical" />}
      </div>
      {mode === 'bottom' && !uiHidden && !keyboardOpen && <TabBar orientation="horizontal" />}
      <MenuDrawer />
    </div>
  )
}
