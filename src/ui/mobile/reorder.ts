/** Pure geometry for the touch drag-to-reorder lists. Positions are px along the list's axis. */

/**
 * Where a dragged row would land. `centres` are the original centres of all rows (including the
 * dragged one at `from`); `y` is the dragged row's current centre. The result is the row's new index
 * in the list: the number of *other* rows whose centre it has passed.
 */
export function targetIndex(centres: readonly number[], from: number, y: number): number {
  let n = 0
  centres.forEach((c, i) => {
    if (i !== from && c < y) n++
  })
  return n
}

/** How far row `i` slides to open a gap while row `from` is dragged to `to`. `step` is a row's height plus the gap. */
export function shiftFor(i: number, from: number, to: number, step: number): number {
  if (i === from) return 0
  if (from < to && i > from && i <= to) return -step
  if (from > to && i >= to && i < from) return step
  return 0
}

/** Scroll speed (px per frame) when the pointer is within `zone` of the scroller's edge; negative scrolls up. */
export function autoScrollSpeed(pointerY: number, top: number, bottom: number, zone = 48, max = 14): number {
  if (pointerY < top + zone) return -max * Math.min(1, (top + zone - pointerY) / zone)
  if (pointerY > bottom - zone) return max * Math.min(1, (pointerY - (bottom - zone)) / zone)
  return 0
}
