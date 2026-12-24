// The book → the round the client walks. `interpretBook` is PURE: it folds the book's ordered
// events (the payload the platform hands over untouched as `spinResult.payload`) into the opening
// spin, its cascades and the free spins, with every board the player sees worked out in advance.
// It pays nothing: the round's win is the platform's (`info.totalWin`); the amounts here are the
// book's own, kept only so the counters can run while the round plays.
//
// The events, in the order the math writes them (docs/MATH_CONTRACT.md, section 3):
//
//   reveal          { gameType, board, frames? }
//     A spin lands. `gameType` is "base" (the opening spin) or "free" (a free spin). `board` is
//     `[reel][row]` symbol ids, row 0 on top. `frames` lists the framed cells as `{ reel, row }`.
//   winInfo         { step, multiplier, totalWin, wins[] }
//     The wins on the board in view. `step` is the trail step (1 to 4), `multiplier` its value,
//     already applied to every `win`. A win is `{ symbol, count, ways, win, mult, positions[] }`:
//     `count` reels from reel 1, `ways` ways, `win` x the bet, `positions` the cells that take part.
//   cascade         { multiplier, toWild?, drops, frames? }
//     What follows a winInfo. Every cell of its wins leaves, except the framed ones in `toWild`,
//     which turn Wild where they are and lose their frame. The columns fall, and `drops[reel]`
//     (top to bottom) fills each from the top. `frames` are the framed cells among the new symbols,
//     as cells of the board after the fall. `multiplier` is the trail value the next win is paid at.
//   featureStart    { totalSpins, count, positions[] }
//     Free spins start: `count` scatters at `positions` give `totalSpins` spins.
//   freeSpinTrigger { add, total, count, positions[] }
//     A retrigger, after the free spin it landed on: `count` scatters add `add` spins.
//   freeSpinEnd     { total }      what the free spins paid, x the bet
//   maxWin          { amount }     the round reached the cap and ended there
//   finalWin        { amount }     the round's win, x the bet
//
// Anything else is ignored, so a math drop may add events of its own.

import type { RoundInfo } from '@artubeplate/core';

/** The ids the fold itself has to know: a framed win becomes this, and scatters are counted. */
export const WILD = 'W';
export const SCATTER = 'S';

export type Board = string[][]; // [reel][row], row 0 on top
export interface Cell {
  reel: number;
  row: number;
}
export interface WaysWin {
  symbol: string;
  /** Reels in the run, from reel 1. */
  count: number;
  ways: number;
  /** x the bet, the trail multiplier included. */
  win: number;
  cells: Cell[];
}
/** A symbol that stays on the board and moves down its column. */
export interface Fall {
  reel: number;
  from: number;
  to: number;
  symbol: string;
}
/** A new symbol and the row it lands on. */
export interface Drop extends Cell {
  symbol: string;
  framed: boolean;
}
/** One paying cascade: the wins on a board, and what the board turns into. */
export interface Cascade {
  /** 1 for the wins of the spin as it landed, 2 for the first refill's, and so on. */
  index: number;
  /** The trail step these wins are paid at (1 to 4) and its multiplier. */
  step: number;
  multiplier: number;
  /** The board the wins are on, and its framed cells. */
  board: Board;
  frames: Cell[];
  wins: WaysWin[];
  /** What these wins pay together, then the spin and the round so far, x the bet. */
  win: number;
  spinWin: number;
  roundWin: number;
  /** Winning cells that leave the board. */
  leave: Cell[];
  /** Framed winning cells that turn Wild in place. */
  toWild: Cell[];
  /** False when the round ended on these wins (the cap): nothing falls and `after` is `board`. */
  refilled: boolean;
  falls: Fall[];
  drops: Drop[];
  /** The trail multiplier lit once the board has refilled: what the next win would be paid at. */
  nextMultiplier: number;
  /** The board after the fall and the refill, and its framed cells. */
  after: Board;
  framesAfter: Cell[];
}
export interface Spin {
  /** The board as it lands, and its framed cells. */
  board: Board;
  frames: Cell[];
  cascades: Cascade[];
  /** The board when the cascades have stopped. */
  finalBoard: Board;
  finalFrames: Cell[];
  /** The scatters on the final board. */
  scatters: Cell[];
  /** What the spin paid, x the bet. */
  win: number;
}
export interface Retrigger {
  /** Spins added. */
  add: number;
  count: number;
  cells: Cell[];
}
export interface FreeSpin extends Spin {
  /** 1-based. */
  index: number;
  retrigger: Retrigger | null;
  /** Spins awarded so far and spins still to play, both after this spin and its retrigger. */
  spinsTotal: number;
  spinsLeft: number;
  /** What the free spins have paid up to and including this one, x the bet. */
  featureWin: number;
}
export interface FreeRound {
  /** The first award, before any retrigger. */
  totalSpins: number;
  /** The scatters that started it. */
  count: number;
  cells: Cell[];
  spins: FreeSpin[];
  /** What the free spins paid, x the bet. */
  win: number;
}
export interface SpinModel {
  base: Spin;
  free: FreeRound | null;
  /** The round reached the cap and ended there; `capAmount` is the cap, x the bet. */
  capped: boolean;
  capAmount: number;
  /** The platform's credited win (after any cap), for the win counter's last value and the big-win beat. */
  totalWin: number;
  /** x base bet. */
  multiplier: number;
}

/** The raw book line (loosely typed: the payload is the math's own contract). */
export type Book = { events?: unknown[]; state?: unknown[] } | unknown[];

type Ev = Record<string, unknown> & { type?: string };
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
/** Book amounts step in 0.10: adding them must not leave 0.30000000000000004 on a counter. */
const cents = (v: number): number => Math.round(v * 100) / 100;

const cells = (raw: unknown): Cell[] =>
  Array.isArray(raw) ? raw.filter((p) => p && typeof p === 'object').map((p) => ({ reel: num((p as Ev).reel), row: num((p as Ev).row) })) : [];
const board = (raw: unknown): Board => (Array.isArray(raw) ? raw.map((col) => (Array.isArray(col) ? col.map((c) => String(c)) : [])) : []);
const at = (set: Cell[], reel: number, row: number): boolean => set.some((c) => c.reel === reel && c.row === row);

function toWins(raw: unknown): WaysWin[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((w): w is Ev => !!w && typeof w === 'object')
    .map((w) => ({ symbol: String(w.symbol ?? ''), count: num(w.count), ways: num(w.ways, 1), win: num(w.win), cells: cells(w.positions) }));
}

export function scattersOn(b: Board): Cell[] {
  const out: Cell[] = [];
  b.forEach((col, reel) => col.forEach((s, row) => s === SCATTER && out.push({ reel, row })));
  return out;
}

/**
 * Apply a `cascade` event to the last paying cascade of a spin: which cells leave, which turn
 * Wild, where every survivor falls to, where the new symbols land, and the board that results.
 */
function refill(c: Cascade, ev: Ev): void {
  const toWild = cells(ev.toWild);
  const newFrames = cells(ev.frames);
  const drops = Array.isArray(ev.drops) ? ev.drops : [];
  const winning: Cell[] = [];
  for (const w of c.wins) for (const p of w.cells) if (!at(winning, p.reel, p.row)) winning.push(p);
  c.toWild = toWild.filter((p) => at(winning, p.reel, p.row));
  c.leave = winning.filter((p) => !at(c.toWild, p.reel, p.row));
  c.after = [];
  c.framesAfter = [];
  c.falls = [];
  c.drops = [];
  c.board.forEach((col, reel) => {
    // Survivors keep their order and settle at the bottom.
    const kept: Array<{ symbol: string; framed: boolean; from: number }> = [];
    col.forEach((symbol, row) => {
      if (at(c.leave, reel, row)) return;
      const wild = at(c.toWild, reel, row);
      kept.push({ symbol: wild ? WILD : symbol, framed: !wild && at(c.frames, reel, row), from: row });
    });
    const fresh = (Array.isArray(drops[reel]) ? (drops[reel] as unknown[]) : []).map((s) => String(s));
    // A book that drops fewer symbols than left keeps the column full with what it has.
    const gap = col.length - kept.length;
    const next: string[] = [];
    for (let row = 0; row < gap; row++) {
      const symbol = fresh[fresh.length - gap + row] ?? fresh[row] ?? '';
      const framed = at(newFrames, reel, row);
      next.push(symbol);
      c.drops.push({ reel, row, symbol, framed });
      if (framed) c.framesAfter.push({ reel, row });
    }
    kept.forEach((k, i) => {
      const to = gap + i;
      next.push(k.symbol);
      if (to !== k.from) c.falls.push({ reel, from: k.from, to, symbol: k.symbol });
      if (k.framed) c.framesAfter.push({ reel, row: to });
    });
    c.after.push(next);
  });
  c.nextMultiplier = num(ev.multiplier, c.multiplier);
  c.refilled = true;
}

export function interpretBook(payload: unknown, info: RoundInfo): SpinModel {
  const book = payload as Book;
  const events = (Array.isArray(book) ? book : Array.isArray(book?.events) ? book.events : Array.isArray(book?.state) ? book.state : []) as Ev[];
  const newSpin = (b: Board, frames: Cell[]): Spin => ({ board: b, frames, cascades: [], finalBoard: b, finalFrames: frames, scatters: scattersOn(b), win: 0 });
  const base: Spin = newSpin([], []);
  let free = null as FreeRound | null;
  let current: Spin = base;
  let roundWin = 0;
  let featureWin = 0;
  let capped = false;
  let capAmount = 0;

  /** Spins awarded so far: the first award and every retrigger. */
  const awarded = (f: FreeRound): number => f.totalSpins + f.spins.reduce((s, x) => s + (x.retrigger?.add ?? 0), 0);

  for (const ev of events) {
    if (!ev || typeof ev !== 'object') continue;
    switch (ev.type) {
      case 'reveal': {
        const spin = newSpin(board(ev.board), cells(ev.frames));
        if (String(ev.gameType ?? 'base').toLowerCase().startsWith('free')) {
          free ??= { totalSpins: 0, count: 0, cells: [], spins: [], win: 0 };
          const fs: FreeSpin = { ...spin, index: free.spins.length + 1, retrigger: null, spinsTotal: 0, spinsLeft: 0, featureWin };
          free.spins.push(fs);
          current = fs;
        } else {
          Object.assign(base, spin);
          current = base;
        }
        break;
      }
      case 'winInfo': {
        const wins = toWins(ev.wins);
        const win = cents(num(ev.totalWin, wins.reduce((s, w) => s + w.win, 0)));
        current.win = cents(current.win + win);
        roundWin = cents(roundWin + win);
        const from = current.finalBoard;
        const frames = current.finalFrames;
        const index = current.cascades.length + 1;
        const multiplier = num(ev.multiplier, 1);
        current.cascades.push({
          index, step: num(ev.step, Math.min(index, 4)), multiplier, board: from, frames, wins, win, spinWin: current.win, roundWin,
          leave: [], toWild: [], refilled: false, falls: [], drops: [], nextMultiplier: multiplier, after: from, framesAfter: frames,
        });
        if (free && current !== base) {
          featureWin = cents(featureWin + win);
          (current as FreeSpin).featureWin = featureWin;
          free.win = featureWin;
        }
        break;
      }
      case 'cascade': {
        const last = current.cascades[current.cascades.length - 1];
        if (!last || last.refilled) break; // a refill with no win before it: nothing to move
        refill(last, ev);
        current.finalBoard = last.after;
        current.finalFrames = last.framesAfter;
        current.scatters = scattersOn(last.after);
        break;
      }
      case 'featureStart':
        free = { totalSpins: num(ev.totalSpins), count: num(ev.count, cells(ev.positions).length), cells: cells(ev.positions), spins: free?.spins ?? [], win: free?.win ?? 0 };
        break;
      case 'freeSpinTrigger': {
        const spin = free?.spins[free.spins.length - 1];
        if (!free || !spin) break;
        const add = num(ev.add, Math.max(0, num(ev.total) - awarded(free)));
        spin.retrigger = { add: (spin.retrigger?.add ?? 0) + add, count: num(ev.count, cells(ev.positions).length), cells: cells(ev.positions) };
        break;
      }
      case 'maxWin':
        capped = true;
        capAmount = num(ev.amount);
        break;
      default:
        break; // freeSpinEnd, finalWin and events this client does not know: the folds above cover the round
    }
  }
  // The spin counters, spin by spin. A feature that plays more spins than it announced still
  // plays every one of them: the counter never reads 0 left while a spin follows.
  if (free) {
    const spins = free.spins;
    let total = free.totalSpins;
    spins.forEach((spin, i) => {
      total += spin.retrigger?.add ?? 0;
      spin.spinsTotal = Math.max(total, spin.index + (i < spins.length - 1 ? 1 : 0));
      spin.spinsLeft = spin.spinsTotal - spin.index;
    });
  }
  return { base, free, capped, capAmount, totalWin: info.totalWin, multiplier: info.multiplier };
}
