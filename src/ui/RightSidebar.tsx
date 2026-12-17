import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'
import { AnimationPanel } from './AnimationPanel'
import { CanvasPanel } from './CanvasPanel'
import { ExportPanel } from './ExportPanel'
import { SECTION_ICONS, type SectionId } from './sectionIcons'

function PanelHeading({ section, children, className }: { section: SectionId; children: string; className?: string }) {
  const Icon = SECTION_ICONS[section]
  return (
    <header className={cn('flex h-12 shrink-0 items-center px-4', className)}>
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        {children}
      </h2>
    </header>
  )
}

/** Right-hand panel: canvas settings above the export settings. Hidden from the toolbar when more room is needed. */
export function RightSidebar() {
  return (
    <aside className="flex h-full w-[280px] shrink-0 flex-col border-l bg-sidebar text-sidebar-foreground" data-testid="right-sidebar" aria-label="Canvas and export">
      <ScrollArea className="min-h-0 flex-1">
        <section aria-label="Canvas" data-testid="canvas-panel">
          <PanelHeading section="canvas" className="border-b">Canvas</PanelHeading>
          <div className="p-4">
            <CanvasPanel />
          </div>
        </section>
        <section aria-label="Animation" data-testid="animation-panel" className="border-t">
          <PanelHeading section="timeline" className="border-b">Animation</PanelHeading>
          <div className="p-4">
            <AnimationPanel />
          </div>
        </section>
        <section aria-label="Export" data-testid="export-sidebar" className="border-t">
          <PanelHeading section="export" className="border-b">Export</PanelHeading>
          <div className="p-4">
            <ExportPanel />
          </div>
        </section>
      </ScrollArea>
    </aside>
  )
}
