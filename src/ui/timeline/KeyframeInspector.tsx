import { Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { clampTime } from '@/state/animation'
import { EASING_LABELS } from '@/state/easing'
import { usePlayback } from '@/state/playback'
import { useStore } from '@/state/store'
import { EASINGS, type Easing } from '@/state/types'
import { ColorField } from '../bound'
import { EasingGlyph } from './EasingGlyph'
import { NumberBox } from './NumberBox'
import { fallbackLabel } from './rows'
import { INSPECTOR_HEIGHT } from './timelineLayout'

const EASING_ITEMS = EASINGS.map((value) => ({ value, label: EASING_LABELS[value] }))

/** The selected keyframe: its easing (which shapes the stretch from this key to the next), its time and its value. */
export function KeyframeInspector() {
  const selected = usePlayback((s) => s.selectedKey)
  const track = useStore((s) => (selected ? s.settings.timeline.tracks.find((t) => t.id === selected.trackId) : undefined))
  const duration = useStore((s) => s.settings.timeline.duration)
  const { setKeyEase, setKeyValue, moveKey, deleteKey } = useStore.getState()
  const key = track?.keys.find((k) => k.t === selected?.t)
  // The row keeps its height when nothing is selected, so selecting never shifts the tracks under the pointer.
  if (!track || !key) {
    return (
      <div className="flex shrink-0 items-center overflow-hidden border-y bg-card/60 px-3 text-xs text-muted-foreground" style={{ height: INSPECTOR_HEIGHT }} data-testid="key-inspector-empty">
        <span className="truncate">Select a keyframe to set its easing, time and value.</span>
      </div>
    )
  }

  const label = track.label ?? fallbackLabel(track.target.field)
  const isColor = typeof key.value === 'string'
  const retime = (to: number) => {
    const t = Math.min(duration, clampTime(to))
    if (t === key.t) return
    moveKey(track.id, key.t, t)
    usePlayback.getState().selectKey({ trackId: track.id, t })
  }

  return (
    <div className="flex shrink-0 items-center gap-3 overflow-hidden border-y bg-card/60 px-3 text-xs" style={{ height: INSPECTOR_HEIGHT }} data-testid="key-inspector">
      <span className="hidden max-w-32 truncate text-muted-foreground @2xl:inline" title={label}>
        {label}
      </span>
      <div className="flex items-center gap-1.5" title="Shapes the change from this keyframe to the next">
        <span className="hidden text-muted-foreground @lg:inline">Easing</span>
        <Select value={key.ease} items={EASING_ITEMS} onValueChange={(v) => v && setKeyEase(track.id, key.t, v as Easing)}>
          <SelectTrigger size="sm" aria-label="Easing" className="w-28 text-xs @lg:w-36" data-testid="key-ease">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {EASING_ITEMS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                <EasingGlyph name={o.value} className="text-muted-foreground" /> {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <label className="flex items-center gap-1.5">
        <span className="hidden text-muted-foreground @lg:inline">Time</span>
        <NumberBox label="Keyframe time" value={key.t} decimals={3} onCommit={retime} />
        <span className="font-mono text-muted-foreground">s</span>
      </label>
      <div className="flex items-center gap-1.5">
        <span className="hidden text-muted-foreground @lg:inline">Value</span>
        {isColor ? (
          <ColorField label="Keyframe value" compact value={key.value as string} onChange={(hex) => setKeyValue(track.id, key.t, hex)} />
        ) : (
          <NumberBox label="Keyframe value" value={key.value as number} decimals={4} onCommit={(n) => setKeyValue(track.id, key.t, n)} />
        )}
      </div>
      <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Delete keyframe" title="Delete keyframe (Delete)" data-testid="key-delete" onClick={() => deleteKey(track.id, key.t)}>
        <Trash2Icon />
      </Button>
    </div>
  )
}
