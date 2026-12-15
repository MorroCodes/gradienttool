import type { ComponentType } from 'react'
import { FaAndroid, FaApple, FaFacebook, FaInstagram, FaLinkedin, FaPinterest, FaXTwitter, FaYoutube } from 'react-icons/fa6'
import { MonitorIcon, RectangleHorizontalIcon, RectangleVerticalIcon, SmartphoneIcon, SquareIcon } from 'lucide-react'

export type PresetIcon = ComponentType<{ className?: string }>

export interface SizePreset {
  id: string
  label: string
  width: number
  height: number
  icon: PresetIcon
}

export interface SizeGroup {
  id: string
  label: string
  presets: SizePreset[]
}

const p = (id: string, label: string, width: number, height: number, icon: PresetIcon): SizePreset => ({ id, label, width, height, icon })

/** Common export sizes. Social sizes follow each platform's recommended upload dimensions. */
export const SIZE_GROUPS: SizeGroup[] = [
  {
    id: 'linkedin',
    label: 'LinkedIn',
    presets: [
      p('li-post', 'Post', 1200, 627, FaLinkedin),
      p('li-square', 'Post · Square', 1080, 1080, FaLinkedin),
      p('li-portrait', 'Post · Portrait', 1080, 1350, FaLinkedin),
      p('li-banner', 'Profile banner', 1584, 396, FaLinkedin),
      p('li-company', 'Company cover', 1128, 191, FaLinkedin),
    ],
  },
  {
    id: 'instagram',
    label: 'Instagram',
    presets: [
      p('ig-story', 'Story / Reel', 1080, 1920, FaInstagram),
      p('ig-square', 'Post · Square', 1080, 1080, FaInstagram),
      p('ig-portrait', 'Post · Portrait 4:5', 1080, 1350, FaInstagram),
      p('ig-landscape', 'Post · Landscape', 1080, 566, FaInstagram),
      p('ig-profile', 'Profile photo', 320, 320, FaInstagram),
    ],
  },
  {
    id: 'facebook',
    label: 'Facebook',
    presets: [
      p('fb-post', 'Post / Link image', 1200, 630, FaFacebook),
      p('fb-square', 'Post · Square', 1080, 1080, FaFacebook),
      p('fb-story', 'Story', 1080, 1920, FaFacebook),
      p('fb-cover', 'Cover photo', 820, 312, FaFacebook),
      p('fb-event', 'Event cover', 1920, 1005, FaFacebook),
    ],
  },
  {
    id: 'x',
    label: 'X',
    presets: [p('x-post', 'Post', 1600, 900, FaXTwitter), p('x-header', 'Profile header', 1500, 500, FaXTwitter)],
  },
  {
    id: 'youtube',
    label: 'YouTube',
    presets: [p('yt-thumb', 'Thumbnail', 1280, 720, FaYoutube), p('yt-banner', 'Channel banner', 2560, 1440, FaYoutube)],
  },
  {
    id: 'pinterest',
    label: 'Pinterest',
    presets: [p('pin', 'Pin', 1000, 1500, FaPinterest)],
  },
  {
    id: 'mobile',
    label: 'Phone wallpaper',
    presets: [
      p('iphone-16-pro-max', 'iPhone 16 Pro Max', 1320, 2868, FaApple),
      p('iphone-16-pro', 'iPhone 16 Pro', 1206, 2622, FaApple),
      p('iphone-plus', 'iPhone Plus / Pro Max', 1290, 2796, FaApple),
      p('iphone', 'iPhone 15 / 16', 1179, 2556, FaApple),
      p('android-qhd', 'Android · QHD+', 1440, 3120, FaAndroid),
      p('android-fhd', 'Android · Full HD+', 1080, 2400, FaAndroid),
      p('phone-916', 'Phone · 9:16', 1080, 1920, SmartphoneIcon),
    ],
  },
  {
    id: 'desktop',
    label: 'Desktop wallpaper',
    presets: [
      p('desk-fhd', 'Full HD', 1920, 1080, MonitorIcon),
      p('desk-qhd', 'QHD', 2560, 1440, MonitorIcon),
      p('desk-4k', '4K', 3840, 2160, MonitorIcon),
      p('desk-ultrawide', 'Ultrawide', 3440, 1440, MonitorIcon),
    ],
  },
  {
    id: 'general',
    label: 'General',
    presets: [
      p('gen-square', 'Square 1:1', 1080, 1080, SquareIcon),
      p('gen-portrait', 'Portrait 4:5', 1080, 1350, RectangleVerticalIcon),
      p('gen-tall', 'Tall 9:16', 1080, 1920, RectangleVerticalIcon),
      p('gen-1610', 'Landscape 16:10', 1600, 1000, RectangleHorizontalIcon),
      p('gen-32', 'Landscape 3:2', 1800, 1200, RectangleHorizontalIcon),
      p('gen-169', 'Landscape 16:9', 1920, 1080, RectangleHorizontalIcon),
      p('gen-banner', 'Banner 3:1', 1500, 500, RectangleHorizontalIcon),
    ],
  },
]

export const ALL_PRESETS: SizePreset[] = SIZE_GROUPS.flatMap((g) => g.presets)

export const findPresetById = (id: string | null | undefined): SizePreset | undefined => ALL_PRESETS.find((x) => x.id === id)

/**
 * Preset to show for the current canvas size. Several presets share dimensions (an Instagram and a
 * Facebook story are both 1080×1920), so the one the user picked wins if it still matches.
 */
export function matchPreset(width: number, height: number, preferredId?: string | null): SizePreset | undefined {
  const preferred = findPresetById(preferredId)
  if (preferred && preferred.width === width && preferred.height === height) return preferred
  return ALL_PRESETS.find((x) => x.width === width && x.height === height)
}
