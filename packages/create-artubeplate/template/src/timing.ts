// Every duration, delay and ease of the game, in one table. Times are seconds at normal speed
// unless a name ends in `Ms` (pixi-reels counts in milliseconds). The pace (./pace.ts) divides
// them by the turbo level; a slam ends whatever is playing at its last frame.
//
// The house style: short and hard. Things arrive fast and stop dead; nothing drifts.

import type { SpeedProfile, TumbleConfig } from 'pixi-reels';

/** The symbol's own animations (scene/TypeSymbol.ts). */
export const SYMBOL = {
  /** Settling on a stop or after a fall: a squash on impact, then back. */
  land: { squash: 0.05, back: 0.15, scaleY: 0.88, scaleX: 1.05, ease: 'back.out(2.4)' },
  /** A win: `beats` pulses, the stroke flashing on each. Every winner of a cascade plays the same clock. */
  win: { beats: 2, up: 0.08, down: 0.16, gap: 0.05, scale: 1.1, glyph: 1.2, easeUp: 'power3.out', easeDown: 'power2.inOut' },
  /** Leaving the board: a white flash, then the block shuts. */
  pop: { flash: 0.05, shut: 0.13, ease: 'power3.in' },
  /** A framed winner turns Wild: the frame collapses, the character flips over into the asterisk. */
  toWild: { frame: 0.13, out: 0.08, in: 0.18, punch: 1.22, easeIn: 'power3.in', easeOut: 'back.out(3)' },
  /** A scatter waiting for one more: a hard blink, twice a second, for as long as a reel teases. */
  tease: { beat: 0.22, scale: 1.07 },
  /** The others while a win shows. */
  dim: { alpha: 0.22, seconds: 0.09 },
  /** The scatters that started the free spins. */
  celebrate: { beats: 3, up: 0.07, down: 0.11, scale: 1.24 },
} as const;

/** One cascade step (phases/cascade.ts, phases/wins.ts). */
export const CASCADE = {
  /** After the pulses: how long the lit win and its amount stay, plus more for each further win (up to `maxExtra`). */
  hold: 0.34,
  holdPerWin: 0.22,
  maxExtra: 3,
  /** The least a paying step stays on screen in real time, whatever the turbo level. */
  floor: 0.28,
  /** Between the fall and the next evaluation. */
  settle: 0.1,
  /** A spin with no win: before the round ends. */
  dry: 0.12,
} as const;

/** The falls: what pixi-reels plays when the board refills (`.tumble(...)` in scene/Board.ts). */
export const TUMBLE: TumbleConfig = {
  fall: { duration: 180, ease: 'power2.in', cellStagger: 0 },
  // Gravity, then a dead stop: the symbol's own `land` does the impact.
  dropIn: { duration: 240, ease: 'power2.in', cellStagger: 24, distance: 'perHole' },
};
/** Milliseconds between one reel's fall and the next, left to right. */
export const DROP_STEP_MS = 28;

/** The reel spin of each turbo level, as pixi-reels speed profiles. */
export const REELS: Record<'normal' | 'turbo' | 'superTurbo', SpeedProfile> = {
  normal: { name: 'normal', spinDelay: 45, spinSpeed: 30, stopDelay: 110, anticipationDelay: 600, bounceDistance: 14, bounceDuration: 140, accelerationEase: 'power2.in', accelerationDuration: 160, minimumSpinTime: 380 },
  turbo: { name: 'turbo', spinDelay: 20, spinSpeed: 36, stopDelay: 45, anticipationDelay: 0, bounceDistance: 8, bounceDuration: 90, accelerationEase: 'power2.in', accelerationDuration: 90, minimumSpinTime: 160, tumble: { dropIn: { duration: 130, cellStagger: 8 } } },
  superTurbo: { name: 'superTurbo', spinDelay: 0, spinSpeed: 40, stopDelay: 0, anticipationDelay: 0, bounceDistance: 0, bounceDuration: 0, accelerationEase: 'power2.in', accelerationDuration: 60, minimumSpinTime: 60, tumble: { dropIn: { duration: 70, cellStagger: 0 } } },
};
export const SPEED_BY_LEVEL = ['normal', 'turbo', 'superTurbo'] as const;

/** The scatter tease: the reels after the scatter that leaves one to find slow down in turn. */
export const TEASE = { slowdown: { from: 0.5, to: 0.3 }, holdMs: 600 } as const;

/** The counters around the board. */
export const HUD = {
  /** The win box's count to its new total, and the punch when it lands. */
  count: 0.42,
  countEase: 'power2.out',
  punch: 0.16,
  /** A step of the multiplier trail lighting up. */
  trailStep: 0.16,
  /** The amount that stamps over the winning symbols, and its fall into the win box. */
  stampIn: 0.1,
  stampOut: 0.12,
  fall: 0.16,
  /** The win box coming up on the round's first win. */
  boxIn: 0.1,
  /** The free spins counter flipping to a new value. */
  flip: 0.12,
} as const;

/** Free spins (phases/freeSpins.ts). */
export const FEATURE = {
  /** The scatters celebrate before the card comes up. */
  trigger: 0.75,
  /** Between two free spins. */
  between: 0.22,
  /** Cards that wait for a tap continue by themselves after this long in autoplay and in a replay. */
  autoContinue: 2.6,
  /** The retrigger toast. */
  retrigger: 1.1,
  /** The base game's look coming back. */
  exit: 0.25,
} as const;

/** The cards and the big win (ui/). */
export const CARD = {
  in: 0.22,
  out: 0.16,
  easeIn: 'power3.out',
  easeOut: 'power2.in',
  /** One line of a card after the other. */
  line: 0.07,
  /** The total's count. */
  count: 1.1,
  /** Seconds the big win spends in its first tier; each next tier takes `accelerate` of the one before. */
  tier: 1.2,
  accelerate: 0.9,
  /** How long a counted big win stays. */
  hold: 1.3,
  /** The stamp of a new tier. */
  stamp: 0.18,
} as const;

/** After a slam everything left of the spin plays this many times faster. */
export const HURRY = 14;
