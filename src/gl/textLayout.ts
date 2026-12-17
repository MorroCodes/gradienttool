import type { TextAlign } from '@/state/types'

/** Pure maths for placing a block of text on the artboard. Everything is in render pixels, y down. */

export interface BlockInput {
  /** Width of each line, not counting the letter spacing that follows its last letter. */
  widths: number[]
  /** Font-wide ascent and descent: together they are the height of one line's content area. */
  ascent: number
  descent: number
  fontPx: number
  /** Multiple of the font size between baselines. */
  lineHeight: number
  align: TextAlign
  /** The anchor: `x` is the left edge, middle or right edge depending on `align`; the block is centred vertically on `y`. */
  x: number
  y: number
}

export interface TextBlock {
  /** Left edge and baseline of each line. */
  lines: { left: number; baseline: number }[]
  box: { left: number; top: number; right: number; bottom: number }
}

export function layoutBlock(i: BlockInput): TextBlock {
  const n = Math.max(i.widths.length, 1)
  const step = i.fontPx * i.lineHeight
  const top = i.y - (n * step) / 2
  // The content area is centred in the line, as CSS does with half-leading.
  const firstBaseline = top + (step - (i.ascent + i.descent)) / 2 + i.ascent
  const lines = i.widths.map((w, k) => ({
    left: i.align === 'left' ? i.x : i.align === 'center' ? i.x - w / 2 : i.x - w,
    baseline: firstBaseline + k * step,
  }))
  const left = Math.min(...lines.map((l) => l.left), i.x)
  const right = Math.max(...lines.map((l, k) => l.left + i.widths[k]), i.x)
  return { lines, box: { left, top, right, bottom: top + n * step } }
}

export interface Window {
  x: number
  y: number
  w: number
  h: number
}

/**
 * The part of the artboard that has to be drawn: the block plus room for glyphs that overhang their
 * advance (italics, swashes, tight line height), cut to the frame. Whole pixels, so the bitmap lines up
 * with the render pixels. `null` when none of it is on the artboard.
 */
export function visibleWindow(box: TextBlock['box'], pad: number, frameW: number, frameH: number): Window | null {
  const x0 = Math.max(0, Math.floor(box.left - pad))
  const y0 = Math.max(0, Math.floor(box.top - pad))
  const x1 = Math.min(frameW, Math.ceil(box.right + pad))
  const y1 = Math.min(frameH, Math.ceil(box.bottom + pad))
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null
}

/** Largest bitmap drawn for one text, in pixels; bigger windows are drawn smaller and stretched. */
export const MAX_TEXT_PIXELS = 16_000_000

export const fitScale = (w: number, h: number, maxPixels = MAX_TEXT_PIXELS): number => (w * h > maxPixels ? Math.sqrt(maxPixels / (w * h)) : 1)

/** Letters that spill over their line's box: how far to look beyond the block, relative to the font size. */
export const OVERHANG = 0.35
