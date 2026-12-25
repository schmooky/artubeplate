// Artube Press: the showcase slot's math, as a pure model. 6 reels of 5 rows, pays by ways, cascades
// with a multiplier trail, framed symbols that turn Wild, free spins and a feature buy.
//
// The board is a flat array of symbol indices ([reel * ROWS + row], row 0 on top) so a simulation
// of tens of millions of rounds stays fast. Money is counted in TENTHS of the bet (integers): every
// pay is a multiple of 0.10x, which is the step Artube pays in whole cents (docs/MATH_CONTRACT.md).

export const REELS = 6;
export const ROWS = 5;
export const CELLS = REELS * ROWS;
/** Most ways a board can hold: 5 matching cells on each of 6 reels. */
export const MAX_WAYS = ROWS ** REELS;
/** The round cap, x the bet. The round ends at once when it is reached. */
export const WIN_CAP = 5000;
export const WIN_CAP10 = WIN_CAP * 10;
/** Credits per base bet. A multiplier in the weights table is tenths x 10. */
export const BET_CREDIT = 100;
/** Price of the feature buy, x the bet. */
export const BUY_COST = 75;

// ── symbols ──────────────────────────────────────────────────────────────────
export const IDS = ['H1', 'H2', 'H3', 'H4', 'L1', 'L2', 'L3', 'L4', 'L5', 'W', 'S'] as const;
export type Sym = (typeof IDS)[number];
/** Indices below PAYING pay; W and S follow. */
export const PAYING = 9;
export const W = 9;
export const S = 10;
/** The shortest run that pays. */
export const MIN_RUN = 3;

/** Pay of ONE way in tenths of the bet, by run length 3, 4, 5, 6. */
export const PAY10: readonly (readonly number[])[] = [
  [5, 10, 20, 50], // H1
  [4, 8, 15, 30], // H2
  [3, 6, 10, 20], // H3
  [2, 4, 8, 15], // H4
  [1, 2, 4, 8], // L1
  [1, 2, 4, 8], // L2
  [1, 2, 3, 6], // L3
  [1, 1, 2, 4], // L4
  [1, 1, 2, 4], // L5
];

// ── the multiplier trail ─────────────────────────────────────────────────────
/** Cascade 1, 2, 3, then 4 and every later one. It starts again at each spin. */
export const TRAIL = { base: [1, 2, 3, 5], free: [2, 4, 6, 10] } as const;
export const TRAIL_STEPS = 4;
/** The trail step (1 to 4) of cascade `n` (1-based). */
export const trailStep = (n: number): number => Math.min(n, TRAIL_STEPS);

// ── free spins ───────────────────────────────────────────────────────────────
/** Scatters that start free spins from the base game, and the spins they give. */
export const FS_TRIGGER = 4;
export const FS_SPINS = 10;
/** Scatters that retrigger inside free spins, and the spins they add. */
export const FS_RETRIGGER = 3;
export const FS_RETRIGGER_SPINS = 5;
/** Each scatter past the trigger count adds this many spins, in both cases. */
export const FS_EXTRA = 2;
export const awardFor = (scatters: number): number => (scatters >= FS_TRIGGER ? FS_SPINS + FS_EXTRA * (scatters - FS_TRIGGER) : 0);
export const retriggerFor = (scatters: number): number => (scatters >= FS_RETRIGGER ? FS_RETRIGGER_SPINS + FS_EXTRA * (scatters - FS_RETRIGGER) : 0);
/** The awards as tables, for the rules: scatters → spins. */
export const AWARDS: Record<number, number> = { 4: awardFor(4), 5: awardFor(5), 6: awardFor(6) };
export const RETRIGGERS: Record<number, number> = { 3: retriggerFor(3), 4: retriggerFor(4), 5: retriggerFor(5), 6: retriggerFor(6) };

// ── RNG (mulberry32, seedable: the same seed writes the same books) ──────────
export interface Rng {
  (): number;
  /** The generator's whole state: `setState` of it replays everything drawn after it. */
  getState(): number;
  setState(state: number): void;
}
export function mulberry32(seed: number): Rng {
  let a = seed | 0;
  const next = ((): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Rng;
  next.getState = () => a;
  next.setState = (state) => {
    a = state | 0;
  };
  return next;
}

// ── reels ────────────────────────────────────────────────────────────────────
// There are no reel strips. A column is filled cell by cell: a cell repeats its neighbour with
// probability `stack` (type comes in blocks, so a reel shows two or three different symbols, not
// five), else it is drawn from the reel's weights. A reel holds at most one scatter and reel 1
// never holds a Wild. A paying symbol that lands on reels 2 to 5 is framed with the reel's
// `frame` probability.
export interface ReelSpec {
  /** Weight of each symbol on each reel: `weights[reel][symbol index]`. */
  weights: number[][];
  /** Probability that a cell repeats the paying symbol next to it. */
  stack: number;
  /** Probability that a paying symbol lands framed, per reel (0 on reels 1 and 6). */
  frame: number[];
}
export interface ReelSet extends ReelSpec {
  cum: Float64Array[];
  /** The same without the scatter, for a reel that already shows one. */
  cumNoS: Float64Array[];
}

export function buildReels(spec: ReelSpec): ReelSet {
  const cum: Float64Array[] = [];
  const cumNoS: Float64Array[] = [];
  for (let reel = 0; reel < REELS; reel++) {
    const w = spec.weights[reel]!;
    const a = new Float64Array(IDS.length);
    const b = new Float64Array(IDS.length);
    let ta = 0;
    let tb = 0;
    for (let s = 0; s < IDS.length; s++) {
      const x = Math.max(0, w[s] ?? 0);
      ta += x;
      if (s !== S) tb += x;
      a[s] = ta;
      b[s] = tb;
    }
    cum.push(a);
    cumNoS.push(b);
  }
  return { ...spec, cum, cumNoS };
}

function draw(cum: Float64Array, rng: () => number): number {
  const r = rng() * cum[cum.length - 1]!;
  for (let s = 0; s < cum.length; s++) if (r < cum[s]!) return s;
  return 0;
}

/** A symbol for a cell whose neighbour in the column is `next` (-1: none). */
function cellSymbol(set: ReelSet, reel: number, next: number, hasScatter: boolean, rng: () => number): number {
  if (next >= 0 && next < PAYING && rng() < set.stack) return next;
  return draw(hasScatter ? set.cumNoS[reel]! : set.cum[reel]!, rng);
}
const framed = (set: ReelSet, reel: number, sym: number, rng: () => number): number => (sym < PAYING && set.frame[reel]! > 0 && rng() < set.frame[reel]! ? 1 : 0);

export interface Board {
  /** Symbol index per cell, `[reel * ROWS + row]`. */
  cells: Uint8Array;
  /** 1 where the cell is framed. */
  frames: Uint8Array;
}
export const newBoard = (): Board => ({ cells: new Uint8Array(CELLS), frames: new Uint8Array(CELLS) });

/** Fill the whole board. */
export function spinBoard(set: ReelSet, rng: () => number, out: Board = newBoard()): Board {
  for (let reel = 0; reel < REELS; reel++) {
    let prev = -1;
    let hasS = false;
    for (let row = 0; row < ROWS; row++) {
      const s = cellSymbol(set, reel, prev, hasS, rng);
      if (s === S) hasS = true;
      const i = reel * ROWS + row;
      out.cells[i] = s;
      out.frames[i] = framed(set, reel, s, rng);
      prev = s;
    }
  }
  return out;
}

// ── ways ─────────────────────────────────────────────────────────────────────
export interface Win {
  /** Symbol index. */
  sym: number;
  /** Reels in the run, from reel 1. */
  count: number;
  ways: number;
  /** Pay of the win before the trail multiplier, in tenths of the bet: pay of one way x ways. */
  pay10: number;
}

const counts = new Uint8Array(REELS * IDS.length);

/**
 * Every ways win on the board: for each paying symbol, the run of adjacent reels from reel 1 that
 * show it or a Wild, when it is 3 reels or longer. Ways = the product of the matching cells per reel.
 */
export function evaluate(cells: Uint8Array): Win[] {
  counts.fill(0);
  for (let i = 0; i < CELLS; i++) counts[((i / ROWS) | 0) * IDS.length + cells[i]!]!++;
  let wins: Win[] | null = null;
  for (let sym = 0; sym < PAYING; sym++) {
    let ways = counts[sym]!; // reel 1 holds no Wild: the run starts on the symbol itself
    if (ways === 0) continue;
    let count = 1;
    for (let reel = 1; reel < REELS; reel++) {
      const c = counts[reel * IDS.length + sym]! + counts[reel * IDS.length + W]!;
      if (c === 0) break;
      ways *= c;
      count++;
    }
    if (count < MIN_RUN) continue;
    (wins ??= []).push({ sym, count, ways, pay10: PAY10[sym]![count - MIN_RUN]! * ways });
  }
  return wins ?? NO_WINS;
}
const NO_WINS: Win[] = [];

/** Mark the cells of the wins in `out` (1 = part of a win). Returns how many cells are marked. */
export function winningCells(cells: Uint8Array, wins: readonly Win[], out: Uint8Array): number {
  out.fill(0);
  let n = 0;
  for (const w of wins) {
    for (let reel = 0; reel < w.count; reel++) {
      for (let row = 0; row < ROWS; row++) {
        const i = reel * ROWS + row;
        const s = cells[i]!;
        if ((s === w.sym || s === W) && !out[i]) {
          out[i] = 1;
          n++;
        }
      }
    }
  }
  return n;
}

/** The cells of one win, as [reel, row] pairs in reel order. */
export function winCells(cells: Uint8Array, w: Win): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let reel = 0; reel < w.count; reel++)
    for (let row = 0; row < ROWS; row++) {
      const s = cells[reel * ROWS + row]!;
      if (s === w.sym || s === W) out.push([reel, row]);
    }
  return out;
}

export interface CascadeStep {
  /** Framed winning cells that turned Wild, as cell indices on the board before the fall. */
  toWild: number[];
  /** New symbols per reel, top to bottom. */
  drops: number[][];
  /** Framed cells among the new symbols, as cell indices on the board after the fall. */
  newFrames: number[];
}

/**
 * One cascade, in place: the winning cells leave, except a framed one, which turns Wild where it
 * is and loses its frame; the column falls; new symbols fill it from the top.
 */
export function cascade(board: Board, hit: Uint8Array, set: ReelSet, rng: () => number, record: boolean): CascadeStep | null {
  const { cells, frames } = board;
  const step: CascadeStep | null = record ? { toWild: [], drops: [], newFrames: [] } : null;
  for (let reel = 0; reel < REELS; reel++) {
    const base = reel * ROWS;
    let write = ROWS - 1;
    let hasS = false;
    for (let row = ROWS - 1; row >= 0; row--) {
      const i = base + row;
      let s = cells[i]!;
      let f = frames[i]!;
      if (hit[i]) {
        if (!f) continue; // leaves
        s = W; // a framed symbol stays as a Wild
        f = 0;
        step?.toWild.push(i);
      }
      if (s === S) hasS = true;
      cells[base + write] = s;
      frames[base + write] = f;
      write--;
    }
    const dropped: number[] = [];
    for (let row = write; row >= 0; row--) {
      const s = cellSymbol(set, reel, cells[base + row + 1] ?? -1, hasS, rng);
      if (s === S) hasS = true;
      const f = framed(set, reel, s, rng);
      cells[base + row] = s;
      frames[base + row] = f;
      if (step) {
        dropped.unshift(s);
        if (f) step.newFrames.push(base + row);
      }
    }
    step?.drops.push(dropped);
  }
  step?.toWild.sort((a, b) => a - b);
  step?.newFrames.sort((a, b) => a - b);
  return step;
}

export function scatterCells(cells: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < CELLS; i++) if (cells[i] === S) out.push(i);
  return out;
}
export function countScatters(cells: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < CELLS; i++) if (cells[i] === S) n++;
  return n;
}
