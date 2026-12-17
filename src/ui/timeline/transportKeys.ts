const NATIVE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'])
const OWN_KEY_ROLES = new Set(['slider', 'combobox', 'listbox', 'menuitem', 'menuitemradio', 'menuitemcheckbox', 'option', 'tab', 'switch', 'checkbox', 'radio', 'spinbutton', 'textbox', 'button', 'separator'])

/** Controls keep their own keys: arrows move a slider, Space presses a button, typing types. */
export const claimsKeys = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || NATIVE_TAGS.has(target.tagName) || OWN_KEY_ROLES.has(target.getAttribute('role') ?? ''))

export type TransportCommand = 'toggle' | 'back' | 'forward' | 'back-second' | 'forward-second' | 'start' | 'end'

/** Maps a key press to a transport command, or null when it isn't one or is aimed at a control that wants it. */
export function transportCommand(e: { key: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean; target: EventTarget | null }): TransportCommand | null {
  if (e.ctrlKey || e.metaKey || e.altKey || claimsKeys(e.target)) return null
  switch (e.key) {
    case ' ':
      return 'toggle'
    case 'ArrowLeft':
      return e.shiftKey ? 'back-second' : 'back'
    case 'ArrowRight':
      return e.shiftKey ? 'forward-second' : 'forward'
    case 'Home':
      return 'start'
    case 'End':
      return 'end'
    default:
      return null
  }
}
