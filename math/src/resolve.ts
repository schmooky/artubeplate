// One round of Artube Press, start to end: the opening spin and its cascades, then free spins when 4
// or more scatters are on the board once the cascades stop. With `record` it also writes the
// round's book: the ordered events the client animates (docs/MATH_CONTRACT.md, section 3; the
// template's src/game/model.ts folds them back into a round).
//
// Money is in tenths of the bet. The round stops the moment it reaches the cap.

import {
  REELS, ROWS, CELLS, IDS, S, W, PAYING, TRAIL, WIN_CAP10, trailStep, awardFor, retriggerFor, FS_TRIGGER, FS_RETRIGGER,
  newBoard, spinBoard, evaluate, winningCells, winCells, cascade, scatterCells, countScatters,
  type Board, type ReelSet, type Win,
} from './game';
import type { Reels } from './reels';

export type Mode = 'base' | 'buyfs';
export type Ev = Record<string, unknown> & { type: string };

export interface RoundResult {
  /** The round's win in tenths of the bet, after the cap. */
  win10: number;
  /** What the opening spin paid, and what free spins paid. */
  baseWin10: number;
  freeWin10: number;
  /** Free spins started, and how many scatters started them. */
  feature: boolean;
  triggerScatters: number;
  /** Scatters on the board when the opening spin's cascades stopped. */
  scatters: number;
  freeSpins: number;
  retriggers: number;
  /** Cascades that paid, in the opening spin; the most in any one spin of the round. */
  baseCascades: number;
  maxCascades: number;
  /** A framed symbol turned Wild somewhere in the round. */
  converted: boolean;
  capped: boolean;
  /** The book's events (only with `record`). */
  events: Ev[];
}

const pos = (i: number): { reel: number; row: number } => ({ reel: (i / ROWS) | 0, row: i % ROWS });
const x = (tenths: number): number => tenths / 10; // tenths → x the bet (exact for one decimal)

function boardIds(cells: Uint8Array): string[][] {
  const out: string[][] = [];
  for (let reel = 0; reel < REELS; reel++) {
    const col: string[] = [];
    for (let row = 0; row < ROWS; row++) col.push(IDS[cells[reel * ROWS + row]!]!);
    out.push(col);
  }
  return out;
}
function frameCells(frames: Uint8Array): Array<{ reel: number; row: number }> {
  const out: Array<{ reel: number; row: number }> = [];
  for (let i = 0; i < CELLS; i++) if (frames[i]) out.push(pos(i));
  return out;
}

const hit = new Uint8Array(CELLS);
const board: Board = newBoard();

interface SpinOut {
  win10: number;
  cascades: number;
  converted: boolean;
  capped: boolean;
}

/**
 * Play the board that is already dealt until no win is left. `paid10` is what the round has paid
 * before this spin, so the cap is checked against the whole round.
 */
function playSpin(b: Board, set: ReelSet, trail: readonly number[], gameType: 'base' | 'free', paid10: number, rng: () => number, events: Ev[] | null): SpinOut {
  if (events) {
    const frames = frameCells(b.frames);
    events.push({ type: 'reveal', gameType, board: boardIds(b.cells), ...(frames.length ? { frames } : {}) });
  }
  let win10 = 0;
  let n = 0;
  let converted = false;
  for (;;) {
    const wins = evaluate(b.cells);
    if (!wins.length) break;
    n++;
    const step = trailStep(n);
    const mult = trail[step - 1]!;
    let total = 0;
    for (const w of wins) total += w.pay10 * mult;
    if (events) {
      events.push({
        type: 'winInfo',
        step,
        multiplier: mult,
        totalWin: x(total),
        wins: wins.map((w: Win) => ({ symbol: IDS[w.sym], count: w.count, ways: w.ways, win: x(w.pay10 * mult), mult, positions: winCells(b.cells, w).map(([reel, row]) => ({ reel, row })) })),
      });
    }
    win10 += total;
    if (paid10 + win10 >= WIN_CAP10) return { win10, cascades: n, converted, capped: true };
    winningCells(b.cells, wins, hit);
    if (!converted) for (let i = 0; i < CELLS; i++) if (hit[i] && b.frames[i]) { converted = true; break; }
    const c = cascade(b, hit, set, rng, events !== null);
    if (events && c) {
      events.push({
        type: 'cascade',
        multiplier: trail[trailStep(n + 1) - 1]!,
        ...(c.toWild.length ? { toWild: c.toWild.map(pos) } : {}),
        drops: c.drops.map((col) => col.map((s) => IDS[s]!)),
        ...(c.newFrames.length ? { frames: c.newFrames.map(pos) } : {}),
      });
    }
  }
  return { win10, cascades: n, converted, capped: false };
}

/** A board for a bought round: `count` scatters, one per reel, and no win on it. */
function buyBoard(b: Board, set: ReelSet, count: number, rng: () => number): void {
  for (;;) {
    spinBoard(set, rng, b);
    // Move the scatters to `count` reels drawn at random.
    const reels = [0, 1, 2, 3, 4, 5];
    for (let i = reels.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [reels[i], reels[j]] = [reels[j]!, reels[i]!];
    }
    const chosen = new Set(reels.slice(0, count));
    let ok = true;
    for (let reel = 0; reel < REELS && ok; reel++) {
      let at = -1;
      for (let row = 0; row < ROWS; row++) if (b.cells[reel * ROWS + row] === S) at = row;
      if (chosen.has(reel) && at < 0) {
        const i = reel * ROWS + Math.floor(rng() * ROWS);
        b.cells[i] = S;
        b.frames[i] = 0;
      } else if (!chosen.has(reel) && at >= 0) {
        // A scatter on a reel that should show none: take the symbol next to it.
        const i = reel * ROWS + at;
        const other = b.cells[at > 0 ? i - 1 : i + 1]!;
        if (other === S || other === W) ok = false;
        else b.cells[i] = other;
      }
    }
    if (ok && evaluate(b.cells).length === 0 && countScatters(b.cells) === count) return;
  }
}

function pickWeighted(table: Record<number, number>, rng: () => number): number {
  const entries = Object.entries(table);
  let total = 0;
  for (const [, w] of entries) total += w;
  let r = rng() * total;
  for (const [k, w] of entries) {
    r -= w;
    if (r < 0) return Number(k);
  }
  return Number(entries[entries.length - 1]![0]);
}

export function resolveRound(mode: Mode, reels: Reels, rng: () => number, record = false): RoundResult {
  const events: Ev[] | null = record ? [] : null;
  const out: RoundResult = { win10: 0, baseWin10: 0, freeWin10: 0, feature: false, triggerScatters: 0, scatters: 0, freeSpins: 0, retriggers: 0, baseCascades: 0, maxCascades: 0, converted: false, capped: false, events: events ?? [] };

  // ── the opening spin ───────────────────────────────────────────────────────
  if (mode === 'buyfs') buyBoard(board, reels.base, pickWeighted(reels.buyScatters, rng), rng);
  else spinBoard(reels.base, rng, board);
  const first = playSpin(board, reels.base, TRAIL.base, 'base', 0, rng, events);
  out.baseWin10 = first.win10;
  out.baseCascades = out.maxCascades = first.cascades;
  out.converted = first.converted;
  out.capped = first.capped;
  let total = first.win10;

  // ── free spins ─────────────────────────────────────────────────────────────
  const scatters = first.capped ? 0 : countScatters(board.cells);
  out.scatters = scatters;
  if (scatters >= FS_TRIGGER) {
    out.feature = true;
    out.triggerScatters = scatters;
    let award = awardFor(scatters);
    events?.push({ type: 'featureStart', totalSpins: award, count: scatters, positions: scatterCells(board.cells).map(pos) });
    let played = 0;
    while (played < award && !out.capped) {
      played++;
      spinBoard(reels.free, rng, board);
      const spin = playSpin(board, reels.free, TRAIL.free, 'free', total, rng, events);
      total += spin.win10;
      out.freeWin10 += spin.win10;
      if (spin.cascades > out.maxCascades) out.maxCascades = spin.cascades;
      if (spin.converted) out.converted = true;
      if (spin.capped) {
        out.capped = true;
        break;
      }
      const n = countScatters(board.cells);
      if (n >= FS_RETRIGGER) {
        const add = retriggerFor(n);
        award += add;
        out.retriggers++;
        events?.push({ type: 'freeSpinTrigger', add, total: award, count: n, positions: scatterCells(board.cells).map(pos) });
      }
    }
    out.freeSpins = played;
    events?.push({ type: 'freeSpinEnd', total: x(Math.min(out.freeWin10, WIN_CAP10 - out.baseWin10)) });
  }

  if (total >= WIN_CAP10) {
    total = WIN_CAP10;
    out.capped = true;
    events?.push({ type: 'maxWin', amount: x(WIN_CAP10) });
  }
  out.win10 = total;
  events?.push({ type: 'finalWin', amount: x(total) });
  return out;
}

export { PAYING };
