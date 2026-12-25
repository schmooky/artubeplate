// A step of the round: one thing the player watches (the reels landing, a win, a card), played
// from start to end. It is what one press skips: `turbo.skip()` hurries what is on screen, and
// the end of the step in play uses the skip up, so the next step plays at its own pace.
// `ctx.step` is this function, bound to the game's turbo clock and, when a timeline is being
// recorded, to its recorder. docs/STEPS.md

import type { RoundTimeline, StepKind } from '../testing/timeline';

export type StepWork<R> = Promise<R> | (() => Promise<R> | R);
export type StepData = Record<string, unknown> & { label?: string };
export type RunStep = <R>(kind: StepKind, work: StepWork<R>, data?: StepData) => Promise<R>;

export function makeStep(turbo: { endStep(): void }, timeline?: Pick<RoundTimeline, 'step'>): RunStep {
  return async (kind, work, data) => {
    const end = timeline?.step(kind, data);
    try {
      return await (typeof work === 'function' ? work() : work);
    } finally {
      end?.();
      turbo.endStep();
    }
  };
}
