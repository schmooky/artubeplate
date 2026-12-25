// The end of a round: the top win's card when the round stopped at the cap, a big win's card when
// the win reaches a tier, then the platform's amount on the win box and the core's settle.

import type { Ctx } from './types';

export interface FinishOptions {
  /** The big win card. Off after the free spins: their total screen has said it. */
  bigWin?: boolean;
}

export async function finish(ctx: Ctx, opts: FinishOptions = {}): Promise<void> {
  const scene = ctx.view;
  const round = ctx.round;
  if (round) {
    if (opts.bigWin !== false && scene.shows.isBig(round.totalWin, round.multiplier)) {
      await ctx.step('bigwin', () => scene.shows.bigWin(round.totalWin, round.multiplier), { x: round.multiplier });
    }
    // The last word on the amount is the platform's.
    scene.winBox.set(round.totalWin);
  }
  await ctx.fsm.transition('settle');
}

/** The round reached the top win (the book says so, or it pays the config's `maxWin`): say so. */
export async function topWin(ctx: Ctx): Promise<void> {
  const round = ctx.round;
  const top = ctx.view.facts.maxWin;
  if (!round || !(round.data.capped || (top > 0 && round.multiplier >= top))) return;
  const x = top || round.multiplier;
  await ctx.step('announce', () => ctx.view.shows.topWin(x), { about: 'top-win', label: 'top win', x });
}
