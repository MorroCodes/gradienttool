/** Pure helpers for turning font names into CSS. No DOM, so they are unit-tested in node. */

export interface FaceStyle {
  weight: number
  italic: boolean
}

const WEIGHTS: [RegExp, number][] = [
  [/thin|hairline/, 100],
  [/extra\s*-?light|ultra\s*-?light/, 200],
  [/semi\s*-?bold|demi\s*-?bold/, 600],
  [/extra\s*-?bold|ultra\s*-?bold/, 800],
  [/black|heavy/, 900],
  [/light/, 300],
  [/medium/, 500],
  [/bold/, 700],
]

/** Reads a style name such as "Bold Italic" or "Semibold" (what `queryLocalFonts` reports) into CSS weight and slant. */
export function parseFontStyle(style: string): FaceStyle {
  const s = style.toLowerCase()
  return { weight: WEIGHTS.find(([re]) => re.test(s))?.[1] ?? 400, italic: /italic|oblique/.test(s) }
}

export const quoteFamily = (name: string) => `"${name.replace(/["\\]/g, '\\$&')}"`

/** What the browser falls back to when a face is missing or still loading. */
export const FALLBACK_STACK = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

export interface CssFont extends FaceStyle {
  /** Family list as used in a CSS `font` shorthand, ending in generic fallbacks. */
  css: string
}

/** The CSS `font` shorthand for a face at `px` pixels. */
export const fontShorthand = (font: CssFont, px: number) => `${font.italic ? 'italic ' : ''}${font.weight} ${px}px ${font.css}`
