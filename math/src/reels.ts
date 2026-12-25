// The tuned numbers of Artube Press: the reel weights of the base game and of free spins, how often
// type lands in blocks, how often a symbol lands framed, and the scatter counts a bought round
// opens on. `pnpm --filter artubeplate-math calibrate` measures what they give; the paytable, the
// trail and the awards are in game.ts.

import { buildReels, IDS, REELS, S, W, type ReelSpec, type Sym } from './game';

/**
 * A reel set from a few numbers. Every reel starts from the same symbol weights. `scarce[reel]`
 * names the symbols that are rare on that reel (their weight x `scarcity`): a symbol that is rare
 * on one of the first three reels seldom starts a run, which is what keeps a board of 15,625 ways
 * from paying on most spins. Reel 1 never holds a Wild.
 */
export interface ReelRecipe {
  /** Weight of each paying symbol, H1 to L5, on reels 1 to 3 and on reels 4 to 6. */
  symbols: number[];
  right: number[];
  wild: number;
  scatter: number;
  scarce: Sym[][];
  scarcity: number;
  stack: number;
  /** Probability that a paying symbol lands framed, per reel. */
  frame: number[];
}

export function specOf(r: ReelRecipe): ReelSpec {
  const weights: number[][] = [];
  for (let reel = 0; reel < REELS; reel++) {
    const w = IDS.map((id, s) => (s === W ? (reel === 0 ? 0 : r.wild) : s === S ? r.scatter : (reel < 3 ? r.symbols : r.right)[s]! * (r.scarce[reel]?.includes(id) ? r.scarcity : 1)));
    weights.push(w);
  }
  return { weights, stack: r.stack, frame: r.frame };
}

/**
 * Which symbols are rare on which of the first three reels: each paying symbol on one of them.
 * Reels 4 to 6 need none: the low symbols are rare there as a group (`right`).
 */
const SCARCE: Sym[][] = [['L1', 'L4', 'H2'], ['L2', 'L5', 'H3'], ['L3', 'H4', 'H1'], [], [], []];

// The low symbols fill reels 1 to 3 and the high ones reels 4 to 6: a low run starts often and
// seldom goes far, a high run starts seldom and goes far when it does.
//                           H1   H2  H3   H4  L1  L2  L3  L4  L5
export const BASE: ReelRecipe = {
  symbols: [0.8, 1.2, 1.6, 2, 10, 10, 11, 12, 12],
  right: [5, 6, 7, 8, 0.6, 0.6, 0.6, 0.6, 0.6],
  wild: 0.5,
  scatter: 1.3935,
  scarce: SCARCE,
  scarcity: 0.145,
  stack: 0.3,
  frame: [0, 0.06, 0.06, 0.06, 0.06, 0],
};
export const FREE: ReelRecipe = {
  symbols: [1.5, 2, 2.5, 3, 10, 10, 11, 12, 12],
  right: [6, 7, 8, 9, 2, 2, 2, 2, 2],
  wild: 0.3,
  scatter: 1,
  scarce: SCARCE,
  scarcity: 0.4203,
  stack: 0.2,
  frame: [0, 0.1, 0.1, 0.1, 0.1, 0],
};

/** What a bought round opens on: scatters on the board → weight. */
export const BUY_SCATTERS: Record<number, number> = { 4: 930, 5: 67, 6: 3 };

export interface Tune {
  base: ReelRecipe;
  free: ReelRecipe;
  buyScatters: Record<number, number>;
}
export const TUNE: Tune = { base: BASE, free: FREE, buyScatters: BUY_SCATTERS };

export const reelsOf = (tune: Tune = TUNE) => ({ base: buildReels(specOf(tune.base)), free: buildReels(specOf(tune.free)), buyScatters: tune.buyScatters });
export type Reels = ReturnType<typeof reelsOf>;
