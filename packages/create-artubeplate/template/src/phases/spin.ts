// One spin: the reels land on the book's board, then its cascades play in order until the book
// has no more. The same for the round's spin and for each free spin.

import type { Spin } from '../game/model';
import { CASCADE } from '../timing';
import { playCascade } from './cascade';
import { step, type Ctx } from './types';

/**
 * `need`: the scatters that start (or add) free spins here; with one fewer down, the reels still
 * to stop tease. The spin itself is already turning (`scene.onSpinStart`, or the caller's
 * `board.spin()`); a round watched again starts it in `land`.
 */
export async function playSpin(ctx: Ctx, spin: Spin, need: number): Promise<void> {
  const scene = ctx.view;
  await step(ctx, 'reels', scene.board.land(spin.board, spin.frames, need));
  if (!spin.cascades.length) {
    await scene.pace.wait(CASCADE.dry);
    return;
  }
  for (const cascade of spin.cascades) await playCascade(ctx, cascade);
  scene.board.calm();
  scene.winBox.detail('');
}
