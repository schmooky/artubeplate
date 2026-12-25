// The winning paylines, drawn over the board while a win shows: one stepped bar a line, low in
// its cells so the ids stay readable. Rectangles only, like everything else on the board.

import { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import type { Cell } from '../game/model';
import { CELL } from '../layout';
import { INK, STROKE } from '../theme';
import { centre } from './board-grid';

/** How far under a cell's middle the bar runs, and how far past the first and last cell it reaches. */
const DROP = CELL.size * 0.37;
const REACH = CELL.size * 0.4;

export class Lines extends Container {
  private readonly g = new SilkGraphics();
  /** Lines on show. */
  count = 0;

  constructor() {
    super({ label: 'lines' });
    this.addChild(this.g);
  }

  /** Draw one bar through each list of cells (a win's positions, reel by reel). */
  show(lines: readonly (readonly Cell[])[]): void {
    this.g.clear();
    const drawn = lines.filter((cells) => cells.length > 0);
    this.count = drawn.length;
    // Every bar's dark edge first, then every bar: a bar is never cut by the edge of another.
    for (const [grow, color] of [
      [6, INK.ground],
      [0, INK.lime],
    ] as const) {
      for (const cells of drawn) this.bar(cells, STROKE.line + grow, color);
    }
  }

  clear(): void {
    this.g.clear();
    this.count = 0;
  }

  private bar(cells: readonly Cell[], thick: number, color: number): void {
    const points = [...cells].sort((a, b) => a.reel - b.reel).map((c) => ({ x: centre(c).x, y: centre(c).y + DROP }));
    const half = thick / 2;
    const rect = (x0: number, y0: number, x1: number, y1: number): void => {
      this.g.rect(Math.min(x0, x1) - half, Math.min(y0, y1) - half, Math.abs(x1 - x0) + thick, Math.abs(y1 - y0) + thick).fill(color);
    };
    const first = points[0]!;
    const last = points[points.length - 1]!;
    rect(first.x - REACH, first.y, first.x, first.y);
    rect(last.x, last.y, last.x + REACH, last.y);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      const mid = (a.x + b.x) / 2;
      // Along the row, down or up between the two reels, along the next row.
      rect(a.x, a.y, mid, a.y);
      rect(mid, a.y, mid, b.y);
      rect(mid, b.y, b.x, b.y);
    }
  }
}
