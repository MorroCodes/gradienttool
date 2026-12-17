/**
 * Sizing rules for the mobile editing sheet.
 *
 * The hard rule of the mobile layout: the sheet never covers the canvas. It is an ordinary layout
 * item next to the workspace (not an overlay), and these functions cap its size so that the
 * workspace keeps at least MIN_CANVAS_SHARE of the space they share. All numbers are CSS pixels.
 */

export type SheetSnap = 'closed' | 'half' | 'tall'
export const SNAPS: readonly SheetSnap[] = ['closed', 'half', 'tall']

/** The canvas region always keeps at least this share of the available space. */
export const MIN_CANVAS_SHARE = 0.4
const TALL_PERCENT = 100 - MIN_CANVAS_SHARE * 100
const HALF_PERCENT = 44

/** Width of the vertical tab rail used when the sheet docks to the side (landscape phones). */
export const RAIL_WIDTH = 64
const MAX_DOCK = 400
const DOCK_PERCENT = 42

/** Height of the play and scrub strip between the canvas and the sheet. */
export const STRIP_HEIGHT = 48

/**
 * Heights of the bottom sheet for each snap. `available` is the height of the area shared by the
 * canvas and the sheet (the screen minus the tab bar). `reserved` is space inside it that belongs
 * to neither (the scrub strip): the sheet gives it up so the canvas still keeps 40% of `available`.
 * Integer arithmetic keeps the share exact.
 */
export function sheetHeights(available: number, reserved = 0): Record<SheetSnap, number> {
  const a = Math.max(0, Math.floor(available))
  const tall = Math.max(0, Math.floor((a * TALL_PERCENT) / 100) - Math.max(0, Math.floor(reserved)))
  return { closed: 0, half: Math.min(Math.floor((a * HALF_PERCENT) / 100), tall), tall }
}

/** Width of the side-docked sheet (landscape phones), excluding the tab rail. */
export const dockWidth = (viewportWidth: number): number => Math.min(MAX_DOCK, Math.floor((Math.max(0, viewportWidth) * DOCK_PERCENT) / 100))

/** The fraction of the shared space the canvas region gets, whatever the sheet is doing. */
export const canvasShare = (available: number, sheetSize: number, reserved = 0): number => (available <= 0 ? 1 : (available - sheetSize - reserved) / available)

/**
 * Picks the snap a drag should settle on. `velocity` is the height change in px per ms (positive
 * while the sheet grows); the release position is projected a short way ahead so a flick works.
 */
export function snapTo(height: number, velocity: number, heights: Record<SheetSnap, number>): SheetSnap {
  const projected = Math.min(heights.tall, Math.max(0, height + velocity * 160))
  let best: SheetSnap = 'closed'
  for (const s of SNAPS) if (Math.abs(heights[s] - projected) < Math.abs(heights[best] - projected)) best = s
  return best
}

/** Clamps a live drag height so the sheet can't be pulled past its maximum. */
export const clampSheetHeight = (height: number, heights: Record<SheetSnap, number>): number => Math.min(heights.tall, Math.max(0, height))
