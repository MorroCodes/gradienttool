import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

export interface SegmentOption {
  value: string
  label: string
  disabled?: boolean
  title?: string
}

/** A row of mutually exclusive buttons. */
export function Segmented({ value, options, onChange, label, disabled }: { value: string; options: SegmentOption[]; onChange: (v: string) => void; label: string; disabled?: boolean }) {
  return (
    <ToggleGroup aria-label={label} value={[value]} onValueChange={(v) => v[0] && onChange(v[0])} variant="outline" size="sm" spacing={0} className="w-full" disabled={disabled}>
      {options.map((o) => (
        <ToggleGroupItem key={o.value} value={o.value} aria-label={`${label} ${o.label}`} title={o.title} disabled={o.disabled} className="flex-1 text-xs">
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
