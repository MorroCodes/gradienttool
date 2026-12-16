/** The nearest ancestor that scrolls vertically. */
export function scrollParent(el: HTMLElement | null): HTMLElement {
  for (let n = el?.parentElement; n; n = n.parentElement) {
    const overflow = getComputedStyle(n).overflowY
    if (overflow === 'auto' || overflow === 'scroll') return n
  }
  return document.documentElement
}

/**
 * Scrolls just enough, in the nearest scrolling ancestor only, to bring `el` into view. Unlike
 * `scrollIntoView` it never scrolls clipped (`overflow: hidden`) ancestors, which would shove the
 * whole sheet around, and when `el` is taller than the scroller it aligns its top, so the control
 * that opened it stays visible.
 */
export function revealInScroller(el: HTMLElement, margin = 8) {
  const scroller = scrollParent(el)
  const e = el.getBoundingClientRect()
  const c = scroller.getBoundingClientRect()
  if (e.height + margin * 2 > c.height || e.top < c.top + margin) scroller.scrollTop += e.top - c.top - margin
  else if (e.bottom > c.bottom - margin) scroller.scrollTop += e.bottom - c.bottom + margin
}
