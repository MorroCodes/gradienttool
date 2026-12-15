import { AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import type { ReactNode } from 'react'

export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <AccordionItem value={id} data-testid={`section-${id}`}>
      <div className="flex items-center gap-2 px-4">
        <AccordionTrigger className="flex-1 items-center py-3">{title}</AccordionTrigger>
      </div>
      <AccordionContent className="px-4 pb-4">{children}</AccordionContent>
    </AccordionItem>
  )
}
