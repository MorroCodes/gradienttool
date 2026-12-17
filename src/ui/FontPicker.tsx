import { LoaderIcon, TriangleAlertIcon, Trash2Icon, UploadIcon } from 'lucide-react'
import { useMemo, useRef } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxGroup, ComboboxInput, ComboboxItem, ComboboxLabel, ComboboxList } from '@/components/ui/combobox'
import { addUploadedFont, allFonts, findFont, loadLocalFonts, localFontsSupported, removeUploadedFont, useFonts, type FontEntry } from '@/fonts/registry'
import { useStore } from '@/state/store'
import type { Effect } from '@/state/types'

/** Order of the headings in the list. */
const GROUPS = ['Sans', 'Display', 'Serif', 'Script', 'System', 'Uploaded', 'This computer']

function groupFonts(fonts: FontEntry[]): { value: string; items: FontEntry[] }[] {
  return GROUPS.map((value) => ({ value, items: fonts.filter((f) => f.group === value) })).filter((g) => g.items.length > 0)
}

const missing = (name: string): FontEntry => ({ name, source: 'system', group: 'Not available', css: '', weight: 400, italic: false, svgFamily: name })

export function FontField({ effect }: { effect: Effect<'text'> }) {
  const patchEffect = useStore((s) => s.patchEffect)
  const uploaded = useFonts((s) => s.uploaded)
  const local = useFonts((s) => s.local)
  const localAccess = useFonts((s) => s.localAccess)
  const status = useFonts((s) => s.status[effect.font])
  const fileInput = useRef<HTMLInputElement>(null)

  const groups = useMemo(() => groupFonts(allFonts({ uploaded, local })), [uploaded, local])
  const known = findFont(effect.font)
  const value = known ?? missing(effect.font)
  const setFont = (name: string) => patchEffect(effect.id, { font: name })

  const upload = async (file: File | undefined) => {
    if (!file) return
    try {
      setFont(await addUploadedFont(file))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not add that font.')
    }
  }

  return (
    <div className="grid gap-1.5">
      <span className="text-xs text-muted-foreground">Font</span>
      <Combobox
        items={groups}
        value={value}
        onValueChange={(f: FontEntry | null) => f && setFont(f.name)}
        itemToStringLabel={(f: FontEntry) => f.name}
        isItemEqualToValue={(a: FontEntry, b: FontEntry) => a.name === b.name}
      >
        <ComboboxInput aria-label="Font" placeholder="Search fonts" className="w-full" />
        <ComboboxContent>
          <ComboboxEmpty>No font matches.</ComboboxEmpty>
          <ComboboxList>
            {(group: { value: string; items: FontEntry[] }) => (
              <ComboboxGroup key={group.value} items={group.items}>
                <ComboboxLabel>{group.value}</ComboboxLabel>
                {group.items.map((f) => (
                  <ComboboxItem key={f.name} value={f}>
                    {f.name}
                  </ComboboxItem>
                ))}
              </ComboboxGroup>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>

      {status === 'loading' && (
        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <LoaderIcon className="size-3 animate-spin" /> Loading the font…
        </p>
      )}
      {(status === 'failed' || !known) && (
        <p className="flex items-start gap-1.5 text-[11px] text-amber-500" data-testid="font-warning">
          <TriangleAlertIcon className="mt-px size-3 shrink-0" />
          <span>{status === 'failed' ? `“${effect.font}” couldn't be loaded, so a fallback font is used.` : `“${effect.font}” isn't available here, so a fallback font is used unless it is installed on this computer.`}</span>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <input
          ref={fileInput}
          type="file"
          hidden
          accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
          data-testid="font-file"
          onChange={(e) => {
            void upload(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <Button variant="outline" size="xs" onClick={() => fileInput.current?.click()}>
          <UploadIcon data-icon="inline-start" /> Upload font
        </Button>
        {localFontsSupported && (
          <Button variant="outline" size="xs" disabled={localAccess === 'loading'} onClick={() => void loadLocalFonts()}>
            {localAccess === 'granted' ? `Refresh installed fonts (${local.length})` : 'Use installed fonts'}
          </Button>
        )}
        {known?.source === 'uploaded' && (
          <Button variant="ghost" size="xs" aria-label={`Remove ${known.name}`} onClick={() => void removeUploadedFont(known.name)}>
            <Trash2Icon data-icon="inline-start" /> Remove
          </Button>
        )}
      </div>
      {localAccess === 'denied' && <p className="text-[11px] text-muted-foreground">Access to installed fonts was blocked. Allow “Fonts” for this site in the browser, then try again.</p>}
      {localAccess === 'unsupported' && <p className="text-[11px] text-muted-foreground">This browser can't list installed fonts. Upload a font file instead; it stays on this device.</p>}
    </div>
  )
}
