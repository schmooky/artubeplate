// A SpineButton as the look of a HUD button.
//
//   const skin: HudButtonSkin = spineButtonSkin(new SpineButton(spine, { size, states, transitions }));
//
// The HUD keeps what it is good at: where the button sits, how large it is, what counts as a
// press, the keyboard, the rules of when it is enabled. The skin only shows what it is told, so
// the button's own pointer handling is turned off here, for good: with two owners of the input a
// press would fire twice, and the skeleton would swallow the events meant for the HUD's target.
//
// What the HUD says maps onto the button like this:
// - `state` is the pointer state, as it is;
// - `mode` is the face: the button looks up `<mode>.<state>` before `<state>`;
// - `active` on a control without a face of its own becomes the face `active`, so a lit toggle
//   is `active.idle`, `active.hover` and so on, when those are declared;
// - `busy` holds the state `busy` when it is declared: a spinner that hover and press do not touch.

import type { SpineButton } from './button';
import type { HudButtonSkin } from './types';

export interface SpineButtonSkinOptions {
  /** The size the HUD fits into its slot. Default: the button's `size`. */
  size?: { width: number; height: number };
  /** The state held while the control is busy, if the button declares it. Default `'busy'`. Null for none. */
  busyState?: string | null;
  /** The face of an active control that has no face of its own (`mode` is `''`). Default `'active'`. Null for none. */
  activeMode?: string | null;
}

/**
 * Makes a HUD button skin of a SpineButton. The button stops handling the pointer and never
 * calls `onPress` on its own from here on: the HUD presses. Destroying the skin destroys the
 * button and its skeleton.
 */
export function spineButtonSkin(button: SpineButton, options: SpineButtonSkinOptions = {}): HudButtonSkin {
  const busyState = options.busyState === undefined ? 'busy' : options.busyState;
  const activeMode = options.activeMode === undefined ? 'active' : options.activeMode;
  button.ownInput = false;
  return {
    view: button,
    size: options.size ?? button.size,
    update(next) {
      // One change, not three setters: a face that changes together with the pointer state gets
      // the one transition that fits both (see SpineButton.change).
      button.change({
        mode: next.mode || (next.active && activeMode ? activeMode : ''),
        pointer: next.state,
        state: next.busy && busyState && button.hasState(busyState) ? busyState : null,
      });
    },
    destroy() {
      button.destroy();
    },
  };
}
