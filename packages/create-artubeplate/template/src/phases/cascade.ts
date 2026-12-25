// One paying cascade, start to finish: its wins show, the winners leave (a framed one turns Wild
// where it stands), the columns fall and fill, and the trail moves to the step the next win is
// paid at. A round that ended on these wins (the cap) stops after the show: nothing falls.

import type { Cascade } from '../game/model';
import { CASCADE } from '../timing';
import { showWins } from './wins';
import type { Ctx } from './types';

export async function playCascade(ctx: Ctx, c: Cascade): Promise<void> {
  const scene = ctx.view;
  scene.cascade = c.index;
  // The step these wins are paid at is lit already (the cascade before lit it); a resumed round lights it here.
  void scene.trail.light(c.step);
  await ctx.step('wins', () => showWins(ctx, c), { count: c.wins.length, cascade: c.index, multiplier: c.multiplier });
  if (!c.refilled) {
    scene.board.calm();
    return;
  }
  await ctx.step('cascade', () => fall(ctx, c), { label: `cascade ${c.index}`, toWild: c.toWild.length });
}

/** The winners leave (a framed one turns Wild), the columns fall and fill, the trail moves on. */
async function fall(ctx: Ctx, c: Cascade): Promise<void> {
  const scene = ctx.view;
  if (c.toWild.length) ctx.audio?.play('scatter', { bus: 'symbols', pitch: 0.8 });
  await scene.board.leave(c.leave, c.toWild);
  await Promise.all([scene.board.refill(c.leave, c.after, c.framesAfter), scene.trail.light(c.step + 1)]);
  await scene.pace.wait(CASCADE.settle);
}
