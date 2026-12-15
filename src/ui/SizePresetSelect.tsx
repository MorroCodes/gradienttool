import { RulerIcon } from 'lucide-react'
import { Fragment, useState } from 'react'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ALL_PRESETS, SIZE_GROUPS, findPresetById, matchPreset, type SizePreset } from './sizePresets'

const CUSTOM = 'custom'
const GENERAL_GROUP = 'general'

const groupOf = new Map(SIZE_GROUPS.flatMap((g) => g.presets.map((x) => [x.id, g] as const)))

/** "Instagram · Story / Reel": platform plus format, since several formats share a name across platforms. */
const fullLabel = (preset: SizePreset) => {
  const group = groupOf.get(preset.id)
  return group && group.id !== GENERAL_GROUP ? `${group.label} · ${preset.label}` : preset.label
}

function CurrentValue({ id }: { id: string }) {
  const preset = findPresetById(id)
  const Icon = preset?.icon ?? RulerIcon
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate">{preset ? fullLabel(preset) : 'Custom size'}</span>
    </span>
  )
}

interface Props {
  width: number
  height: number
  onSelect: (preset: SizePreset) => void
}

export function SizePresetSelect({ width, height, onSelect }: Props) {
  // Remembers which of several same-sized presets was picked, so the menu doesn't jump to another platform.
  const [chosen, setChosen] = useState<string | null>(null)
  const value = matchPreset(width, height, chosen)?.id ?? CUSTOM

  return (
    <Select
      value={value}
      onValueChange={(id) => {
        const preset = ALL_PRESETS.find((x) => x.id === id)
        if (!preset) return
        setChosen(preset.id)
        onSelect(preset)
      }}
    >
      <SelectTrigger aria-label="Size preset" data-testid="size-preset" className="w-full text-xs" size="sm">
        <SelectValue>{(id: string) => <CurrentValue id={id} />}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="end" className="max-h-96 min-w-[19rem]">
        {SIZE_GROUPS.map((group, i) => (
          <Fragment key={group.id}>
            {i > 0 && <SelectSeparator />}
            <SelectGroup>
              <SelectLabel>{group.label}</SelectLabel>
              {group.presets.map((preset) => (
                <SelectItem key={preset.id} value={preset.id} className="text-xs">
                  <preset.icon className="size-4 shrink-0 text-muted-foreground" />
                  <span>{preset.label}</span>
                  <span className="ml-auto pl-3 font-mono text-[11px] text-muted-foreground">
                    {preset.width} × {preset.height}
                  </span>
                </SelectItem>
              ))}
            </SelectGroup>
          </Fragment>
        ))}
      </SelectContent>
    </Select>
  )
}
