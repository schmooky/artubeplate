// Boards as data: the math's `[reel][row]` grids turned into what pixi-reels takes, the board the
// game opens on, and where a cell sits. Pure functions, no drawing.

import type { ColumnTarget } from 'pixi-reels';
import type { Board as Grid, Cell, WildPos } from '../game/model';
import { BED, CELL } from '../layout';

/** What a cell's payload says (`ColumnTarget.data`): the wild there carries a multiplier. */
export interface CellData {
  mult?: number;
}

/** The board's shape and its symbols. */
export interface Shape {
  reels: number;
  rows: number;
  /** Every symbol id of the math, and which of them are the wild and the scatter ('' for none). */
  ids: string[];
  wild: string;
  scatter: string;
}

export const at = (cells: readonly Cell[], reel: number, row: number): boolean => cells.some((c) => c.reel === reel && c.row === row);

/** A board as pixi-reels takes it. An id the config does not list is shown as the first symbol. */
export function toGrid(shape: Shape, board: Grid, wilds: readonly WildPos[] = []): ColumnTarget[] {
  const known = shape.ids;
  return Array.from({ length: shape.reels }, (_, reel) => {
    const col = board[reel] ?? [];
    return {
      visible: Array.from({ length: shape.rows }, (_, row) => (known.includes(col[row] ?? '') ? col[row]! : known[0]!)),
      data: Array.from({ length: shape.rows }, (_, row): CellData | undefined => {
        const mult = wilds.find((w) => w.reel === reel && w.row === row)?.mult ?? 1;
        return mult > 1 ? { mult } : undefined;
      }),
    };
  });
}

/** The board before the first spin: no wild, no scatter, and nothing on reel 2 that reel 1 shows. */
export function idleBoard(shape: Shape): Grid {
  const pay = shape.ids.filter((id) => id !== shape.wild && id !== shape.scatter);
  const ids = pay.length ? pay : shape.ids;
  return Array.from({ length: shape.reels }, (_, reel) => Array.from({ length: shape.rows }, (_, row) => ids[((reel % 2) * shape.rows + row + Math.floor(reel / 2)) % ids.length]!));
}

/** The middle of a cell, in the board's own units. */
export const centre = (c: Cell): { x: number; y: number } => ({
  x: BED + c.reel * (CELL.size + CELL.gap) + CELL.size / 2,
  y: BED + c.row * (CELL.size + CELL.gap) + CELL.size / 2,
});
