// The two contracts the Spine helpers are written against.
//
// `SpineLike` is the handful of skeleton calls a SpineButton makes. The button is typed against
// this instead of pixi-marrow's `MarrowSpine`, so it runs under Node with a fake skeleton (no
// WebGL, no atlas) and so that code which only shows buttons never has to import the runtime.
// A `MarrowSpine` satisfies it as it is: tests/spine-types.test.ts holds that to the compiler.
//
// `HudButtonSkin` is what the Silk HUD takes as a custom look for one of its buttons. The HUD
// owns the input and the layout; a skin only shows the state it is told. `spineButtonSkin` turns
// a SpineButton into one.

import type { Container } from 'pixi.js';

// ── the skeleton, as far as a button uses it ────────────────────────────────
/** What `play` and `queue` return: enough to wait for a one-shot. */
export interface SpineTrackLike {
  /**
   * Resolves when the animation leaves its track, with the reason. Only `'complete'` (it played
   * to its end) means "go on"; anything else means something replaced, stopped or destroyed it.
   * Never rejects.
   */
  readonly finished: Promise<string>;
}

/** One slot: the attachment it shows, its colour and its alpha. */
export interface SpineSlotLike {
  attachment: string | null;
  /** `0xRRGGBB`. */
  tint: number;
  alpha: number;
}

/** The play options a button passes. */
export interface SpinePlayOptions {
  track?: number;
  loop?: boolean;
  /** Seconds to mix from what the track holds. */
  mix?: number;
  speed?: number;
}

/**
 * The skeleton calls a SpineButton makes, with pixi-marrow's meaning:
 * - `play` replaces what the track holds (and drops what was queued there), `queue` plays after it;
 * - a mix is taken from the call, else from `setMix` for the pair, else from `defaultMix`;
 * - `stop` with a `mix` fades the track out to what the tracks below give;
 * - a write of another `skin` puts the slots back into their setup pose.
 */
export interface SpineLike {
  play(animation: string, options?: SpinePlayOptions): SpineTrackLike;
  queue(animation: string, options?: SpinePlayOptions): SpineTrackLike;
  stop(options?: { track?: number; mix?: number }): void;
  setMix(from: string, to: string, seconds: number): void;
  slot(name: string): SpineSlotLike;
  /** The active skin, or null for none (or for several at once). */
  skin: string | null;
  /** Seconds to mix between two animations that have no mix of their own. */
  defaultMix: number;
  /** The names the skeleton has. When present, a button checks its configuration against them. */
  readonly info?: {
    readonly animations: ReadonlyArray<{ readonly name: string }>;
    readonly skins: readonly string[];
    readonly slots: readonly string[];
  };
}

/** A skeleton on the stage: a Pixi container that plays animations. `MarrowSpine` is one. */
export type SpineView = Container & SpineLike;

// ── the HUD's custom button look ────────────────────────────────────────────
export type HudButtonState = 'idle' | 'hover' | 'pressed' | 'disabled';

export interface HudButtonSkin {
  /** Display object centred on its origin; the HUD positions and scales it into the button's slot. */
  readonly view: Container;
  /** The size the skin was authored for, in its own units; the HUD scales `view` so this fits the slot. */
  readonly size: { width: number; height: number };
  /** Called whenever the pointer state or the control's mode changes. `mode` is the control's face: 'play' | 'stop' | 'auto' for the spin button, 'on' | 'off' for toggles, '' otherwise. */
  update(next: { state: HudButtonState; mode: string; busy: boolean; active: boolean }): void;
  destroy(): void;
}
