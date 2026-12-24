// The board: a pixi-reels reel set of type blocks, and the verbs a cascade needs. The first
// board of a spin arrives as a reel spin (so the scatters can tease and a slam can land it);
// everything after is a tumble: winners leave, the columns fall, new symbols drop in.
//
// The round's phases call these in order and await each:
//
//   spin() / land(board)     the reel spin and its stop
//   light(cells)             the winners pulse in step, the rest step back
//   leave(cells, toWild)     the winners pop; a framed one turns Wild where it stands
//   refill(cells, after)     the columns fall and fill
//
// A slam (`hurry`) lands whatever is moving. Nothing here knows about money or the round.

import { Container, type Ticker } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { ReelSetBuilder, anticipationForScatters, type ColumnTarget, type ReelSet } from 'pixi-reels';
import type { AudioPort } from '@artubeplate/core';
import { slamReels } from '@artubeplate/core/scenes';
import type { Board as Grid, Cell } from '../game/model';
import { BED, CELL, gridSize } from '../layout';
import type { Pace } from '../pace';
import { INK, STROKE } from '../theme';
import { DROP_STEP_MS, REELS, SPEED_BY_LEVEL, TEASE, TUMBLE } from '../timing';
import { wireBoardAudio } from './board-audio';
import { Stamp } from './Stamp';
import type { Mode } from './Trail';
import { TypeSymbol, type CellData } from './TypeSymbol';

export interface BoardOptions {
  reels: number;
  rows: number;
  /** Every symbol id of the math, and which of them are the wild and the scatter. */
  ids: string[];
  wild: string;
  scatter: string;
  pace: Pace;
  ticker: Ticker;
  audio: AudioPort | null;
}

const FRAMED: CellData = { framed: true };
const at = (cells: readonly Cell[], reel: number, row: number): boolean => cells.some((c) => c.reel === reel && c.row === row);

export class Board extends Container {
  readonly reels: ReelSet;
  readonly stamp: Stamp;
  /** The board's size in design units, bed included. */
  readonly size: { w: number; h: number };
  private readonly plate = new SilkGraphics();
  private readonly pace: Pace;
  private readonly ticker: Ticker;
  private readonly o: BoardOptions;
  /** The reel spin in flight, and the refill in flight (aborting it lands it). */
  private pending: Promise<unknown> | null = null;
  private falling: AbortController | null = null;
  private readonly teasing: TypeSymbol[] = [];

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
      .symbolSize(CELL.w, CELL.h)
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
      .tumble(TUMBLE)
      .initialFrame(this.toGrid(this.idleBoard(), []))
      .ticker(options.ticker)
      .build();
    const reels = this.reels as unknown as Container;
    reels.position.set(BED, BED);
    this.stamp = new Stamp(options.pace);
    this.addChild(this.plate, reels, this.stamp);
    this.setMode('base');
    wireBoardAudio(this.reels, options.audio, options.scatter);
    // The scatters already down blink while a later reel teases.
    this.reels.events.on('anticipation:reel', (info: { reelIndex: number }) => this.teaseScatters(info.reelIndex));
    this.reels.events.on('spin:allLanded', () => this.stopTease());
    this.reels.events.on('spin:aborted', () => this.stopTease());
  }

  /** The bed's edge takes the feature's colour. */
  setMode(mode: Mode): void {
    const { w, h } = this.size;
    this.plate.clear().rect(0, 0, w, h).fill(0x090a06).rect(0, 0, w, h).stroke({ width: STROKE.hair, color: mode === 'free' ? INK.fuchsia : INK.rule, alignment: 'inside' });
  }

  // ── the reel spin ──────────────────────────────────────────────────────────
  /** Start the reels (the core calls it the moment a round begins, before the server answers). */
  spin(): void {
    if (this.pending) return;
    this.calm();
    this.applySpeed();
    this.reels.setDropOrder(null);
    this.pending = this.reels.spin({ mode: 'standard' });
    this.pending.catch(() => {}); // an aborted spin rejects; `abort` and `land` deal with it
  }

  /** The round was not played: the reels go back to the board they left. */
  async abort(): Promise<void> {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    this.reels.abortSpin(new Error('the round was not played'));
    await pending.catch(() => {});
  }

  /**
   * Land the reels on `board`. `need` is how many scatters start the feature here: once one fewer
   * is down, the reels still to stop tease in turn (at normal speed only).
   */
  async land(board: Grid, frames: readonly Cell[], need: number): Promise<void> {
    if (!this.pending) this.spin();
    const grid = this.toGrid(board, frames);
    this.reels.setResult(grid);
    if (this.pace.level === 0 && !this.pace.skipped && need > 1) {
      const tease = anticipationForScatters(grid, { symbol: this.o.scatter, trigger: need - 1 });
      if (tease.length) this.reels.setAnticipation(tease, { stagger: 'sequential', slowdown: TEASE.slowdown, duration: TEASE.holdMs });
    }
    const pending = this.pending;
    await pending;
    if (this.pending === pending) this.pending = null;
  }

  /** Put a board on the reels at once, with no spin (a round resumed after a reload). */
  show(board: Grid, frames: readonly Cell[]): void {
    this.calm();
    this.reels.restore({ grid: this.toGrid(board, frames), pins: [] });
  }

  // ── a cascade ──────────────────────────────────────────────────────────────
  /** The winners pulse together and stay lit; every other symbol steps back. */
  async light(cells: readonly Cell[]): Promise<void> {
    const plays: Promise<void>[] = [];
    this.each((symbol, reel, row) => {
      if (at(cells, reel, row)) plays.push(symbol.win());
      else void symbol.dim();
    });
    await Promise.all(plays);
  }

  /** The winners leave. A framed one turns into the Wild instead, and the reel is told once it has. */
  async leave(leave: readonly Cell[], toWild: readonly Cell[]): Promise<void> {
    const turns = toWild.map((c) => this.symbolAt(c.reel, c.row).toWild(this.o.wild));
    this.each((symbol, reel, row) => {
      if (!at(leave, reel, row) && !at(toWild, reel, row)) void symbol.undim();
    });
    await Promise.all([this.reels.destroySymbols(leave.map((c) => ({ reel: c.reel, cell: c.row }))), ...turns]);
    for (const c of toWild) this.reels.setSymbolAt(c.reel, c.row, this.o.wild);
  }

  /** The columns fall and new symbols drop in: `after` is the whole board that results. */
  async refill(left: readonly Cell[], after: Grid, frames: readonly Cell[]): Promise<void> {
    this.applySpeed();
    this.reels.setDropOrder('ltr', DROP_STEP_MS * Math.min(1, this.pace.speed));
    const falling = new AbortController();
    this.falling = falling;
    try {
      await this.reels.refill({ winners: left.map((c) => ({ reel: c.reel, cell: c.row })), grid: this.toGrid(after, frames), signal: falling.signal });
    } finally {
      if (this.falling === falling) this.falling = null;
    }
  }

  /** The scatters that start the free spins punch together; the rest step back. */
  async celebrate(cells: readonly Cell[]): Promise<void> {
    const plays: Promise<void>[] = [];
    this.each((symbol, reel, row) => {
      if (at(cells, reel, row)) plays.push(symbol.celebrate());
      else void symbol.dim();
    });
    await Promise.all(plays);
  }

  /** Every symbol back to its still block: nothing lit, nothing dimmed, no amount on the board. */
  calm(): void {
    this.stopTease();
    this.each((symbol) => symbol.rest());
    this.stamp.drop();
  }

  /** A slam: the reels land now, a refill in flight lands now. (Symbol animations end with the pace.) */
  hurry(): void {
    if (this.pending) slamReels(this.reels, this.ticker, { spinning: true });
    this.falling?.abort();
    this.stopTease();
  }

  /** Every symbol on the board is a still block (what a round must leave behind, skipped or not). */
  get atRest(): boolean {
    let rest = !this.moving;
    this.each((symbol) => {
      if (!symbol.resting) rest = false;
    });
    return rest;
  }

  /** The reels are turning or falling. */
  get moving(): boolean {
    return !!this.pending || !!this.falling;
  }

  // ── geometry ───────────────────────────────────────────────────────────────
  /** The middle of a set of cells, in the board's own units (where the amount is stamped). */
  middleOf(cells: readonly Cell[]): { x: number; y: number } {
    let x = 0;
    let y = 0;
    for (const c of cells) {
      x += BED + c.reel * (CELL.w + CELL.gap) + CELL.w / 2;
      y += BED + c.row * (CELL.h + CELL.gap) + CELL.h / 2;
    }
    const n = Math.max(1, cells.length);
    return { x: x / n, y: y / n };
  }

  /** What the reels show now, as symbol ids (`[reel][row]`). */
  get grid(): string[][] {
    return this.reels.getVisibleGrid();
  }

  // ── internals ──────────────────────────────────────────────────────────────
  private symbolAt(reel: number, row: number): TypeSymbol {
    return this.reels.getReel(reel).getSymbolAt(row) as TypeSymbol;
  }

  private each(fn: (symbol: TypeSymbol, reel: number, row: number) => void): void {
    for (let reel = 0; reel < this.o.reels; reel++) for (let row = 0; row < this.o.rows; row++) fn(this.symbolAt(reel, row), reel, row);
  }

  /** The reel tempo of the turbo level; after a slam, the fastest. */
  private applySpeed(): void {
    this.reels.setSpeed(SPEED_BY_LEVEL[this.pace.skipped ? 2 : Math.min(2, this.pace.level)] ?? 'normal');
  }

  private teaseScatters(teasingReel: number): void {
    for (let reel = 0; reel < teasingReel; reel++)
      for (let row = 0; row < this.o.rows; row++) {
        const symbol = this.symbolAt(reel, row);
        if (symbol.symbolId !== this.o.scatter || this.teasing.includes(symbol)) continue;
        this.teasing.push(symbol);
        void symbol.tease();
      }
  }

  private stopTease(): void {
    for (const symbol of this.teasing) symbol.stopTease();
    this.teasing.length = 0;
  }

  /** A board as pixi-reels takes it: the ids per reel, and each framed cell's payload. */
  private toGrid(board: Grid, frames: readonly Cell[]): ColumnTarget[] {
    const known = this.o.ids;
    return Array.from({ length: this.o.reels }, (_, reel) => {
      const col = board[reel] ?? [];
      return {
        visible: Array.from({ length: this.o.rows }, (_, row) => (known.includes(col[row] ?? '') ? col[row]! : known[0]!)),
        data: Array.from({ length: this.o.rows }, (_, row) => (at(frames, reel, row) ? FRAMED : undefined)),
      };
    });
  }

  /**
   * The board before the first spin: stacks of two, no wild, no scatter, and nothing on reel 2
   * that reel 1 shows, so it never looks like a win nobody was paid.
   */
  private idleBoard(): Grid {
    const pay = this.o.ids.filter((id) => id !== this.o.wild && id !== this.o.scatter);
    const half = Math.max(1, Math.floor(pay.length / 2));
    return Array.from({ length: this.o.reels }, (_, reel) =>
      Array.from({ length: this.o.rows }, (_, row) => pay[((reel % 2) * half + ((reel * 2 + Math.floor((row + reel) / 2)) % half)) % pay.length] ?? pay[0]!),
    );
  }
}
