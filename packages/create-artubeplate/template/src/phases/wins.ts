// The wins of one cascade on screen: the winners pulse in step while the rest step back and the
// amount is stamped over them. Then the amount falls into the win box, which counts the round's
// total up and says each win in words under it (Artube TRC, win details).

import type { Cascade, Cell, WaysWin } from '../game/model';
import { lookOf } from '../theme';
import { CASCADE } from '../timing';
import { count, times } from '../scene/type';
import { money, running, type Ctx } from './types';

/** "§ × 4 · 12 WAYS · ×2 · 2.40" */
export function describe(ctx: Ctx, win: WaysWin, multiplier: number): string {
  const parts = [`${lookOf(win.symbol).glyph} × ${win.count}`, `${count(win.ways)} ${win.ways === 1 ? 'WAY' : 'WAYS'}`];
  if (multiplier > 1) parts.push(times(multiplier));
  parts.push(money(ctx, win.win));
  return parts.join('  ·  ');
}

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
  const first = c.wins[0];
  ctx.audio?.play('winline', { bus: 'wins' });
  const at = board.middleOf(cells);
  await Promise.all([board.light(cells), board.stamp.show(money(ctx, c.win), at.x, at.y, board.size.w)]);
  await pace.beat(CASCADE.hold, CASCADE.floor);
  // The amount falls into the win box, and the box adds it to the round's total.
  const to = scene.winTarget();
  await board.stamp.fallTo(to.x, to.y);
  if (first) scene.winBox.detail(describe(ctx, first, c.multiplier));
  const counted = scene.winBox.countTo(running(ctx, c.roundWin));
  // More than one win: each gets its line, a beat apiece, while the total counts.
  const more = c.wins.slice(1, 1 + CASCADE.maxExtra);
  for (const win of more) {
    await pace.beat(CASCADE.holdPerWin, CASCADE.floor * 0.6);
    scene.winBox.detail(describe(ctx, win, c.multiplier));
  }
  await counted;
}
