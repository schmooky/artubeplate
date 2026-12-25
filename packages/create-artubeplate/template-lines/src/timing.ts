// Every duration, delay and ease of the game, in one table. Times are seconds at normal speed
// unless a name ends in `Ms` (pixi-reels counts in milliseconds). The pace (./pace.ts) divides
// them by the turbo level, and a press ends whatever is playing at its last frame.

import type { SpeedProfile } from 'pixi-reels';

/** The symbol's own animations (scene/TypeSymbol.ts). */
export const SYMBOL = {
  /** Settling on a stop: a squash on impact, then back. */
  land: { squash: 0.05, back: 0.15, scaleY: 0.9, scaleX: 1.04, ease: 'back.out(2.4)' },
  /** A win: `beats` pulses, the stroke flashing on each. Every winner plays the same clock. */
  win: { beats: 2, up: 0.08, down: 0.16, gap: 0.05, scale: 1.08, easeUp: 'power3.out', easeDown: 'power2.inOut' },
  /** The others while a win shows. */
  dim: { alpha: 0.22, seconds: 0.09 },
  /** The scatters that pay or start the free spins. */
  celebrate: { beats: 3, up: 0.07, down: 0.11, scale: 1.2 },
} as const;

/** The wins of one stop (phases/stage.ts). */
export const WINS = {
  /** After the pulses: how long the lit lines and the amount stay. */
  hold: 0.5,
  /** The least a paying stop stays on screen in real time, whatever the turbo level. */
  floor: 0.3,
  /** A stop with no win: before the round goes on. */
  dry: 0.12,
} as const;

/** The reel spin of each turbo level, as pixi-reels speed profiles. */
export const REELS: Record<'normal' | 'turbo' | 'superTurbo', SpeedProfile> = {
  normal: { name: 'normal', spinDelay: 45, spinSpeed: 30, stopDelay: 130, anticipationDelay: 0, bounceDistance: 14, bounceDuration: 140, accelerationEase: 'power2.in', accelerationDuration: 160, minimumSpinTime: 380 },
  turbo: { name: 'turbo', spinDelay: 20, spinSpeed: 36, stopDelay: 45, anticipationDelay: 0, bounceDistance: 8, bounceDuration: 90, accelerationEase: 'power2.in', accelerationDuration: 90, minimumSpinTime: 160 },
  superTurbo: { name: 'superTurbo', spinDelay: 0, spinSpeed: 40, stopDelay: 0, anticipationDelay: 0, bounceDistance: 0, bounceDuration: 0, accelerationEase: 'power2.in', accelerationDuration: 60, minimumSpinTime: 60 },
};
export const SPEED_BY_LEVEL = ['normal', 'turbo', 'superTurbo'] as const;

/** The counters around the board. */
export const HUD = {
  /** The win box's count to its new total, and the punch when it lands. */
  count: 0.42,
  countEase: 'power2.out',
  punch: 0.16,
  /** The win box coming up on the round's first win. */
  boxIn: 0.1,
} as const;

/** Free spins (phases/freeSpins.ts). */
export const FEATURE = {
  /** The scatters celebrate before the card comes up. */
  trigger: 0.6,
  /** Between two free spins. */
  between: 0.22,
  /** Cards that wait for a tap go on by themselves after this long in autoplay and in a replay. */
  autoContinue: 2.6,
  /** The retrigger and the top win cards. */
  note: 1.2,
} as const;

/** The cards (ui/). */
export const CARD = {
  in: 0.22,
  out: 0.16,
  easeIn: 'power3.out',
  easeOut: 'power2.in',
  /** An amount's count. */
  count: 1.1,
  /** How long a counted big win stays. */
  hold: 1.3,
  stamp: 0.18,
} as const;

/** After a press everything left of the step in play runs this many times faster. */
export const HURRY = 14;
