import {
  ChevronDownIcon,
  DicesIcon,
  FileDownIcon,
  FileUpIcon,
  GaugeIcon,
  Link2Icon,
  Loader2Icon,
  DownloadIcon,
  PanelRightIcon,
  WifiOffIcon,
  RedoIcon,
  RotateCcwIcon,
  ScanEyeIcon,
  UndoIcon,
} from 'lucide-react'
import { useRef } from 'react'
import { toast } from 'sonner'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { downloadBlob } from '@/export/encode'
import { cn } from '@/lib/utils'
import { createDefaultSettings, PRESETS } from '@/state/defaults'
import { normalizeSettings } from '@/state/normalize'
import { randomizeComposition } from '@/state/randomize'
import { encodeShare, selectQuality, useStore, type QualitySetting } from '@/state/store'
import { useInstallPrompt, useOnline } from '@/pwa'
import { QUALITY_OPTIONS } from './options'

export function Toolbar() {
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)
  const undo = useStore((s) => s.undo)
  const redo = useStore((s) => s.redo)
  const replaceSettings = useStore((s) => s.replaceSettings)
  const patchRoot = useStore((s) => s.patchRoot)
  const showHandles = useStore((s) => s.showHandles)
  const setShowHandles = useStore((s) => s.setShowHandles)
  const showRightPanel = useStore((s) => s.showRightPanel)
  const setShowRightPanel = useStore((s) => s.setShowRightPanel)
  const quality = useStore((s) => s.prefs.quality)
  const effective = useStore(selectQuality)
  const setQuality = useStore((s) => s.setQuality)
  const rerunBenchmark = useStore((s) => s.rerunBenchmark)
  const benchmark = useStore((s) => s.benchmark)
  const backend = useStore((s) => s.backend)
  const qualityItems = QUALITY_OPTIONS.map((o) => (o.value === 'auto' ? { ...o, label: `Auto (${effective})` } : o))
  const fileInput = useRef<HTMLInputElement>(null)
  const online = useOnline()
  const { canInstall, install } = useInstallPrompt()

  const copyLink = async () => {
    const url = `${location.origin}${location.pathname}#s=${encodeShare(useStore.getState().settings)}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Share link copied')
    } catch {
      toast.error('Could not access the clipboard', { description: url.slice(0, 120) })
    }
  }

  const exportJson = () => {
    const json = JSON.stringify(useStore.getState().settings, null, 2)
    downloadBlob(new Blob([json], { type: 'application/json' }), 'gradient-settings.json')
  }

  const importJson = async (file: File) => {
    try {
      replaceSettings(normalizeSettings(JSON.parse(await file.text())))
      toast.success(`Loaded ${file.name}`)
    } catch {
      toast.error('That file is not valid gradient settings')
    }
  }

  const changeQuality = (q: QualitySetting) => {
    setQuality(q)
    if (q === 'auto') rerunBenchmark()
  }

  return (
    <div className="flex h-12 shrink-0 items-center gap-1 border-b bg-neutral-900/80 px-3" data-testid="toolbar">
      <Button variant="ghost" size="icon-sm" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
        <UndoIcon />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo}>
        <RedoIcon />
      </Button>

      <div className="mx-1 h-5 w-px bg-border" />

      <DropdownMenu>
        <DropdownMenuTrigger className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))} data-testid="presets">
          Presets <ChevronDownIcon className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {PRESETS.map((p) => (
            <DropdownMenuItem key={p.name} onClick={() => replaceSettings({ ...p.build(), width: useStore.getState().settings.width, height: useStore.getState().settings.height })}>
              {p.name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <Button
        variant="ghost"
        size="sm"
        title="New random palette and composition"
        onClick={() => patchRoot(randomizeComposition(useStore.getState().settings, Math.floor(Math.random() * 1e9)), 'randomize')}
      >
        <DicesIcon data-icon="inline-start" /> Randomise
      </Button>

      <DropdownMenu>
        <DropdownMenuTrigger className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))} data-testid="file-menu">
          Document <ChevronDownIcon className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onClick={copyLink}>
            <Link2Icon /> Copy share link
          </DropdownMenuItem>
          <DropdownMenuItem onClick={exportJson}>
            <FileDownIcon /> Save settings as JSON
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => fileInput.current?.click()}>
            <FileUpIcon /> Load settings from JSON
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => replaceSettings(createDefaultSettings())}>
            <RotateCcwIcon /> Reset to default
          </DropdownMenuItem>
          {canInstall && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => void install()} data-testid="install-app">
                <DownloadIcon /> Install app
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void importJson(f)
          e.target.value = ''
        }}
      />

      <div className="ml-auto flex items-center gap-2">
        <Button
          variant={showHandles ? 'secondary' : 'ghost'}
          size="icon-sm"
          aria-label="Toggle canvas handles"
          aria-pressed={showHandles}
          title="Show or hide the handles on the canvas: colour handles and the corners for resizing"
          onClick={() => setShowHandles(!showHandles)}
        >
          <ScanEyeIcon />
        </Button>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground" title="Preview resolution. Export always renders at full size.">
          {benchmark === 'running' ? <Loader2Icon className="size-3.5 animate-spin" /> : <GaugeIcon className="size-3.5" />}
          <Select value={quality} items={qualityItems} onValueChange={(v) => v && changeQuality(v as QualitySetting)}>
            <SelectTrigger size="sm" aria-label="Preview quality" className="w-36 text-xs" data-testid="quality-select">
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
        {!online && (
          <span
            className="flex items-center gap-1 rounded-full border border-sky-500/40 px-2 py-0.5 font-mono text-[10px] font-medium tracking-wide text-sky-300 uppercase"
            title="You are offline. Everything still works; the app and your work are stored on this device."
            data-testid="offline-badge"
          >
            <WifiOffIcon className="size-3" /> Offline
          </span>
        )}
        <span
          className={cn('rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium tracking-wide uppercase', backend === 'webgpu' ? 'border-emerald-500/40 text-emerald-400' : 'border-amber-500/40 text-amber-400')}
          title={backend === 'webgpu' ? 'Rendering with WebGPU' : 'WebGPU is unavailable, using the WebGL2 fallback'}
          data-testid="backend-badge"
        >
          {backend === 'unknown' ? '…' : backend === 'webgpu' ? 'WebGPU' : 'WebGL2'}
        </span>
        <Button
          variant={showRightPanel ? 'secondary' : 'ghost'}
          size="icon-sm"
          aria-label="Toggle canvas and export panel"
          aria-pressed={showRightPanel}
          title="Show or hide the canvas and export panel"
          onClick={() => setShowRightPanel(!showRightPanel)}
        >
          <PanelRightIcon />
        </Button>
      </div>
    </div>
  )
}
