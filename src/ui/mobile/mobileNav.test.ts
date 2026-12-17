import { describe, expect, it } from 'vitest'
import { initialNav, keyId, navReducer, sameRoute, TABS, type MobileNavState, type NavAction } from './mobileNav'

const run = (actions: NavAction[], from: MobileNavState = initialNav) => actions.reduce(navReducer, from)
const ids = (...v: string[]) => new Set(v)

describe('navReducer', () => {
  it('starts on Colors with the sheet half open', () => {
    expect(initialNav).toMatchObject({ tab: 'colors', snap: 'half', stack: [], menuOpen: false, uiHidden: false })
  })

  it('switching tabs shows the new tab and drops the open panes, keeping the sheet size', () => {
    const s = run([{ type: 'setSnap', snap: 'tall' }, { type: 'push', route: { type: 'layer', id: 'a' } }, { type: 'openTab', tab: 'effects' }])
    expect(s).toMatchObject({ tab: 'effects', snap: 'tall', stack: [] })
  })

  it('tapping the open tab collapses the sheet and tapping it again restores it with its panes', () => {
    const open = run([{ type: 'push', route: { type: 'layer', id: 'a' } }])
    const closed = navReducer(open, { type: 'openTab', tab: 'colors' })
    expect(closed.snap).toBe('closed')
    const again = navReducer(closed, { type: 'openTab', tab: 'colors' })
    expect(again).toMatchObject({ snap: 'half', stack: [{ type: 'layer', id: 'a' }] })
  })

  it('picking another tab while collapsed opens the sheet', () => {
    const s = run([{ type: 'openTab', tab: 'colors' }, { type: 'openTab', tab: 'export' }])
    expect(s).toMatchObject({ tab: 'export', snap: 'half' })
  })

  it('pushes and pops panes, and back on the overview does nothing', () => {
    const s = run([{ type: 'push', route: { type: 'effect', id: 'e1' } }, { type: 'push', route: { type: 'addEffect' } }])
    expect(s.stack).toHaveLength(2)
    expect(navReducer(s, { type: 'back' }).stack).toEqual([{ type: 'effect', id: 'e1' }])
    expect(navReducer(initialNav, { type: 'back' })).toBe(initialNav)
  })

  it('does not stack the same pane twice (a double tap)', () => {
    const route = { type: 'layer', id: 'a' } as const
    const s = run([{ type: 'push', route }, { type: 'push', route }])
    expect(s.stack).toHaveLength(1)
  })

  it('replace swaps the top pane, which is how Add effect becomes the new effect', () => {
    const s = run([{ type: 'openTab', tab: 'effects' }, { type: 'push', route: { type: 'addEffect' } }, { type: 'replace', route: { type: 'effect', id: 'new' } }])
    expect(s.stack).toEqual([{ type: 'effect', id: 'new' }])
  })

  it('opening a pane from a collapsed sheet opens the sheet', () => {
    const s = run([{ type: 'openTab', tab: 'colors' }, { type: 'push', route: { type: 'layer', id: 'a' } }])
    expect(s.snap).toBe('half')
  })

  describe('prune', () => {
    const stack = (...routes: MobileNavState['stack']) => ({ ...initialNav, stack: routes })

    it('pops a pane whose item was deleted or undone away', () => {
      const s = stack({ type: 'layer', id: 'gone' })
      expect(navReducer(s, { type: 'prune', layerIds: ids('a'), effectIds: ids() }).stack).toEqual([])
    })

    it('keeps panes whose items still exist, and panes that have no item', () => {
      const s = stack({ type: 'effect', id: 'e1' }, { type: 'addEffect' })
      expect(navReducer(s, { type: 'prune', layerIds: ids(), effectIds: ids('e1') })).toBe(s)
    })

    it('cuts everything above the first missing pane', () => {
      const s = stack({ type: 'effect', id: 'gone' }, { type: 'addEffect' })
      expect(navReducer(s, { type: 'prune', layerIds: ids(), effectIds: ids() }).stack).toEqual([])
    })
  })

  describe('keyframe panes', () => {
    const route = { type: 'keyframe', trackId: 't1', t: 2 } as const
    const stack = (...routes: MobileNavState['stack']) => ({ ...initialNav, stack: routes })

    it('has a Timeline tab between Effects and Canvas', () => {
      expect(TABS).toEqual(['colors', 'effects', 'timeline', 'canvas', 'export'])
    })

    it('tells keyframes apart by track and time, and does not stack the same one twice', () => {
      expect(sameRoute(route, { ...route })).toBe(true)
      expect(sameRoute(route, { ...route, t: 3 })).toBe(false)
      expect(sameRoute(route, { ...route, trackId: 't2' })).toBe(false)
      expect(sameRoute(route, { type: 'layer', id: 't1' })).toBe(false)
      expect(run([{ type: 'openTab', tab: 'timeline' }, { type: 'push', route }, { type: 'push', route }]).stack).toHaveLength(1)
    })

    it('closes the pane of a keyframe that was deleted, moved or undone away', () => {
      const s = stack(route)
      expect(navReducer(s, { type: 'prune', layerIds: ids(), effectIds: ids(), keyIds: new Set([keyId('t1', 2)]) })).toBe(s)
      expect(navReducer(s, { type: 'prune', layerIds: ids(), effectIds: ids(), keyIds: new Set([keyId('t1', 5)]) }).stack).toEqual([])
      expect(navReducer(s, { type: 'prune', layerIds: ids(), effectIds: ids(), keyIds: new Set() }).stack).toEqual([])
    })

    it('leaves keyframe panes alone when the caller did not say which keyframes exist', () => {
      const s = stack(route)
      expect(navReducer(s, { type: 'prune', layerIds: ids(), effectIds: ids() })).toBe(s)
    })
  })

  it('toggling the UI also closes the menu', () => {
    const s = run([{ type: 'setMenu', open: true }, { type: 'toggleUi' }])
    expect(s).toMatchObject({ uiHidden: true, menuOpen: false })
    expect(navReducer(s, { type: 'toggleUi' }).uiHidden).toBe(false)
  })
})
