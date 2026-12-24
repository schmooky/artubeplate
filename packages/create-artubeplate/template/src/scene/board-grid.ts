// Boards as data: the math's `[reel][row]` grids and cell lists turned into what pixi-reels takes,
// the board the game opens on, and where a set of cells sits. Pure functions, no drawing.

import type { ColumnTarget } from 'pixi-reels';
import type { Board as Grid, Cell } from '../game/model';
import { BED, CELL } from '../layout';

/** What a cell's payload says (`ColumnTarget.data`): the symbol stands in a frame. */
export interface CellData {
  framed?: boolean;
}

/** The board's shape and its symbols. */
export interface Shape {
  reels: number;
  rows: number;
  /** Every symbol id of the math, and which of them are the wild and the scatter. */
  ids: string[];
  wild: string;
  scatter: string;
}

const FRAMED: CellData = { framed: true };

export const at = (cells: readonly Cell[], reel: number, row: number): boolean => cells.some((c) => c.reel === reel && c.row === row);

/** A board as pixi-reels takes it: the ids per reel, and each framed cell's payload. */
export function toGrid(shape: Shape, board: Grid, frames: readonly Cell[]): ColumnTarget[] {
  const known = shape.ids;
  return Array.from({ length: shape.reels }, (_, reel) => {
    const col = board[reel] ?? [];
    return {
      visible: Array.from({ length: shape.rows }, (_, row) => (known.includes(col[row] ?? '') ? col[row]! : known[0]!)),
      data: Array.from({ length: shape.rows }, (_, row) => (at(frames, reel, row) ? FRAMED : undefined)),
    };
  });
}

/**
 * The board before the first spin: stacks of two, no wild, no scatter, and nothing on reel 2
 * that reel 1 shows, so it never looks like a win nobody was paid.
 */
export function idleBoard(shape: Shape): Grid {
  const pay = shape.ids.filter((id) => id !== shape.wild && id !== shape.scatter);
  const half = Math.max(1, Math.floor(pay.length / 2));
  return Array.from({ length: shape.reels }, (_, reel) =>
    Array.from({ length: shape.rows }, (_, row) => pay[((reel % 2) * half + ((reel * 2 + Math.floor((row + reel) / 2)) % half)) % pay.length] ?? pay[0]!),
  );
}

/** The middle of a set of cells, in the board's own units (where the amount is stamped). */
export function middleOf(cells: readonly Cell[]): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const c of cells) {
    x += BED + c.reel * (CELL.w + CELL.gap) + CELL.w / 2;
    y += BED + c.row * (CELL.h + CELL.gap) + CELL.h / 2;
  }
  const n = Math.max(1, cells.length);
  return { x: x / n, y: y / n };
}
