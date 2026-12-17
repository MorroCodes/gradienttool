import { cn } from '@/lib/utils'
import { AnimationPanel } from './AnimationPanel'
import { CanvasPanel } from './CanvasPanel'
import { ExportPanel } from './ExportPanel'

function PanelHeading({ children, className }: { children: string; className?: string }) {
  return (
    <header className={cn('flex h-12 shrink-0 items-center px-4', className)}>
      <h2 className="text-sm font-semibold">{children}</h2>
    </header>
  )
}

/** Right-hand panel: canvas settings above the export settings. Hidden from the toolbar when more room is needed. */
export function RightSidebar() {
  return (
    <aside className="flex h-full w-[280px] shrink-0 flex-col border-l bg-sidebar text-sidebar-foreground" data-testid="right-sidebar" aria-label="Canvas and export">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <section aria-label="Canvas" data-testid="canvas-panel">
          <PanelHeading className="border-b">Canvas</PanelHeading>
          <div className="p-4">
            <CanvasPanel />
          </div>
        </section>
        <section aria-label="Animation" data-testid="animation-panel" className="border-t">
          <PanelHeading className="border-b">Animation</PanelHeading>
          <div className="p-4">
            <AnimationPanel />
          </div>
        </section>
        <section aria-label="Export" data-testid="export-sidebar" className="border-t">
          <PanelHeading className="border-b">Export</PanelHeading>
          <div className="p-4">
            <ExportPanel />
          </div>
        </section>
      </div>
    </aside>
  )
}
