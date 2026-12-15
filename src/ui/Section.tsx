import { AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Checkbox } from '@/components/ui/checkbox'
import { useStore } from '@/state/store'
import type { EffectKey } from '@/state/types'
import type { ReactNode } from 'react'

interface Props {
  id: string
  title: string
  /** Effects expose an enable checkbox in their header. */
  effect?: EffectKey
  onEnable?: () => void
  children: ReactNode
}

export function Section({ id, title, effect, onEnable, children }: Props) {
  const enabled = useStore((s) => (effect ? (s.settings[effect] as { enabled: boolean }).enabled : true))
  const patch = useStore((s) => s.patchSection)

  return (
    <AccordionItem value={id} data-testid={`section-${id}`}>
      <div className="flex items-center gap-2 px-4">
        {effect && (
          <Checkbox
            aria-label={`Enable ${title}`}
            checked={enabled}
            onCheckedChange={(v) => {
              patch(effect, { enabled: v === true } as never)
              if (v === true) onEnable?.()
            }}
          />
        )}
        <AccordionTrigger className="flex-1 items-center py-3">{title}</AccordionTrigger>
      </div>
      <AccordionContent className="px-4 pb-4">
        <div className={effect && !enabled ? 'opacity-50' : undefined}>{children}</div>
      </AccordionContent>
    </AccordionItem>
  )
}
