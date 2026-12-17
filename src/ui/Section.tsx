import { AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export function Section({ id, title, icon: Icon, children }: { id: string; title: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <AccordionItem value={id} data-testid={`section-${id}`}>
      <div className="flex items-center gap-2 px-4">
        <AccordionTrigger className="flex-1 items-center py-3">
          <span className="flex items-center gap-2">
            <Icon className="size-4 shrink-0 text-muted-foreground" />
            {title}
          </span>
        </AccordionTrigger>
      </div>
      <AccordionContent className="px-4 pb-4">{children}</AccordionContent>
    </AccordionItem>
  )
}
