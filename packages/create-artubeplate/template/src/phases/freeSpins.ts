// The free spins: the scatters celebrate, the card states the award, the spins play with the
// second trail and the counter, a retrigger adds its spins, and the total closes it.
//
// `from` is the free spin to start at: 1 for a feature played from its trigger; higher when a
// round is picked up after a reload (the trigger and the card are not shown again).

import { clearProgress, saveProgress } from '../game/progress';
import type { FreeRound, FreeSpin } from '../game/model';
import { FEATURE } from '../timing';
import { finish, topWin } from './finish';
import { playSpin } from './spin';
import { running, unattended, type Ctx } from './types';

export async function playFreeSpins(ctx: Ctx, free: FreeRound, from = 1): Promise<void> {
  const scene = ctx.view;
  const { board, pace, shows, facts } = scene;
  const model = ctx.round!.data;
  const roundId = ctx.round!.roundId;
  const before = (spin: FreeSpin | undefined): { total: number; won: number } => ({
    total: spin?.spinsTotal ?? free.totalSpins,
    won: model.base.win + (spin?.featureWin ?? 0),
  });
  let { total, won } = before(free.spins[from - 2]);

  ctx.turbo.feature(true);
  if (from <= 1) {
    ctx.audio?.play('scatter', { bus: 'symbols' });
    await board.celebrate(free.cells);
    await pace.wait(FEATURE.trigger);
  }
  // The bar swaps the round button for the feature's counter and total; the bet is locked.
  ctx.hud.setTotalWin(running(ctx, won));
  ctx.hud.setFreeSpins(Math.max(0, total - (from - 1)));
  ctx.hud.setHudState('featurePlay');
  ctx.audio?.music('bonus');
  scene.setMode('free');
  board.calm();
  scene.spins.show(Math.max(0, from - 1), total);
  scene.winBar.set(running(ctx, won));
  if (from <= 1) await shows.freeSpins({ spins: free.totalSpins, scatters: free.count, scatterId: facts.scatter, trail: facts.trail.free }, unattended(ctx));

  for (const spin of free.spins) {
    if (spin.index < from) continue;
    saveProgress(roundId, spin.index);
    // A speed the player chose during the last spin counts from this one.
    ctx.turbo.spin();
    scene.newSpin();
    scene.spins.show(spin.index, total);
    ctx.hud.setFreeSpins(Math.max(0, total - spin.index));
    board.spin();
    await playSpin(ctx, spin, facts.retrigger);
    won = model.base.win + spin.featureWin;
    ctx.hud.setTotalWin(running(ctx, won));
    if (spin.retrigger) {
      await board.celebrate(spin.retrigger.cells);
      total = spin.spinsTotal;
      scene.spins.show(spin.index, total, true);
      ctx.hud.setFreeSpins(spin.spinsLeft);
      await shows.retrigger(spin.retrigger.add, spin.retrigger.count, facts.scatter);
      board.calm();
    }
    await pace.wait(FEATURE.between);
  }

  await topWin(ctx);
  // The total is the platform's credited win for the round.
  await shows.total(ctx.round!.totalWin, `IN ${scene.spins.played} FREE ${scene.spins.played === 1 ? 'SPIN' : 'SPINS'}`, unattended(ctx));
  clearProgress();
  scene.setMode('base');
  scene.newSpin();
  ctx.hud.setFreeSpins(0);
  ctx.hud.setHudState('play');
  ctx.turbo.feature(false);
  ctx.audio?.music('base');
  await finish(ctx, { bigWin: false });
}
