// The wins of one cascade on screen: the winners pulse in step while the rest step back and the
// amount is stamped over them (Artube TRC, win details: what won and how much). Then the amount
// falls into the win box, which counts the round's total up.

import type { Cascade, Cell } from '../game/model';
import { CASCADE } from '../timing';
import { money, running, type Ctx } from './types';

/** Every cell that takes part in a win, once. */
export function winningCells(c: Cascade): Cell[] {
  const out: Cell[] = [];
  for (const w of c.wins) for (const p of w.cells) if (!out.some((q) => q.reel === p.reel && q.row === p.row)) out.push(p);
  return out;
}

export async function showWins(ctx: Ctx, c: Cascade): Promise<void> {
  const scene = ctx.view;
  const { pace, board } = scene;
  const cells = winningCells(c);
  ctx.audio?.play('winline', { bus: 'wins' });
  const at = board.middleOf(cells);
  await Promise.all([board.light(cells), board.stamp.show(money(ctx, c.win), at.x, at.y, board.size.w)]);
  await pace.beat(CASCADE.hold, CASCADE.floor);
  // The amount falls into the win box, and the box adds it to the round's total.
  const to = scene.winTarget();
  await board.stamp.fallTo(to.x, to.y);
  await scene.winBox.countTo(running(ctx, c.roundWin));
}
