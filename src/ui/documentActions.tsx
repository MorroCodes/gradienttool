import { toast } from 'sonner'
import { downloadBlob } from '@/export/encode'
import { createDefaultSettings, PRESETS } from '@/state/defaults'
import { normalizeSettings } from '@/state/normalize'
import { randomizeComposition } from '@/state/randomize'
import { encodeShare, useStore } from '@/state/store'

/** Whole-document actions shared by the desktop toolbar and the mobile menu. */
export function useDocumentActions() {
  const replaceSettings = useStore((s) => s.replaceSettings)
  const patchRoot = useStore((s) => s.patchRoot)

  const copyLink = async () => {
    let url: string
    try {
      url = `${location.origin}${location.pathname}#s=${encodeShare(useStore.getState().settings)}`
    } catch {
      toast.error('This document is too large for a share link', { description: 'Save it as a JSON file instead.' })
      return
    }
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Share link copied')
    } catch {
      toast.error('Could not access the clipboard', { description: url.slice(0, 120) })
    }
  }

  const exportJson = () => {
    const json = JSON.stringify(useStore.getState().settings, null, 2)
    downloadBlob(new Blob([json], { type: 'application/json' }), 'gradient-settings.json')
  }

  const importJson = async (file: File) => {
    try {
      replaceSettings(normalizeSettings(JSON.parse(await file.text())))
      toast.success(`Loaded ${file.name}`)
    } catch {
      toast.error('That file is not valid gradient settings')
    }
  }

  /** A preset replaces everything except the canvas size. */
  const applyPreset = (name: string) => {
    const preset = PRESETS.find((p) => p.name === name)
    if (!preset) return
    const { width, height } = useStore.getState().settings
    replaceSettings({ ...preset.build(), width, height })
  }

  const randomise = () => patchRoot(randomizeComposition(useStore.getState().settings, Math.floor(Math.random() * 1e9)), 'randomize')

  const reset = () => replaceSettings(createDefaultSettings())

  return { copyLink, exportJson, importJson, applyPreset, randomise, reset }
}
