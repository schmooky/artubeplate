// Small numeric helpers the analyzer shares: a seeded random generator, a weighted draw, weighted
// quantiles and the "no NaN in the report" guards. Nothing here knows about slots. The analyzer
// has no runtime import outside its own folder, so it runs unchanged in Node and in a browser.

export type Rng = () => number;

/** Deterministic generator (mulberry32): the same seed gives the same report. */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A second, independent stream from one seed (mode 2 must not replay mode 1's draws). */
export function deriveSeed(seed: number, salt: number): number {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (salt + 0x85ebca6b), 0xc2b2ae35) >>> 0;
  h ^= h >>> 15;
  return Math.imul(h, 0x27d4eb2f) >>> 0;
}

/** Row index for `u` in [0, 1): binary search over running sums of the weights. */
export function drawIndex(cumulative: Float64Array, total: number, u: number): number {
  const target = u * total;
  let lo = 0;
  let hi = cumulative.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cumulative[mid]! <= target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** A number the JSON report can carry: NaN and ±Infinity become null. */
export function finite(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** `a / b`, or null when the ratio does not exist. */
export function ratio(a: number, b: number): number | null {
  return b !== 0 && Number.isFinite(a) && Number.isFinite(b) ? finite(a / b) : null;
}

/** Kish's effective sample size: how many equally weighted rows the weighted table is worth. */
export function effectiveSize(weights: ArrayLike<number>): number {
  let s = 0;
  let s2 = 0;
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i]!;
    s += w;
    s2 += w * w;
  }
  return s2 > 0 ? (s * s) / s2 : 0;
}

/** The rows in `rows` (all rows when omitted) in ascending order of `values`. */
export function sortedRows(values: ArrayLike<number>, rows?: ArrayLike<number>): Uint32Array {
  const n = rows ? rows.length : values.length;
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = rows ? rows[i]! : i;
  order.sort((a, b) => values[a]! - values[b]!);
  return order;
}

/** Weighted quantiles over rows already in ascending order (`sortedRows`). */
export function quantilesOfSorted(values: ArrayLike<number>, weights: ArrayLike<number>, order: Uint32Array, qs: number[]): Array<number | null> {
  const n = order.length;
  let total = 0;
  for (let i = 0; i < n; i++) total += weights[order[i]!]!;
  if (n === 0 || !(total > 0)) return qs.map(() => null);
  return qs.map((q) => {
    const target = q * total;
    let run = 0;
    for (let i = 0; i < n; i++) {
      run += weights[order[i]!]!;
      // The small slack keeps a quantile that lands exactly on a boundary on the lower row.
      if (run >= target - total * 1e-12) return values[order[i]!]!;
    }
    return values[order[n - 1]!]!;
  });
}

/**
 * Weighted quantiles of `values[i]` for the rows in `rows` (all rows when omitted): the smallest
 * value whose running weight reaches `q` of the total. Returns null for an empty selection.
 */
export function weightedQuantiles(values: ArrayLike<number>, weights: ArrayLike<number>, qs: number[], rows?: ArrayLike<number>): Array<number | null> {
  return quantilesOfSorted(values, weights, sortedRows(values, rows), qs);
}

/**
 * Share of the weighted sum of `values` held by the best `top` of the weight (0.1: the best 10%).
 * `order` is ascending (`sortedRows`). The row on the boundary counts for the part of its weight
 * that is inside. null when the sum is not above 0.
 */
export function topShareOfSorted(values: ArrayLike<number>, weights: ArrayLike<number>, order: Uint32Array, top: number): number | null {
  let total = 0;
  let sum = 0;
  for (let i = 0; i < order.length; i++) {
    const w = weights[order[i]!]!;
    total += w;
    sum += w * values[order[i]!]!;
  }
  if (!(total > 0) || !(sum > 0)) return null;
  const need = top * total;
  let run = 0;
  let held = 0;
  for (let i = order.length - 1; i >= 0 && run < need; i--) {
    const w = Math.min(weights[order[i]!]!, need - run);
    run += w;
    held += w * values[order[i]!]!;
  }
  return Math.min(1, held / sum);
}

/** Octaves a log histogram covers: values from 2^-10 (about 0.001) to 2^24. */
const LOG_LOW = -10;
const OCTAVES = 34;

/**
 * Weighted histograms of amounts, many series in two flat arrays. Bin 0 holds the zeros; the
 * others are equal steps of the logarithm (`perOctave` for each doubling, 32 by default: a bin
 * is 2.2% wide). Each bin keeps its weight and its weighted sum, so a total is exact and a share
 * or a quantile is exact whenever a bin holds one distinct value. Adding costs one logarithm and
 * no allocation: this is how a pass over millions of step visits gets a top share without a sort.
 */
export class LogHistogram {
  readonly bins: number;
  private readonly w: Float64Array;
  private readonly s: Float64Array;

  constructor(
    readonly series: number,
    readonly perOctave = 32,
  ) {
    this.bins = 1 + OCTAVES * perOctave;
    this.w = new Float64Array(Math.max(1, series) * this.bins);
    this.s = new Float64Array(Math.max(1, series) * this.bins);
  }

  /** The finest histogram that keeps `series` series within about 8 MB. */
  static sized(series: number): LogHistogram {
    return new LogHistogram(series, Math.max(1, Math.min(32, Math.floor(500_000 / (Math.max(1, series) * OCTAVES)))));
  }

  /** Add `value` (an amount: below 1e-9 counts as 0) with `weight`. */
  add(series: number, value: number, weight: number): void {
    let bin = 0;
    if (value > 1e-9) {
      bin = 1 + Math.floor((Math.log2(value) - LOG_LOW) * this.perOctave);
      if (bin < 1) bin = 1;
      else if (bin >= this.bins) bin = this.bins - 1;
    } else value = 0;
    const at = series * this.bins + bin;
    this.w[at]! += weight;
    this.s[at]! += weight * value;
  }

  weight(series: number): number {
    let total = 0;
    for (let at = series * this.bins, end = at + this.bins; at < end; at++) total += this.w[at]!;
    return total;
  }

  sum(series: number): number {
    let total = 0;
    for (let at = series * this.bins, end = at + this.bins; at < end; at++) total += this.s[at]!;
    return total;
  }

  /** Share of the sum that the best `top` of the weight holds. null when the sum is not above 0. */
  topShare(series: number, top: number): number | null {
    const total = this.weight(series);
    const sum = this.sum(series);
    if (!(total > 0) || !(sum > 0)) return null;
    const need = top * total;
    let run = 0;
    let held = 0;
    for (let at = series * this.bins + this.bins - 1, start = series * this.bins; at >= start && run < need; at--) {
      const w = this.w[at]!;
      if (!(w > 0)) continue;
      const part = Math.min(w, need - run);
      run += part;
      held += (part / w) * this.s[at]!;
    }
    return Math.min(1, held / sum);
  }

  /** The value at quantile `q`: the mean of the bin where the running weight reaches it. 0 for an empty series. */
  quantile(series: number, q: number): number {
    const total = this.weight(series);
    if (!(total > 0)) return 0;
    const target = q * total - total * 1e-12;
    let run = 0;
    let value = 0;
    for (let at = series * this.bins, end = at + this.bins; at < end; at++) {
      const w = this.w[at]!;
      if (!(w > 0)) continue;
      run += w;
      value = this.s[at]! / w;
      if (run >= target) break;
    }
    return value;
  }

  /** Share of the weight with a value of `threshold` or more. A bin counts by its mean. */
  shareAtLeast(series: number, threshold: number): number {
    const total = this.weight(series);
    if (!(total > 0)) return 0;
    let above = 0;
    for (let at = series * this.bins, end = at + this.bins; at < end; at++) {
      const w = this.w[at]!;
      if (w > 0 && this.s[at]! / w >= threshold - 1e-12) above += w;
    }
    return above / total;
  }
}

/** Plain (unweighted) quantile with the series' convention: `sorted[floor(n × q)]`. */
export function quantileSorted(sorted: ArrayLike<number>, q: number): number | null {
  const n = sorted.length;
  if (n === 0) return null;
  return sorted[Math.min(n - 1, Math.floor(n * q))]!;
}

/** Fisher-Yates shuffle of an index array, in place. */
export function shuffle(order: Uint32Array, rng: Rng): void {
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = order[i]!;
    order[i] = order[j]!;
    order[j] = t;
  }
}
