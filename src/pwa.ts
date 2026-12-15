import { useSyncExternalStore } from 'react'
import { registerSW } from 'virtual:pwa-register'
import { toast } from 'sonner'

const UPDATE_CHECK_MS = 60 * 60 * 1000

/**
 * Registers the service worker (production only; in dev it would serve stale modules).
 *
 * The first successful install precaches the whole app, after which it works offline.
 * Later versions are downloaded in the background and wait: nothing changes under the user until
 * they press Reload in the toast, so an update can never interrupt an edit.
 */
export function registerPwa(): void {
  if (!import.meta.env.PROD) return

  const applyUpdate = registerSW({
    immediate: true,
    onOfflineReady() {
      toast.success('Ready to work offline', { description: 'The whole app is saved on this device.' })
    },
    onNeedRefresh() {
      toast('A new version is available', {
        description: 'Reload to update. Your work is saved automatically.',
        duration: Infinity,
        action: { label: 'Reload', onClick: () => void applyUpdate(true) },
      })
    },
    onRegisteredSW(_url, registration) {
      // Tabs can stay open for days; look for updates now and then (only possible online).
      if (registration) setInterval(() => navigator.onLine && void registration.update(), UPDATE_CHECK_MS)
    },
    onRegisterError(error) {
      console.warn('[pwa] service worker registration failed', error)
    },
  })
}

// --- install prompt (Chromium only; Safari installs via Share > Add to Home Screen) ----------------

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
const installListeners = new Set<() => void>()
const notifyInstall = () => installListeners.forEach((l) => l())

if (typeof window !== 'undefined') {
  // This fires once, early; capture it at import time so the UI can offer an install later.
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferredPrompt = e as BeforeInstallPromptEvent
    notifyInstall()
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    notifyInstall()
  })
}

const subscribeInstall = (cb: () => void) => {
  installListeners.add(cb)
  return () => void installListeners.delete(cb)
}

/** Whether the browser is currently offering to install the app, and a function to start that. */
export function useInstallPrompt(): { canInstall: boolean; install: () => Promise<void> } {
  const canInstall = useSyncExternalStore(
    subscribeInstall,
    () => deferredPrompt !== null,
    () => false,
  )
  const install = async () => {
    const prompt = deferredPrompt
    if (!prompt) return
    deferredPrompt = null
    notifyInstall()
    await prompt.prompt()
    await prompt.userChoice
  }
  return { canInstall, install }
}

// --- online status -------------------------------------------------------------------------

const subscribeOnline = (cb: () => void) => {
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  return () => {
    window.removeEventListener('online', cb)
    window.removeEventListener('offline', cb)
  }
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  )
}
