// The wins of one cascade on screen: the winners pulse in step while the rest step back, the
// amount is stamped over them, the win bar counts the round's total up, the ways counter shows
// the ways that won, and the line under the win bar says each win in words (Artube TRC, win details).

import type { Cascade, Cell, WaysWin } from '../game/model';
import { lookOf } from '../theme';
import { CASCADE } from '../timing';
import { count, times } from '../scene/type';
import { money, type Ctx } from './types';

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
  const bet = ctx.round?.bet ?? 0;
  const first = c.wins[0];
  ctx.audio?.play('winline', { bus: 'wins' });
  scene.ways.showWinning(
    c.wins.reduce((sum, w) => sum + w.ways, 0),
    scene.accent,
  );
  if (first) scene.winBar.detail(describe(ctx, first, c.multiplier));
  const at = board.middleOf(cells);
  await Promise.all([board.light(cells), board.stamp.show(money(ctx, c.win), at.x, at.y, board.size.w), scene.winBar.countTo(c.roundWin * bet)]);
  await pace.beat(CASCADE.hold, CASCADE.floor);
  // More than one win: each gets its line, a beat apiece.
  const more = c.wins.slice(1, 1 + CASCADE.maxExtra);
  for (const win of more) {
    scene.winBar.detail(describe(ctx, win, c.multiplier));
    await pace.beat(CASCADE.holdPerWin, CASCADE.floor * 0.6);
  }
  await board.stamp.hide();
}
