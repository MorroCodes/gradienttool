import { ArrowLeftIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useMobileNav } from './mobileNav'

/** Title of a tab's overview. */
export function SheetTitle({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 px-4 pt-1 pb-2">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold">{title}</h2>
        {hint && <p className="truncate text-[11px] text-muted-foreground">{hint}</p>}
      </div>
      {action}
    </div>
  )
}

/** Top of a detail pane: back arrow, the item's name, and its actions. */
export function PaneHeader({ title, icon, actions, className }: { title: ReactNode; icon?: ReactNode; actions?: ReactNode; className?: string }) {
  const dispatch = useMobileNav((s) => s.dispatch)
  return (
    <header className={cn('flex shrink-0 items-center gap-1 border-b px-1.5 py-1', className)} data-testid="pane-header">
      <Button variant="ghost" size="icon" className="size-10 shrink-0" aria-label="Back" data-testid="pane-back" autoFocus onClick={() => dispatch({ type: 'back' })}>
        <ArrowLeftIcon />
      </Button>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {icon}
        <h2 className="truncate text-sm font-semibold">{title}</h2>
      </div>
      {actions}
    </header>
  )
}

/** Scrollable body of a detail pane. */
export function PaneBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-6', className)}>{children}</div>
}
