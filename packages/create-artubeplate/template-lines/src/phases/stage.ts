// One stop of the reels and what it pays: the reels land on the book's board, the winning lines
// light and the win box counts up. The same for the round's spin, a respin and each free spin.
// `won` is what the round has won before this stop, in bets, and the new total comes back.

import type { ScatterHit, Stage } from '../game/model';
import { FEATURE, WINS } from '../timing';
import { running, type Ctx } from './types';

/** `kind`: the round's spin and a free spin are `reels`, a respin holds the reels that do not change. */
export async function playStage(ctx: Ctx, stage: Stage, won: number, kind: 'reels' | 'respin' = 'reels'): Promise<number> {
  const { board, pace, winBox } = ctx.view;
  await ctx.step(kind, () => (kind === 'respin' ? board.respin(stage.board, stage.wilds) : board.land(stage.board, stage.wilds)));
  if (!stage.wins.length) {
    await pace.wait(WINS.dry);
    return won;
  }
  const total = won + stage.wins.reduce((sum, w) => sum + w.win, 0);
  await ctx.step(
    'wins',
    async () => {
      ctx.audio?.play('winline', { bus: 'wins' });
      await Promise.all([board.light(stage.wins), winBox.countTo(running(ctx, total))]);
      // Read at any speed: turbo cannot take a win off the screen unseen.
      await pace.beat(WINS.hold, WINS.floor);
    },
    { count: stage.wins.length },
  );
  board.calm();
  return total;
}

/** The scatters punch and their pay counts in. `starts`: they also start the free spins. */
export async function playScatter(ctx: Ctx, hit: ScatterHit, won: number, starts: boolean): Promise<number> {
  const { board, pace, winBox } = ctx.view;
  const total = won + hit.win;
  await ctx.step(
    starts ? 'trigger' : 'wins',
    async () => {
      ctx.audio?.play('scatter', { bus: 'symbols' });
      await Promise.all([board.celebrate(hit.cells), hit.win > 0 ? winBox.countTo(running(ctx, total)) : null]);
      await pace.wait(FEATURE.trigger);
    },
    { label: 'scatter', count: hit.count },
  );
  board.calm();
  return total;
}
