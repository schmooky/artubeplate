// Level 0: what the payout alone tells you (Ludomancy Part 2). One number for each book and its
// weight are enough: RTP, volatility, the convergence length, the hit / real-win /
// loss-disguised-as-a-win rates, the win tiers, the tier entropy, the tail share and the dry
// spell. Every value is exact for the table (a weighted sum over all rows), not a simulation.
//
// "Real win" and the tier limits are measured against the PRICE of the round, not the base bet:
// a round that pays less than it cost is a loss in every bet mode. For a base spin the two are
// the same. The series writes its formulas with the price (`real = P(X ≥ c)`).

import { finite } from './stats';
import type { PayoutMetrics, WinTier } from './types';

export const DEFAULT_TIERS = [1, 2, 5, 20, 100, 1000];
export const TAIL_AT = [10, 100, 1000];

const tierLabel = (from: number, to: number | null): string => (to === null ? `${from}×+` : `${from} to ${to}×`);

/**
 * Rounds between two real wins, for independent rounds: P(gap > k) = (1 − p)^(k+1), so the
 * q-quantile is the smallest k with (1 − p)^(k+1) ≤ 1 − q. With p = 15% this gives 4, 14 and 28,
 * the values of the series.
 */
export function drySpell(p: number): PayoutMetrics['drySpell'] {
  if (!(p > 0)) return { median: null, p90: null, p99: null, mean: null };
  if (p >= 1) return { median: 0, p90: 0, p99: 0, mean: 0 };
  const q = (level: number): number => Math.max(0, Math.ceil(Math.log(1 - level) / Math.log(1 - p) - 1e-12) - 1);
  return { median: q(0.5), p90: q(0.9), p99: q(0.99), mean: (1 - p) / p };
}

/** 0..1: `−Σ s × log(s) / log(B)` over the tiers that pay. Two tiers at 50/50 give 1; 90/10 gives 0.47. */
export function tierEntropy(shares: number[]): number | null {
  const paying = shares.filter((s) => s > 0);
  if (!paying.length) return null;
  if (paying.length === 1) return 0;
  let h = 0;
  for (const s of paying) h -= s * Math.log(s);
  return h / Math.log(paying.length);
}

export interface PayoutInput {
  /** Payout of each row, stakes. */
  x: Float64Array;
  /** Weight of each row. */
  w: Float64Array;
  /** Price of the round, stakes. */
  price: number;
  declaredRtp: number;
  tiers?: number[];
  rtpError?: number;
  /** The round cap from the config, stakes. */
  winCap?: number | null;
}

export function payoutMetrics(input: PayoutInput): PayoutMetrics {
  const { x, w, price } = input;
  const n = x.length;
  const bounds = [...(input.tiers ?? DEFAULT_TIERS)].filter((t) => t > 0).sort((a, b) => a - b);
  const eps = input.rtpError ?? 0.01;
  const cap = input.winCap ?? null;
  // Tier 0 pays nothing, tier 1 pays below the first limit, tier i + 1 starts at bounds[i - 1].
  const tierW = new Float64Array(bounds.length + 2);
  const tierM = new Float64Array(bounds.length + 2);
  const tailW = new Float64Array(TAIL_AT.length);
  const tailM = new Float64Array(TAIL_AT.length);
  // A payout and a limit are both multiples of 1/betCredit; the slack only absorbs rounding.
  const slack = 1e-9;

  let W = 0;
  let sx = 0;
  let sxx = 0;
  let hit = 0;
  let real = 0;
  let ldw = 0;
  let ldwMoney = 0;
  let max = 0;
  let maxW = 0;
  let atCap = 0;
  let aboveCap = 0;
  for (let i = 0; i < n; i++) {
    const xi = x[i]!;
    const wi = w[i]!;
    W += wi;
    sx += wi * xi;
    sxx += wi * xi * xi;
    if (xi > 0) {
      hit += wi;
      if (xi >= price - slack) real += wi;
      else {
        ldw += wi;
        ldwMoney += wi * xi;
      }
    }
    if (xi > max + slack) {
      max = xi;
      maxW = wi;
    } else if (Math.abs(xi - max) <= slack) maxW += wi;
    if (cap !== null) {
      if (xi > cap + slack) aboveCap++;
      else if (xi >= cap - slack) atCap++;
    }
    let tier = 0;
    if (xi > 0) {
      tier = 1;
      for (let b = 0; b < bounds.length; b++) if (xi >= bounds[b]! * price - slack) tier = b + 2;
    }
    tierW[tier]! += wi;
    tierM[tier]! += wi * xi;
    for (let t = 0; t < TAIL_AT.length; t++) {
      if (xi >= TAIL_AT[t]! * price - slack) {
        tailW[t]! += wi;
        tailM[t]! += wi * xi;
      }
    }
  }
  const mean = W > 0 ? sx / W : 0;
  const variance = W > 0 ? Math.max(0, sxx / W - mean * mean) : 0;
  const sd = Math.sqrt(variance);
  const share = (v: number): number => (W > 0 ? v / W : 0);
  const money = (v: number): number => (sx > 0 ? v / sx : 0);

  const tiers: WinTier[] = [];
  tiers.push({ label: 'No win', from: 0, to: 0, rounds: share(tierW[0]!), rtp: 0 });
  tiers.push({ label: `<${bounds[0] ?? 1}×`, from: 0, to: bounds[0] ?? null, rounds: share(tierW[1]!), rtp: money(tierM[1]!) });
  for (let b = 0; b < bounds.length; b++) {
    const to = b + 1 < bounds.length ? bounds[b + 1]! : null;
    tiers.push({ label: tierLabel(bounds[b]!, to), from: bounds[b]!, to, rounds: share(tierW[b + 2]!), rtp: money(tierM[b + 2]!) });
  }
  const volatility = price > 0 ? sd / price : 0;
  const rtp = price > 0 ? mean / price : 0;
  const tailIndex = TAIL_AT.indexOf(100);

  return {
    rtp,
    declaredRtp: input.declaredRtp,
    meanPayout: mean,
    variance,
    volatility,
    convergenceRounds: Math.ceil(Math.pow((1.96 * volatility) / eps, 2)),
    rtpError: eps,
    hitRate: share(hit),
    realWinRate: share(real),
    ldwRate: share(ldw),
    ldwMoney: money(ldwMoney),
    tiers,
    tierEntropy: finite(tierEntropy(tiers.slice(1).map((t) => t.rtp))),
    tail: TAIL_AT.map((at, t) => ({ x: at, share: money(tailM[t]!), probability: share(tailW[t]!) })),
    rtpWithoutTail: rtp * (1 - money(tailM[tailIndex]!)),
    maxWin: max,
    maxWinProbability: share(maxW),
    winCap: cap,
    booksAtCap: atCap,
    booksAboveCap: aboveCap,
    drySpell: drySpell(share(real)),
  };
}
