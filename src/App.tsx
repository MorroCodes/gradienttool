import { useAdaptiveInteraction } from '@/hooks/useAdaptiveInteraction'
import { useAppShortcuts } from '@/hooks/useAppShortcuts'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useEffect } from 'react'
import { registerPwa } from '@/pwa'
import { useStore } from '@/state/store'
import { RightSidebar } from '@/ui/RightSidebar'
import { Sidebar } from '@/ui/Sidebar'
import { Workspace } from '@/ui/Workspace'

export default function App() {
  useAppShortcuts()
  useAdaptiveInteraction()
  const showRight = useStore((s) => s.showRightPanel)
  // After mount, so the toasts have a Toaster to appear in.
  useEffect(registerPwa, [])

  return (
    <TooltipProvider>
      <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground">
        <Sidebar />
        <Workspace />
        {showRight && <RightSidebar />}
      </div>
      <Toaster theme="dark" position="bottom-center" />
    </TooltipProvider>
  )
}
