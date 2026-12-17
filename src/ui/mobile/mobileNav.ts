import { create } from 'zustand'
import type { SheetSnap } from './sheetLayout'

export const TABS = ['colors', 'effects', 'timeline', 'canvas', 'export'] as const
export type Tab = (typeof TABS)[number]

/** Panes stacked over a tab's overview. A layer route belongs to Colors, a keyframe to Timeline, the others to Effects. */
export type Route = { type: 'layer'; id: string } | { type: 'effect'; id: string } | { type: 'addEffect' } | { type: 'keyframe'; trackId: string; t: number }

/** Names one keyframe: keys of a track never share a time. */
export const keyId = (trackId: string, t: number): string => `${trackId}@${t}`

export interface MobileNavState {
  /** The tab that is (or was last) open. */
  tab: Tab
  snap: SheetSnap
  stack: Route[]
  menuOpen: boolean
  /** Hides every control so the gradient fills the screen. */
  uiHidden: boolean
}

export const initialNav: MobileNavState = { tab: 'colors', snap: 'half', stack: [], menuOpen: false, uiHidden: false }

export type NavAction =
  | { type: 'openTab'; tab: Tab }
  | { type: 'setSnap'; snap: SheetSnap }
  | { type: 'push'; route: Route }
  | { type: 'replace'; route: Route }
  | { type: 'back' }
  | { type: 'prune'; layerIds: ReadonlySet<string>; effectIds: ReadonlySet<string>; keyIds?: ReadonlySet<string> }
  | { type: 'setMenu'; open: boolean }
  | { type: 'toggleUi' }

export function sameRoute(a: Route | undefined, b: Route | undefined): boolean {
  if (!a || !b || a.type !== b.type) return false
  if (a.type === 'keyframe') return b.type === 'keyframe' && a.trackId === b.trackId && a.t === b.t
  return 'id' in a ? 'id' in b && a.id === b.id : true
}

export function navReducer(state: MobileNavState, action: NavAction): MobileNavState {
  switch (action.type) {
    case 'openTab': {
      if (action.tab === state.tab) {
        // Tapping the open tab collapses the sheet, tapping it again brings it back.
        return { ...state, snap: state.snap === 'closed' ? 'half' : 'closed' }
      }
      return { ...state, tab: action.tab, stack: [], snap: state.snap === 'closed' ? 'half' : state.snap }
    }
    case 'setSnap':
      return state.snap === action.snap ? state : { ...state, snap: action.snap }
    case 'push':
      // Opening a pane from a collapsed sheet would show nothing.
      return sameRoute(state.stack.at(-1), action.route) ? state : { ...state, stack: [...state.stack, action.route], snap: state.snap === 'closed' ? 'half' : state.snap }
    case 'replace':
      return { ...state, stack: [...state.stack.slice(0, -1), action.route] }
    case 'back':
      return state.stack.length === 0 ? state : { ...state, stack: state.stack.slice(0, -1) }
    case 'prune': {
      // Cut the stack at the first pane whose item no longer exists (deleted, or undone away).
      const gone = (r: Route) =>
        (r.type === 'layer' && !action.layerIds.has(r.id)) || (r.type === 'effect' && !action.effectIds.has(r.id)) || (r.type === 'keyframe' && !!action.keyIds && !action.keyIds.has(keyId(r.trackId, r.t)))
      const keep = state.stack.findIndex(gone)
      return keep < 0 ? state : { ...state, stack: state.stack.slice(0, keep) }
    }
    case 'setMenu':
      return state.menuOpen === action.open ? state : { ...state, menuOpen: action.open }
    case 'toggleUi':
      return { ...state, uiHidden: !state.uiHidden, menuOpen: false }
  }
}

interface NavStore extends MobileNavState {
  dispatch: (action: NavAction) => void
}

/** UI-only state: not persisted, not part of undo. */
export const useMobileNav = create<NavStore>((set) => ({
  ...initialNav,
  dispatch: (action) => set((s) => navReducer(s, action)),
}))
