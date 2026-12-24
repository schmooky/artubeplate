// The round, as two phases of the core's machine. `present` plays the round's spin and its
// cascades; a round with free spins hands over to `present-free`. Each stage is a file of its own:
//
//   spin.ts        the reels land, the cascades run
//   cascade.ts     one cascade: show, leave, fall, the trail steps
//   wins.ts        what a win looks like on screen
//   freeSpins.ts   trigger, card, spins, retrigger, total
//   finish.ts      top win, big win, settle
//
// Nothing here computes a result: the book says what happened and the platform says what it paid.

import type { Phase } from '@artubeplate/core';
import type { SpinModel } from '../game/model';
import { loadProgress } from '../game/progress';
import type { Scene } from '../scene/Scene';
import { finish, topWin } from './finish';
import { playFreeSpins } from './freeSpins';
import { playSpin } from './spin';

type P = Phase<SpinModel, Scene, unknown>;

export function makePhases(): P[] {
  /** Set by `present` for `present-free`: the free spin to start at. */
  let from = 1;

  const present: P = {
    name: 'present',
    async enter(ctx) {
      const scene = ctx.view;
      const model = ctx.round?.data;
      if (!model) {
        await ctx.fsm.transition('settle');
        return;
      }
      // A round watched again after a reload in its free spins picks up where the player was.
      from = ctx.round?.replay && model.free ? Math.min(loadProgress(ctx.round.roundId), model.free.spins.length) || 1 : 1;
      if (from > 1) {
        scene.newSpin();
        scene.board.show(model.base.finalBoard, model.base.finalFrames);
      } else await playSpin(ctx, model.base, scene.facts.trigger);
      if (model.free?.spins.length) {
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
      await playFreeSpins(ctx, free, from);
    },
  };

  return [present, presentFree];
}
