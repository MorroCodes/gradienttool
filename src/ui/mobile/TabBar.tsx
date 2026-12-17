import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useStore } from '@/state/store'
import { SECTION_ICONS } from '../sectionIcons'
import { useMobileNav, TABS, type Tab } from './mobileNav'
import { tabSummaries } from './tabSummaries'

const TAB_META: Record<Tab, { label: string; icon: LucideIcon }> = {
  colors: { label: 'Colors', icon: SECTION_ICONS.colors },
  effects: { label: 'Effects', icon: SECTION_ICONS.effects },
  timeline: { label: 'Timeline', icon: SECTION_ICONS.timeline },
  canvas: { label: 'Canvas', icon: SECTION_ICONS.canvas },
  export: { label: 'Export', icon: SECTION_ICONS.export },
}

/** Always-visible navigation: one button per editing area, with a small mono summary of its state. */
export function TabBar({ orientation }: { orientation: 'horizontal' | 'vertical' }) {
  const tab = useMobileNav((s) => s.tab)
  const snap = useMobileNav((s) => s.snap)
  const dispatch = useMobileNav((s) => s.dispatch)
  const settings = useStore((s) => s.settings)
  const exportPrefs = useStore((s) => s.prefs.exportPrefs)
  const summaries = tabSummaries(settings, exportPrefs)
  const vertical = orientation === 'vertical'

  return (
    <nav
      role="tablist"
      aria-label="Editor sections"
      aria-orientation={orientation}
      data-testid="tab-bar"
      className={cn(
        'shrink-0 border-sidebar-border bg-sidebar text-sidebar-foreground',
        vertical ? 'flex w-16 flex-col justify-center border-l' : 'grid grid-cols-5 border-t pb-[env(safe-area-inset-bottom)]',
      )}
    >
      {TABS.map((t) => {
        const { label, icon: Icon } = TAB_META[t]
        const active = tab === t && snap !== 'closed'
        return (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={label}
            data-testid={`tab-${t}`}
            className={cn(
              'flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1.5 outline-none transition-colors focus-visible:bg-muted/60',
              active ? 'text-foreground' : 'text-muted-foreground active:bg-muted/40',
            )}
            onClick={() => dispatch({ type: 'openTab', tab: t })}
          >
            <span className={cn('grid h-6 w-10 place-items-center rounded-full transition-colors', active && 'bg-primary/15 text-primary')}>
              <Icon className="size-[18px]" />
            </span>
            <span className="text-[11px] leading-none font-medium">{label}</span>
            <span className="w-full truncate text-center font-mono text-[9px] leading-none text-muted-foreground" data-testid={`tab-summary-${t}`}>
              {summaries[t]}
            </span>
          </button>
        )
      })}
    </nav>
  )
}
