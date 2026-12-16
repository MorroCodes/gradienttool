import { DicesIcon, DownloadIcon, FileDownIcon, FileUpIcon, GaugeIcon, Link2Icon, Loader2Icon, RotateCcwIcon, WifiOffIcon, XIcon, type LucideIcon } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from '@/components/ui/drawer'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { useInstallPrompt, useOnline } from '@/pwa'
import { PRESETS } from '@/state/defaults'
import { selectQuality, useStore, type QualitySetting } from '@/state/store'
import { useDocumentActions } from '../documentActions'
import { JsonFileInput } from '../JsonFileInput'
import { QUALITY_OPTIONS } from '../options'
import { useMobileNav } from './mobileNav'

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2 border-b px-3 py-3">
      <h3 className="px-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  )
}

function Item({ icon: Icon, label, onClick, testId }: { icon: LucideIcon; label: string; onClick: () => void; testId?: string }) {
  return (
    <button type="button" data-testid={testId} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left text-sm outline-none active:bg-muted focus-visible:ring-2 focus-visible:ring-ring" onClick={onClick}>
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      {label}
    </button>
  )
}

/** The three-dots menu: everything that is not on a tab. Slides in from the right, capped at 75% of the width so the gradient stays visible. */
export function MenuDrawer() {
  const open = useMobileNav((s) => s.menuOpen)
  const dispatch = useMobileNav((s) => s.dispatch)
  const { copyLink, exportJson, importJson, applyPreset, randomise, reset } = useDocumentActions()
  const fileInput = useRef<HTMLInputElement>(null)
  const showHandles = useStore((s) => s.showHandles)
  const setShowHandles = useStore((s) => s.setShowHandles)
  const quality = useStore((s) => s.prefs.quality)
  const effective = useStore(selectQuality)
  const setQuality = useStore((s) => s.setQuality)
  const rerunBenchmark = useStore((s) => s.rerunBenchmark)
  const benchmark = useStore((s) => s.benchmark)
  const backend = useStore((s) => s.backend)
  const online = useOnline()
  const { canInstall, install } = useInstallPrompt()
  const qualityItems = QUALITY_OPTIONS.map((o) => (o.value === 'auto' ? { ...o, label: `Auto (${effective})` } : o))
  const close = () => dispatch({ type: 'setMenu', open: false })
  const closeAfter = (fn: () => void) => () => {
    fn()
    close()
  }

  const changeQuality = (q: QualitySetting) => {
    setQuality(q)
    if (q === 'auto') rerunBenchmark()
  }

  return (
    <Drawer open={open} onOpenChange={(o) => dispatch({ type: 'setMenu', open: o })}>
      <DrawerContent data-testid="menu-drawer">
        <header className="flex shrink-0 items-center justify-between border-b py-1 pr-1.5 pl-4">
          <DrawerTitle>More</DrawerTitle>
          <DrawerClose aria-label="Close menu" className="grid size-10 place-items-center rounded-lg text-muted-foreground outline-none active:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
            <XIcon className="size-5" />
          </DrawerClose>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <Group title="Presets">
            <div className="grid grid-cols-2 gap-2" data-testid="menu-presets">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  className="min-h-11 rounded-lg border bg-card/60 px-2 text-left text-xs font-medium outline-none active:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => applyPreset(p.name)}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <Item icon={DicesIcon} label="Randomise colours" onClick={randomise} testId="menu-randomise" />
          </Group>

          <Group title="Document">
            <Item icon={Link2Icon} label="Copy share link" onClick={closeAfter(() => void copyLink())} testId="menu-share" />
            <Item icon={FileDownIcon} label="Save settings as JSON" onClick={closeAfter(exportJson)} testId="menu-save" />
            <Item icon={FileUpIcon} label="Load settings from JSON" onClick={() => fileInput.current?.click()} testId="menu-load" />
            <Item icon={RotateCcwIcon} label="Reset to default" onClick={closeAfter(reset)} testId="menu-reset" />
            {canInstall && <Item icon={DownloadIcon} label="Install app" onClick={closeAfter(() => void install())} testId="install-app" />}
            <JsonFileInput
              inputRef={fileInput}
              onFile={(f) => {
                void importJson(f)
                close()
              }}
            />
          </Group>

          <Group title="View">
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-2 text-sm">
              Canvas handles
              <Switch aria-label="Show canvas handles" checked={showHandles} onCheckedChange={(v) => setShowHandles(v === true)} />
            </label>
          </Group>

          <Group title="Performance">
            <div className="flex items-center justify-between gap-3 px-2 text-sm">
              <span className="flex items-center gap-2">
                {benchmark === 'running' ? <Loader2Icon className="size-4 animate-spin text-muted-foreground" /> : <GaugeIcon className="size-4 text-muted-foreground" />}
                Preview quality
              </span>
              <Select value={quality} items={qualityItems} onValueChange={(v) => v && changeQuality(v as QualitySetting)}>
                <SelectTrigger aria-label="Preview quality" className="h-10 w-36" data-testid="quality-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {qualityItems.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <p className="px-2 text-[11px] text-muted-foreground">Only affects the preview. Export always renders at full size.</p>
            <Item icon={GaugeIcon} label="Re-run performance test" onClick={rerunBenchmark} testId="menu-benchmark" />
            <div className="flex flex-wrap items-center gap-2 px-2 pt-1">
              <span
                className={cn('rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium tracking-wide uppercase', backend === 'webgpu' ? 'border-emerald-500/40 text-emerald-400' : 'border-amber-500/40 text-amber-400')}
                data-testid="backend-badge"
              >
                {backend === 'unknown' ? '…' : backend === 'webgpu' ? 'WebGPU' : 'WebGL2'}
              </span>
              {!online && (
                <span className="flex items-center gap-1 rounded-full border border-sky-500/40 px-2 py-0.5 font-mono text-[10px] font-medium tracking-wide text-sky-300 uppercase" data-testid="offline-badge">
                  <WifiOffIcon className="size-3" /> Offline
                </span>
              )}
            </div>
          </Group>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
