// Does this device have a keyboard to offer SPACEBAR TO SPIN on?
//
// The rule is open-slot-ui's own, the one its HTML menu removes the row by (`mountDomHud`):
//   - a HUD forced to the touch layout (`channel: 'mobile'`: the operator's `?channel=mobile`) has
//     none;
//   - a HUD forced to the desktop layout (`channel: 'desktop'`) has one;
//   - with no channel forced, a device whose main pointer is a finger and cannot hover
//     (`(hover: none) and (pointer: coarse)`) has none.
// A portrait only game has the touch bar on every device, and that says nothing about a keyboard:
// `createArtubeGame` asks the device for it, so the row is there on a computer and not on a phone.
// Artube's TRC: "Spin on Spacebar" is a desktop option and must not be offered on mobile.

/** The layout a HUD was forced to, as open-slot-ui's `mountDomHud({ channel })` takes it. */
export type HudChannel = 'desktop' | 'mobile';

/** The media query of a device with a finger for a pointer and no hover: a phone, a tablet. */
export const KEYBOARDLESS_QUERY = '(hover: none) and (pointer: coarse)';

/**
 * True when the device has no keyboard to speak of, so the menu must not offer SPACEBAR TO SPIN.
 * `channel` is the layout the HUD was forced to, if any; without one the device is asked.
 */
export function keyboardless(channel?: HudChannel | null): boolean {
  if (channel === 'mobile') return true;
  if (channel === 'desktop') return false;
  return typeof matchMedia === 'function' && matchMedia(KEYBOARDLESS_QUERY).matches;
}
