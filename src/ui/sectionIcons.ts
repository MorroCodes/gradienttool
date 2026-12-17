import { ClockIcon, DownloadIcon, FrameIcon, PaletteIcon, SparklesIcon, type LucideIcon } from 'lucide-react'

export type SectionId = 'colors' | 'effects' | 'timeline' | 'canvas' | 'export'

/**
 * One icon per editing area, shared by the phone's tab bar and the desktop section titles.
 * The desktop Animation section uses `timeline`.
 */
export const SECTION_ICONS: Record<SectionId, LucideIcon> = {
  colors: PaletteIcon,
  effects: SparklesIcon,
  timeline: ClockIcon,
  canvas: FrameIcon,
  export: DownloadIcon,
}
