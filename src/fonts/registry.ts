import { create } from 'zustand'
import { enabledEffects } from '@/state/effects'
import { sanitizeFontName } from '@/state/normalize'
import type { Settings } from '@/state/types'
import { BUNDLED_FACES, fontUrl } from './bundled'
import { FALLBACK_STACK, fontShorthand, parseFontStyle, quoteFamily } from './style'
import { deleteUploaded, listUploaded, readUploaded, saveUploaded } from './uploaded'

export type FontSource = 'system' | 'bundled' | 'uploaded' | 'local'

export interface FontEntry {
  /** What a document stores. Also the family name the face is registered under, so it can't clash with an installed font. */
  name: string
  source: FontSource
  /** Heading in the font picker. */
  group: string
  css: string
  weight: number
  italic: boolean
  /** Family written to an exported SVG, which can't carry the face itself. */
  svgFamily: string
}

export type FontStatus = 'loading' | 'ready' | 'failed'
export type LocalAccess = 'unsupported' | 'prompt' | 'loading' | 'granted' | 'denied'

const SYSTEM: FontEntry[] = [
  { name: 'Sans-serif', css: FALLBACK_STACK, svg: 'sans-serif' },
  { name: 'Serif', css: 'ui-serif, Georgia, "Times New Roman", serif', svg: 'serif' },
  { name: 'Monospace', css: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace', svg: 'monospace' },
].map((f) => ({ name: f.name, source: 'system', group: 'System', css: f.css, weight: 400, italic: false, svgFamily: f.svg }))

const BUNDLED: FontEntry[] = BUNDLED_FACES.map((f) => ({
  name: f.name,
  source: 'bundled',
  group: f.group,
  css: `${quoteFamily(f.name)}, ${FALLBACK_STACK}`,
  weight: f.weight,
  italic: f.italic === true,
  svgFamily: f.family,
}))

export const BUNDLED_FONTS: readonly FontEntry[] = BUNDLED
export const SYSTEM_FONTS: readonly FontEntry[] = SYSTEM

interface FontsState {
  /** Bumped whenever a face finishes loading or the lists change; the preview re-renders on it. */
  version: number
  status: Record<string, FontStatus>
  uploaded: FontEntry[]
  local: FontEntry[]
  localAccess: LocalAccess
}

export const localFontsSupported = typeof window !== 'undefined' && typeof window.queryLocalFonts === 'function'

export const useFonts = create<FontsState>(() => ({
  version: 0,
  status: {},
  uploaded: [],
  local: [],
  localAccess: localFontsSupported ? 'prompt' : 'unsupported',
}))

const patch = (partial: Partial<FontsState>) => useFonts.setState((s) => ({ ...partial, version: s.version + 1 }))
const setStatus = (name: string, status: FontStatus) => useFonts.setState((s) => ({ status: { ...s.status, [name]: status }, version: s.version + 1 }))

const byName = new Map<string, FontEntry>([...SYSTEM, ...BUNDLED].map((e) => [e.name, e]))
const faces = new Map<string, FontFace>()
const loaders = new Map<string, () => Promise<FontFace>>()
const pending = new Map<string, Promise<void>>()
const localData = new Map<string, FontData>()
let restored: Promise<void> | null = null

export const findFont = (name: string): FontEntry | undefined => byName.get(name)

export const allFonts = (s: Pick<FontsState, 'uploaded' | 'local'>): FontEntry[] => [...SYSTEM, ...BUNDLED, ...s.uploaded, ...s.local]

/** Whether the face can be drawn right now. Names this tool doesn't know are handed to the browser as they are (an installed font works by its name). */
export const isFontReady = (name: string): boolean => {
  const entry = byName.get(name)
  if (!entry || entry.source === 'system') return true
  return useFonts.getState().status[name] === 'ready'
}

/** The CSS `font` shorthand to draw `name` at `px` pixels. */
export const canvasFont = (name: string, px: number): string => {
  const entry = byName.get(name)
  return fontShorthand(entry ?? { css: `${quoteFamily(name)}, ${FALLBACK_STACK}`, weight: 400, italic: false }, px)
}

const GENERIC_BY_GROUP: Record<string, string> = { Serif: 'serif', Script: 'cursive', System: '' }

/** What native SVG text needs: the family, weight and slant, and the generic family to fall back on if the viewer lacks the font. */
export const svgFont = (name: string): { family: string; weight: number; italic: boolean; generic: string } => {
  const entry = byName.get(name)
  if (!entry) return { family: name, weight: 400, italic: false, generic: 'sans-serif' }
  const generic = entry.source === 'system' ? entry.svgFamily : (GENERIC_BY_GROUP[entry.group] ?? 'sans-serif')
  return { family: entry.svgFamily, weight: entry.weight, italic: entry.italic, generic }
}

async function makeFace(entry: FontEntry, source: string | ArrayBuffer): Promise<FontFace> {
  const face = new FontFace(entry.name, source, { weight: String(entry.weight), style: entry.italic ? 'italic' : 'normal', display: 'block' })
  await face.load()
  return face
}

/** Starts loading a face (once) and resolves when it is usable or has failed; never rejects. */
export function ensureFont(name: string): Promise<void> {
  const existing = pending.get(name)
  if (existing) return existing
  const load = loaders.get(name)
  if (!load || typeof document === 'undefined') {
    // Uploaded and installed fonts are registered by `restoreFonts`; a name unknown until it has run is retried afterwards.
    return restored ? restored.then(() => (loaders.has(name) ? ensureFont(name) : undefined)) : Promise.resolve()
  }
  setStatus(name, 'loading')
  const p = load().then(
    (face) => {
      document.fonts.add(face)
      faces.set(name, face)
      setStatus(name, 'ready')
    },
    () => setStatus(name, 'failed'),
  )
  pending.set(name, p)
  return p
}

/** Kicks off loading without waiting; the preview re-renders when the face arrives. */
export const requestFont = (name: string) => {
  if (loaders.has(name) && !pending.has(name)) void ensureFont(name)
}

export const ensureFonts = (names: Iterable<string>): Promise<void> => Promise.all([...new Set(names)].map(ensureFont)).then(() => undefined)

/** The fonts the enabled text effects of a document need. */
export const fontsUsed = (s: Pick<Settings, 'effects'> & { effectsHidden?: boolean }): string[] => [
  ...new Set(enabledEffects(s).flatMap((e) => (e.kind === 'text' && e.text.trim() ? [e.font] : []))),
]

for (const entry of BUNDLED) loaders.set(entry.name, () => makeFace(entry, `url(${fontUrl(BUNDLED_FACES.find((f) => f.name === entry.name)!)})`))

const register = (entry: FontEntry, load: () => Promise<FontFace>) => {
  byName.set(entry.name, entry)
  loaders.set(entry.name, load)
}

/** Picks a name that doesn't shadow a bundled, system or already added font. */
const freeName = (wanted: string): string => {
  if (!byName.has(wanted)) return wanted
  for (let i = 2; ; i++) if (!byName.has(`${wanted} (${i})`)) return `${wanted} (${i})`
}

const uploadedEntry = (name: string): FontEntry => ({ name, source: 'uploaded', group: 'Uploaded', css: `${quoteFamily(name)}, ${FALLBACK_STACK}`, weight: 400, italic: false, svgFamily: name })

const registerUploaded = (name: string): FontEntry => {
  const entry = uploadedEntry(name)
  register(entry, async () => {
    const data = await readUploaded(name)
    if (!data) throw new Error('missing')
    return makeFace(entry, data)
  })
  return entry
}

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
export const MAX_UPLOADED_FONTS = 40

/** Adds a font file (.ttf, .otf, .woff, .woff2) the user picked. It is checked by loading it, then kept in IndexedDB so it survives reloads. */
export async function addUploadedFont(file: File): Promise<string> {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error(`That file is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`)
  if (useFonts.getState().uploaded.length >= MAX_UPLOADED_FONTS) throw new Error('Remove an uploaded font before adding another.')
  const data = await file.arrayBuffer()
  const name = freeName(sanitizeFontName(file.name.replace(/\.[^.]+$/, '').slice(0, 80)) || 'Uploaded font')
  const entry = uploadedEntry(name)
  let face: FontFace
  try {
    face = await makeFace(entry, data.slice(0))
  } catch {
    throw new Error("That file isn't a font the browser can read.")
  }
  await saveUploaded(name, data)
  register(entry, async () => makeFace(entry, data))
  document.fonts.add(face)
  faces.set(name, face)
  pending.set(name, Promise.resolve())
  useFonts.setState((s) => ({ uploaded: [...s.uploaded, entry], status: { ...s.status, [name]: 'ready' }, version: s.version + 1 }))
  return name
}

export async function removeUploadedFont(name: string): Promise<void> {
  await deleteUploaded(name)
  const face = faces.get(name)
  if (face) document.fonts.delete(face)
  faces.delete(name)
  byName.delete(name)
  loaders.delete(name)
  pending.delete(name)
  useFonts.setState((s) => {
    const status = { ...s.status }
    delete status[name]
    return { uploaded: s.uploaded.filter((e) => e.name !== name), status, version: s.version + 1 }
  })
}

/** Lists the fonts installed on this computer. The browser asks the user for permission the first time, so call this from a click. */
export async function loadLocalFonts(): Promise<void> {
  if (!window.queryLocalFonts) return
  useFonts.setState({ localAccess: 'loading' })
  let data: FontData[]
  try {
    data = await window.queryLocalFonts()
  } catch {
    patch({ localAccess: 'denied' })
    return
  }
  for (const old of useFonts.getState().local) {
    byName.delete(old.name)
    loaders.delete(old.name)
  }
  const entries: FontEntry[] = []
  for (const d of [...data].sort((a, b) => a.family.localeCompare(b.family) || a.fullName.localeCompare(b.fullName))) {
    const name = sanitizeFontName(d.fullName)
    if (!name || byName.has(name)) continue
    const { weight, italic } = parseFontStyle(d.style)
    const entry: FontEntry = { name, source: 'local', group: 'This computer', css: `${quoteFamily(name)}, ${FALLBACK_STACK}`, weight, italic, svgFamily: d.family }
    localData.set(name, d)
    register(entry, async () => makeFace(entry, await (await localData.get(name)!.blob()).arrayBuffer()))
    entries.push(entry)
  }
  patch({ local: entries, localAccess: 'granted' })
}

/**
 * Brings back what an earlier visit left: uploaded fonts from IndexedDB and, if the user already
 * allowed it, the installed fonts. Safe to call more than once.
 */
export function restoreFonts(): Promise<void> {
  restored ??= (async () => {
    try {
      const names = await listUploaded()
      if (names.length) patch({ uploaded: names.map(registerUploaded) })
    } catch {
      /* IndexedDB can be unavailable (private mode); uploads just won't persist */
    }
    if (!localFontsSupported) return
    try {
      const permission = await navigator.permissions.query({ name: 'local-fonts' as PermissionName })
      if (permission.state === 'granted') await loadLocalFonts()
      else if (permission.state === 'denied') patch({ localAccess: 'denied' })
    } catch {
      /* the permission name isn't known to this browser */
    }
  })()
  return restored
}
