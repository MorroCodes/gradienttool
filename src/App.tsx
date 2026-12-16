import { lazy, Suspense, useEffect } from 'react'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useAdaptiveInteraction } from '@/hooks/useAdaptiveInteraction'
import { useAppShortcuts } from '@/hooks/useAppShortcuts'
import { useLayoutMode } from '@/hooks/useLayoutMode'
import { registerPwa } from '@/pwa'
import { useStore } from '@/state/store'
import { RightSidebar } from '@/ui/RightSidebar'
import { Sidebar } from '@/ui/Sidebar'
import { Toolbar } from '@/ui/Toolbar'
import { Workspace } from '@/ui/Workspace'

// Desktop visitors never download the phone layout.
const MobileApp = lazy(() => import('@/ui/mobile/MobileApp'))

function DesktopApp() {
  const showRight = useStore((s) => s.showRightPanel)
  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground">
      <Sidebar />
      <Workspace header={<Toolbar />} />
      {showRight && <RightSidebar />}
    </div>
  )
}

/** Toasts sit above the tab bar on phones. */
const MOBILE_TOAST_OFFSET = { bottom: 'calc(env(safe-area-inset-bottom) + 84px)' }

export default function App() {
  useAppShortcuts()
  useAdaptiveInteraction()
  const mode = useLayoutMode()
  // After mount, so the toasts have a Toaster to appear in.
  useEffect(registerPwa, [])

  return (
    <TooltipProvider>
      {mode === 'desktop' ? (
        <DesktopApp />
      ) : (
        <Suspense fallback={<div className="h-dvh w-screen bg-background" />}>
          <MobileApp mode={mode} />
        </Suspense>
      )}
      <Toaster theme="dark" position="bottom-center" offset={mode === 'desktop' ? undefined : MOBILE_TOAST_OFFSET} mobileOffset={mode === 'desktop' ? undefined : MOBILE_TOAST_OFFSET} />
    </TooltipProvider>
  )
}
