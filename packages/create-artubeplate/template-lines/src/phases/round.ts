// The round, as two phases of the core's machine. `present` plays the round's spin, its respins
// and the scatter pay. A round with free spins hands over to `present-free`.
//
//   stage.ts       one stop of the reels and its line wins, and the scatter pay
//   freeSpins.ts   card, spins, retrigger, total
//   finish.ts      top win, big win, settle
//
// The round is a list of steps, one after another, each a `ctx.step(name, work)`:
//
//   reels      the reels land                        a press lands them at once
//   wins       the winning lines light and count     a press ends the show
//   respin     the reels that change spin again      a press lands them at once
//   trigger    the scatters that start the feature   a press ends it
//   screen     a card that waits (award, total)      a press closes it
//   announce   a card on a timer (retrigger, top)    a press closes it
//   bigwin     the big win card                      a press closes it
//
// One press ends the step in play and nothing more (docs/STEPS.md). To add a moment to the round,
// write one more `await ctx.step('name', () => ...)` where it belongs.
//
// Nothing here computes a result: the book says what happened and the platform says what it paid.

import type { Phase } from '@artubeplate/core';
import type { SpinModel } from '../game/model';
import type { Scene } from '../scene/Scene';
import { finish, topWin } from './finish';
import { playFreeSpins } from './freeSpins';
import { playScatter, playStage } from './stage';

type P = Phase<SpinModel, Scene, unknown>;

export function makePhases(): P[] {
  /** Set by `present` for `present-free`: what the round won before its free spins, in bets. */
  let won = 0;

  const present: P = {
    name: 'present',
    async enter(ctx) {
      const model = ctx.round?.data;
      if (!model) {
        await ctx.fsm.transition('settle');
        return;
      }
      won = await playStage(ctx, model.base, 0);
      for (const respin of model.respins) won = await playStage(ctx, respin, won, 'respin');
      const free = model.free?.spins.length ? model.free : null;
      if (model.scatter) won = await playScatter(ctx, model.scatter, won, !!free);
      if (free) {
        await ctx.fsm.transition('present-free');
        return;
      }
      await topWin(ctx);
      await finish(ctx);
    },
  };

  const presentFree: P = {
    name: 'present-free',
    async enter(ctx) {
      const free = ctx.round?.data.free;
      if (!free) {
        await finish(ctx);
        return;
      }
      await playFreeSpins(ctx, free, won);
    },
  };

  return [present, presentFree];
}
