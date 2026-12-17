import { PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { buttonVariants } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { EFFECT_DESCRIPTIONS, EFFECT_LABELS } from '@/state/effects'
import { useStore } from '@/state/store'
import { EFFECT_TYPES } from '@/state/types'
import { EFFECT_ICONS } from './effectIcons'

/** Desktop "Add effect": a modal with every effect kind (icon and name). Picking one appends it to the stack. */
export function AddEffectDialog() {
  const addEffect = useStore((s) => s.addEffect)
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))} data-testid="add-effect">
        <PlusIcon /> Add effect
      </DialogTrigger>
      <DialogContent data-testid="add-effect-dialog">
        <DialogHeader>
          <DialogTitle>Add effect</DialogTitle>
          <DialogDescription>Effects are applied from top to bottom. Add the same one more than once if you like.</DialogDescription>
        </DialogHeader>
        {/* The list scrolls on short windows; the bar sits in the dialog's padding (-mr-3 / pr-3) so the grid doesn't shift. */}
        <ScrollArea className="-mr-3" contentClassName="pr-3" viewportProps={{ className: 'max-h-[calc(100dvh-12rem)]' }}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="add-effect-kinds">
            {EFFECT_TYPES.map((type) => {
              const Icon = EFFECT_ICONS[type]
              return (
                <button
                  key={type}
                  type="button"
                  data-effect-kind={type}
                  className="flex flex-col items-start gap-2.5 rounded-xl border bg-card/60 p-3 text-left outline-none transition-colors hover:border-ring/40 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    addEffect(type)
                    setOpen(false)
                  }}
                >
                  <Icon className="size-5 text-muted-foreground" />
                  <span className="flex flex-col gap-1">
                    <span className="text-sm font-medium">{EFFECT_LABELS[type]}</span>
                    <span className="font-mono text-[10px] leading-snug text-muted-foreground">{EFFECT_DESCRIPTIONS[type]}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}
