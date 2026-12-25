// The end of a round: the top win's card when the round stopped at the cap, a big win's card when
// the win reaches a tier, then the platform's amount on the win bar and the core's settle.

import { step, type Ctx } from './types';

export interface FinishOptions {
  /** The big win card. Off after the free spins: their total screen has said it. */
  bigWin?: boolean;
}

export async function finish(ctx: Ctx, opts: FinishOptions = {}): Promise<void> {
  const scene = ctx.view;
  const round = ctx.round;
  if (round) {
    if (opts.bigWin !== false) {
      const card = scene.shows.bigWin(round.totalWin, round.multiplier);
      // Only a win that reaches a tier gets the card: a smaller one has no step to name.
      await (scene.shows.isBig(round.totalWin, round.multiplier) ? step(ctx, 'bigwin', card, { x: round.multiplier }) : card);
    }
    // The last word on the amount is the platform's.
    scene.winBar.set(round.totalWin);
  }
  scene.cascade = 0;
  await ctx.fsm.transition('settle');
}

/** The round stopped at the top win: say so before anything else closes it. */
export async function topWin(ctx: Ctx): Promise<void> {
  const model = ctx.round?.data;
  if (!model?.capped) return;
  ctx.view.board.calm();
  await step(ctx, 'announce', ctx.view.shows.topWin(model.capAmount), { about: 'top-win', label: 'top win', x: model.capAmount });
}
