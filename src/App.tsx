import { useAdaptiveInteraction } from '@/hooks/useAdaptiveInteraction'
import { useAppShortcuts } from '@/hooks/useAppShortcuts'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Sidebar } from '@/ui/Sidebar'
import { Workspace } from '@/ui/Workspace'

export default function App() {
  useAppShortcuts()
  useAdaptiveInteraction()

  return (
    <TooltipProvider>
      <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground">
        <Sidebar />
        <Workspace />
      </div>
      <Toaster theme="dark" position="bottom-center" />
    </TooltipProvider>
  )
}
