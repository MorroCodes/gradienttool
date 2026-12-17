import { SparklesIcon } from 'lucide-react'
import { useState } from 'react'
import { Accordion } from '@/components/ui/accordion'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ColorsPanel } from './ColorsPanel'
import { EffectsPanel } from './EffectsPanel'
import { Section } from './Section'
import { SECTION_ICONS } from './sectionIcons'

export function Sidebar() {
  const [open, setOpen] = useState<string[]>(['colors'])

  return (
    <aside className="flex h-full w-[340px] shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground" data-testid="sidebar">
      <header className="flex items-center gap-2 border-b px-4 py-3">
        <span className="grid size-7 place-items-center rounded-lg bg-linear-to-br from-red-500 via-blue-500 to-yellow-400 text-white">
          <SparklesIcon className="size-4" />
        </span>
        <div className="leading-tight">
          <h1 className="text-sm font-semibold">Gradient Tool</h1>
          <p className="font-mono text-[10px] tracking-tight text-muted-foreground">Glowy gradients, WebGPU powered</p>
        </div>
      </header>

      <ScrollArea className="min-h-0 flex-1">
        <Accordion multiple value={open} onValueChange={setOpen}>
          <Section id="colors" title="Colors" icon={SECTION_ICONS.colors}>
            <ColorsPanel />
          </Section>
          <EffectsPanel />
        </Accordion>
      </ScrollArea>
    </aside>
  )
}
