// The board: a pixi-reels reel set of type blocks, and the verbs a lines round needs. The
// round's phases call these in order and await each:
//
//   spin() / land(board)     the reel spin and its stop
//   respin(board)            the reels that change spin again, the others hold
//   light(wins)              the winners pulse, the rest step back, the lines are drawn
//   celebrate(cells)         the scatters punch
//   hold(wilds) / release()  sticky wilds stay through the free spins
//
// A press (`hurry`) lands the reels. Nothing here knows about money or the round.

import { Container, type Ticker } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { ReelSetBuilder, type ReelSet } from 'pixi-reels';
import type { AudioPort } from '@artubeplate/core';
import { slamReels } from '@artubeplate/core/scenes';
import type { Board as Grid, Cell, WildPos, WinLine } from '../game/model';
import { BED, CELL, gridSize } from '../layout';
import type { Pace } from '../pace';
import { INK, STROKE } from '../theme';
import { REELS, SPEED_BY_LEVEL } from '../timing';
import { wireBoardAudio } from './board-audio';
import { at, idleBoard, toGrid, type Shape } from './board-grid';
import { Lines } from './Lines';
import { TypeSymbol } from './TypeSymbol';

export interface BoardOptions extends Shape {
  pace: Pace;
  ticker: Ticker;
  audio: AudioPort | null;
}

export class Board extends Container {
  readonly reels: ReelSet;
  readonly lines = new Lines();
  /** The board's size in design units, bed included. */
  readonly size: { w: number; h: number };
  private readonly pace: Pace;
  private readonly ticker: Ticker;
  private readonly o: BoardOptions;
  /** The reel spin in flight. */
  private pending: Promise<unknown> | null = null;
  /** Cells a sticky wild is held on, as `reel,row`. */
  private readonly held = new Set<string>();

  constructor(options: BoardOptions) {
    super({ label: 'board' });
    this.o = options;
    this.pace = options.pace;
    this.ticker = options.ticker;
    const grid = gridSize(options.reels, options.rows);
    this.size = { w: grid.w + 2 * BED, h: grid.h + 2 * BED };
    this.reels = new ReelSetBuilder()
      .reels(options.reels)
      .visibleCells(options.rows)
      .symbolSize(CELL.size, CELL.size)
      .symbolGap(CELL.gap, CELL.gap)
      // Declaring a profile replaces the built-in set: all three the turbo levels map to.
      .speed('normal', REELS.normal)
      .speed('turbo', REELS.turbo)
      .speed('superTurbo', REELS.superTurbo)
      // The core owns the round's clock: pixi-reels' own watchdog would void a round the server still answers.
      .spinTimeout(null)
      .symbols((r) => {
        for (const id of options.ids) r.register(id, TypeSymbol, { pace: options.pace });
      })
      // What scrolls past while the reels spin: the paying symbols, few wilds, fewer scatters.
      .weights(Object.fromEntries(options.ids.map((id) => [id, id === options.scatter ? 1 : id === options.wild ? 2 : 10])))
      .initialFrame(toGrid(options, idleBoard(options)))
      .ticker(options.ticker)
      .build();
    const reels = this.reels as unknown as Container;
    reels.position.set(BED, BED);
    const { w, h } = this.size;
    const plate = new SilkGraphics().rect(0, 0, w, h).fill(INK.bed).rect(0, 0, w, h).stroke({ width: STROKE.hair, color: INK.rule, alignment: 'inside' });
    this.addChild(plate, reels, this.lines);
    wireBoardAudio(this.reels, options.audio, options.scatter);
  }

  /** Start the reels (the core calls it the moment a round begins, before the server answers). `hold`: reels that stay. */
  spin(hold: number[] = []): void {
    if (this.pending) return;
    this.calm();
    this.reels.setSpeed(SPEED_BY_LEVEL[this.pace.skipped ? 2 : Math.min(2, this.pace.level)] ?? 'normal');
    this.pending = this.reels.spin(hold.length ? { holdReels: hold } : {});
    this.pending.catch(() => {}); // an aborted spin rejects. `abort` and `land` deal with it
  }

  /** The round was not played: the reels go back to the board they left. */
  async abort(): Promise<void> {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    this.reels.abortSpin(new Error('the round was not played'));
    await pending.catch(() => {});
  }

  /** Land the reels on `board`. `wilds` carry the multipliers written on the wild blocks. */
  async land(board: Grid, wilds: readonly WildPos[] = []): Promise<void> {
    if (!this.pending) this.spin();
    this.reels.setResult(toGrid(this.o, board, wilds));
    const pending = this.pending;
    await pending;
    if (this.pending === pending) this.pending = null;
  }

  /** A respin: the reels whose symbols do not change hold, the others spin to `board`. */
  respin(board: Grid, wilds: readonly WildPos[] = []): Promise<void> {
    const now = this.grid;
    const next = toGrid(this.o, board);
    const hold = next.flatMap((col, reel) => (col.visible.every((id, row) => id === now[reel]?.[row]) ? [reel] : []));
    if (!this.pending) this.spin(hold.length < this.o.reels ? hold : []);
    return this.land(board, wilds);
  }

  /** The winners pulse together and stay lit, every other symbol steps back, the lines are drawn. */
  async light(wins: readonly WinLine[]): Promise<void> {
    const cells = wins.flatMap((w) => w.cells);
    this.lines.show(wins.map((w) => w.cells));
    await this.punch(cells, (symbol) => symbol.win());
  }

  /** The scatters punch together, the rest step back. */
  celebrate(cells: readonly Cell[]): Promise<void> {
    return this.punch(cells, (symbol) => symbol.celebrate());
  }

  /** Sticky wilds: each stays on its cell through the spins that follow, until `release`. */
  hold(wilds: readonly Cell[]): void {
    if (!this.o.wild) return;
    for (const c of wilds) {
      const key = `${c.reel},${c.row}`;
      if (this.held.has(key)) continue;
      this.held.add(key);
      this.reels.pin(c.reel, c.row, this.o.wild);
    }
  }

  release(): void {
    for (const key of this.held) {
      const [reel, row] = key.split(',').map(Number);
      this.reels.unpin(reel!, row!);
    }
    this.held.clear();
  }

  /** Every symbol back to its still block: nothing lit, nothing dimmed, no line on the board. */
  calm(): void {
    this.each((symbol) => symbol.rest());
    this.lines.clear();
  }

  /** A press: the reels land now. (Symbol animations end with the pace.) */
  hurry(): void {
    if (this.pending) slamReels(this.reels, this.ticker, { spinning: true });
  }

  /** Every symbol on the board is a still block (what a round must leave behind, hurried or not). */
  get atRest(): boolean {
    let rest = !this.pending && this.lines.count === 0;
    this.each((symbol) => {
      if (!symbol.resting) rest = false;
    });
    return rest;
  }

  /** The reels are turning. */
  get moving(): boolean {
    return !!this.pending;
  }

  /** What the reels show now, as symbol ids (`[reel][row]`). */
  get grid(): string[][] {
    return this.reels.getVisibleGrid();
  }

  private async punch(cells: readonly Cell[], play: (symbol: TypeSymbol) => Promise<void>): Promise<void> {
    // A book that does not say where a win is: nothing to light, so nothing steps back either.
    if (!cells.length) return;
    const plays: Promise<void>[] = [];
    this.each((symbol, reel, row) => {
      if (at(cells, reel, row)) plays.push(play(symbol));
      else void symbol.dim();
    });
    await Promise.all(plays);
  }

  private each(fn: (symbol: TypeSymbol, reel: number, row: number) => void): void {
    for (let reel = 0; reel < this.o.reels; reel++) for (let row = 0; row < this.o.rows; row++) fn(this.reels.getReel(reel).getSymbolAt(row) as TypeSymbol, reel, row);
  }
}
