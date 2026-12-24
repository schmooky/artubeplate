// The count-up of a tiered win, as numbers: which tier a win reaches and how the count climbs
// through the tiers below it. No pixi, no tweener: the presets (and a Spine announcer that counts
// inside the animator's file) turn a plan into tweens, and a test reads it directly.
//
// A win of 120× with tiers at 15 / 50 / 200 reaches MEGA. Its count runs in two legs:
//
//   BIG    0          → 50 × bet    `tierSeconds`              linear
//   MEGA   50 × bet   → the amount  `tierSeconds × accelerate` easing out onto the amount
//
// Each leg covers more money in less time than the one before, which is what makes the count feel
// like it is running away. The last leg always ends on the exact amount.

import { winTierIndex } from './announcer';

export interface TierLeg {
  /** The tier shown during this leg (-1: the win is below the first tier). */
  tier: number;
  /** The count runs from here… */
  from: number;
  /** …to here (the last leg's `to` is the amount, exactly). */
  to: number;
  /** Seconds at normal speed. */
  seconds: number;
  /** The ease, by name: `none` while passing through a tier, `power2.out` to land on the amount. */
  ease: string;
}

export interface TierPlan {
  /** The highest tier reached (-1: none). */
  top: number;
  legs: TierLeg[];
  /** The whole count, in seconds at normal speed. */
  seconds: number;
}

export interface TierPlanOptions {
  /** Seconds for the first tier's leg. Default 1.3. */
  tierSeconds?: number;
  /** Each next leg takes this fraction of the one before (1 = every tier the same). Default 0.9. */
  accelerate?: number;
  /** Seconds of the count for a win below the first tier. Default 0.8. */
  plainSeconds?: number;
}

/**
 * Plan the count-up of `amount` (a win of `x` × bet) through `tiers` (lowest first). `x` picks the
 * tier; the tier boundaries are placed in money by the bet `amount / x`.
 */
export function tierPlan(amount: number, x: number, tiers: readonly { at: number }[], opts: TierPlanOptions = {}): TierPlan {
  const tierSeconds = opts.tierSeconds ?? 1.3;
  const accelerate = opts.accelerate ?? 0.9;
  const top = winTierIndex(tiers as Parameters<typeof winTierIndex>[0], x);
  if (top < 0) {
    const seconds = opts.plainSeconds ?? 0.8;
    return { top, legs: [{ tier: -1, from: 0, to: amount, seconds, ease: 'power2.out' }], seconds };
  }
  const bet = x > 0 ? amount / x : 0;
  const legs: TierLeg[] = [];
  let seconds = 0;
  for (let i = 0; i <= top; i++) {
    const last = i === top;
    const leg: TierLeg = {
      tier: i,
      from: i === 0 ? 0 : Math.min(amount, tiers[i]!.at * bet),
      to: last ? amount : Math.min(amount, tiers[i + 1]!.at * bet),
      seconds: tierSeconds * accelerate ** i,
      ease: last ? 'power2.out' : 'none',
    };
    legs.push(leg);
    seconds += leg.seconds;
  }
  return { top, legs, seconds };
}
