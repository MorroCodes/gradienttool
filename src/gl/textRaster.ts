import type { TextAlign, TextEffect } from '@/state/types'
import { canvasFont } from '@/fonts/registry'
import { OVERHANG, fitScale, layoutBlock, visibleWindow, type TextBlock } from './textLayout'

export interface TextParams {
  text: string
  fontName: string
  align: TextAlign
  /** Font size and letter spacing in render pixels. */
  fontPx: number
  spacingPx: number
  lineHeight: number
  /** Anchor in render pixels, y down. */
  x: number
  y: number
  frameW: number
  frameH: number
}

/** What the layout needs for a frame of `frameW` x `frameH` pixels. Sizes are relative to a 1000px tall artboard, so any resolution gives the same picture. */
export function textParams(t: Pick<TextEffect, 'text' | 'font' | 'align' | 'size' | 'letterSpacing' | 'lineHeight' | 'x' | 'y'>, frameW: number, frameH: number): TextParams {
  const fontPx = Math.max(t.size * (frameH / 1000), 1)
  return {
    text: t.text,
    fontName: t.font,
    align: t.align,
    fontPx,
    spacingPx: t.letterSpacing * fontPx,
    lineHeight: Math.max(t.lineHeight, 0.1),
    x: t.x * frameW,
    y: t.y * frameH,
    frameW,
    frameH,
  }
}

export interface TextRaster {
  /** Coverage, one byte per pixel, top row first. */
  data: Uint8Array
  width: number
  height: number
  /** Where the bitmap's top-left corner sits on the artboard, in render pixels. */
  originX: number
  originY: number
  /** Bitmap pixels per render pixel: 1 unless the text is so large it had to be drawn smaller. */
  scale: number
}

let canvas: HTMLCanvasElement | null = null
let g: CanvasRenderingContext2D | null = null

function context(): CanvasRenderingContext2D {
  if (!g) {
    canvas = document.createElement('canvas')
    g = canvas.getContext('2d', { willReadFrequently: true })!
  }
  return g
}

const hasLetterSpacing = (c: CanvasRenderingContext2D) => 'letterSpacing' in c

/** Width of a line as drawn, without the spacing the browser adds after its last letter. */
function measureLine(c: CanvasRenderingContext2D, line: string, spacing: number): number {
  if (!line) return 0
  if (hasLetterSpacing(c)) {
    c.letterSpacing = `${spacing}px`
    return c.measureText(line).width - spacing
  }
  const glyphs = Array.from(line)
  return glyphs.reduce((sum, ch) => sum + c.measureText(ch).width, 0) + spacing * (glyphs.length - 1)
}

function drawLine(c: CanvasRenderingContext2D, line: string, x: number, y: number, spacing: number) {
  if (!line) return
  if (hasLetterSpacing(c)) {
    c.letterSpacing = `${spacing}px`
    c.fillText(line, x, y)
    return
  }
  // Without native letter spacing, place the glyphs one by one (kerning is lost).
  let cursor = x
  for (const ch of Array.from(line)) {
    c.fillText(ch, cursor, y)
    cursor += c.measureText(ch).width + spacing
  }
}

interface Measured {
  lines: string[]
  font: string
  block: TextBlock
}

/** Lays the text out (in render pixels) without drawing it. Leaves the shared canvas context set up for `font`. */
export function measureText(p: TextParams): Measured {
  const c = context()
  const lines = p.text.split('\n')
  const font = canvasFont(p.fontName, p.fontPx)
  c.font = font
  c.fontKerning = 'normal'
  const m = c.measureText('Hg')
  const ascent = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent ?? p.fontPx * 0.8
  const descent = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent ?? p.fontPx * 0.2
  const widths = lines.map((line) => measureLine(c, line, p.spacingPx))
  return { lines, font, block: layoutBlock({ widths, ascent, descent, fontPx: p.fontPx, lineHeight: p.lineHeight, align: p.align, x: p.x, y: p.y }) }
}

/** Draws the text at exactly the pixel size it will have on screen and returns its coverage, or `null` if nothing of it is visible. */
export function rasterizeText(p: TextParams): TextRaster | null {
  const c = context()
  const { lines, font, block } = measureText(p)
  const win = visibleWindow(block.box, p.fontPx * OVERHANG + Math.abs(p.spacingPx), p.frameW, p.frameH)
  if (!win) return null

  const scale = fitScale(win.w, win.h)
  const width = Math.max(1, Math.ceil(win.w * scale))
  const height = Math.max(1, Math.ceil(win.h * scale))
  // Resizing a canvas also resets its state.
  canvas!.width = width
  canvas!.height = height
  c.font = font
  c.fontKerning = 'normal'
  c.textBaseline = 'alphabetic'
  c.textAlign = 'left'
  c.fillStyle = '#fff'
  // The window origin is a whole pixel, so a fractional text position stays fractional in the bitmap.
  c.setTransform(scale, 0, 0, scale, -win.x * scale, -win.y * scale)
  lines.forEach((line, k) => drawLine(c, line, block.lines[k].left, block.lines[k].baseline, p.spacingPx))
  c.setTransform(1, 0, 0, 1, 0, 0)

  const rgba = c.getImageData(0, 0, width, height).data
  const data = new Uint8Array(width * height)
  for (let i = 0, j = 3; i < data.length; i++, j += 4) data[i] = rgba[j]
  return { data, width, height, originX: win.x, originY: win.y, scale }
}
