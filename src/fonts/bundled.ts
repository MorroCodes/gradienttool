import manifest from './bundled.json'

export interface BundledFace {
  /** What a document stores, and what the font picker shows. */
  name: string
  /** Fontshare's id for the family, used to find the file. */
  slug: string
  family: string
  weight: number
  italic?: boolean
  group: string
}

export const BUNDLED_FACES: readonly BundledFace[] = manifest

/** Must match `fileName` in scripts/fonts/fetch.mjs. */
export const fontFileName = (f: Pick<BundledFace, 'slug' | 'weight' | 'italic'>) => `${f.slug}-${f.weight}${f.italic ? 'i' : ''}.woff2`

export const fontUrl = (f: BundledFace) => `${import.meta.env.BASE_URL}fonts/${fontFileName(f)}`
