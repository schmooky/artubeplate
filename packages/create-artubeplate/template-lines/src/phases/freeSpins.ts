// The free spins: the card states the award and waits, the spins play with the counter, a
// retrigger adds its spins, and the total closes it. `won` is what the round won before them.

import type { FreeRound } from '../game/model';
import { FEATURE } from '../timing';
import { t } from '../words';
import { finish, topWin } from './finish';
import { playStage } from './stage';
import { running, unattended, type Ctx } from './types';

export async function playFreeSpins(ctx: Ctx, free: FreeRound, won: number): Promise<void> {
  const scene = ctx.view;
  const { board, pace, shows, spins } = scene;
  let total = free.totalSpins;
  let played = 0;

  ctx.turbo.feature(true);
  const auto = unattended(ctx);
  const entered = ctx.timeline?.step('bonus:enter');
  // The bar swaps the round button for the feature's counter and total. The bet is locked.
  ctx.hud.setTotalWin(running(ctx, won));
  ctx.hud.setFreeSpins(total);
  ctx.hud.setHudState('featurePlay');
  ctx.audio?.music('bonus');
  spins.show(0, total);
  // The card is the announcer and the screen that waits, in one: both are named.
  const announced = ctx.timeline?.step('announce', { about: 'free-spins', count: total, label: 'free spins' });
  await ctx.step('screen', () => shows.freeSpins(total, auto), { label: 'free spins card', waits: auto ? 'timer' : 'player' });
  announced?.();
  entered?.();

  for (const spin of free.spins) {
    played++;
    // A speed the player chose during the last spin counts from this one.
    ctx.turbo.spin();
    spins.show(played, total);
    ctx.hud.setFreeSpins(Math.max(0, total - played));
    board.spin();
    const spun = ctx.timeline?.step('spin', { label: `free spin ${played}` });
    won = await playStage(ctx, spin, won);
    ctx.hud.setTotalWin(running(ctx, won));
    if (scene.facts.sticky) board.hold(spin.wilds);
    const add = spin.retrigger;
    if (add > 0) {
      await ctx.step(
        'announce',
        async () => {
          total += add;
          spins.show(played, total, true);
          ctx.hud.setFreeSpins(Math.max(0, total - played));
          await shows.retrigger(add);
        },
        { about: 'retrigger', count: add, label: 'retrigger' },
      );
    }
    await pace.wait(FEATURE.between);
    spun?.();
  }

  board.release();
  await topWin(ctx);
  // The total is the platform's credited win for the round.
  const left = ctx.timeline?.step('bonus:exit');
  const totalWon = ctx.round!.totalWin;
  const note = t(played === 1 ? 'game.inSpins.one' : 'game.inSpins.other', { count: played });
  await ctx.step('screen', () => shows.total(totalWon, note, auto), { label: 'total win', about: 'total-win', amount: totalWon, waits: auto ? 'timer' : 'player' });
  spins.hide();
  ctx.hud.setFreeSpins(0);
  ctx.hud.setHudState('play');
  ctx.turbo.feature(false);
  ctx.audio?.music('base');
  left?.();
  await finish(ctx, { bigWin: false });
}
