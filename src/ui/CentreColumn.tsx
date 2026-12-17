import { useEffect, useRef, useState } from 'react'
import { usePlayback } from '@/state/playback'
import { TimelinePanel } from './timeline/TimelinePanel'
import { Workspace } from './Workspace'
import { Toolbar } from './Toolbar'

/** Canvas on top, timeline under it: the canvas re-fits into what the timeline leaves. */
export function CentreColumn() {
  const show = usePlayback((s) => s.showTimeline)
  const ref = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <div ref={ref} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <Workspace header={<Toolbar />} />
      {show && <TimelinePanel available={height} />}
    </div>
  )
}
