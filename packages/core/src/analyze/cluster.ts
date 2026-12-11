// Clustering for the round audit and the session archetypes: the k-means problem solved the way
// the Ludomancy series solves it. `emeans` is the batch procedure of Part 10 (k-means++ start,
// shuffled batches, a decayed count and total per centre, a step that falls to 0.1 of its first
// value, a last pass that sets each centre to the mean of its members, several starts) with the
// two repairs of Part 11: the k-means++ start and the distance-aware revival, which removes a
// small cluster only when its centre is near a different centre. A rare type of round is small
// and far, and it is what an audit looks for. `lloyd` is the usual assign-all, move-all procedure
// from the same start: the report uses it to state that it does not reach a much smaller J.
//
// Everything is weighted (a row counts with its weight) and works on one flat Float64Array, so a
// million rows of 8 numbers cost 64 MB and no objects.

import { createRng, shuffle, type Rng } from './stats';

/** Row-major matrix: row i is `data[i * dim .. i * dim + dim)`. */
export interface Matrix {
  data: Float64Array;
  n: number;
  dim: number;
}

/** A matrix, or plain rows (`number[][]`) for small inputs and tests. */
export type Points = Matrix | ArrayLike<ArrayLike<number>>;

export interface ClusterOptions {
  /** How much each row counts. Default: 1 each. */
  weights?: ArrayLike<number>;
  /** Seed of the random generator. Default 1. */
  seed?: number;
  /** Independent starts; the result with the smallest J is kept. Default 5. */
  starts?: number;
}

export interface EmeansOptions extends ClusterOptions {
  /** Passes through the data. Default 2 (the series' value). */
  passes?: number;
  /** Rows in one batch. Default `defaultBatchSize(n, k)`: about 60 batches in one pass. */
  batchSize?: number;
  /** The first step (the weight of a batch in the decayed count and total). Default 1. */
  step?: number;
  /** Last step ÷ first step. Default 0.1 (the series' value). */
  stepEnd?: number;
  /**
   * The revival. `false` turns it off. `minShare`: a cluster is small below this share of the
   * mean cluster weight (default 0.1). `near`: a small cluster is removed only when its centre is
   * within `near` × √J of a different centre (default 2); `Infinity` gives the plain rule that
   * removes every small cluster.
   */
  revival?: false | { minShare?: number; near?: number };
}

export interface LloydOptions extends ClusterOptions {
  /** Most passes of one start. Default 100. */
  maxPasses?: number;
}

export interface ClusterResult {
  method: 'emeans' | 'lloyd';
  /** Clusters in the result. Smaller than the request when the data has fewer distinct rows. */
  k: number;
  dim: number;
  /** Centres, heaviest cluster first. */
  centres: number[][];
  /** Cluster of each row. */
  assignments: Int32Array;
  /** Total weight of each cluster. */
  weights: number[];
  /** Rows in each cluster. */
  counts: number[];
  /** Weighted mean squared distance of a row to its centre. Compare only at the same data and k. */
  J: number;
  /** J of every start, in the order they ran. */
  allJ: number[];
  /** Passes through the data of the start that was kept. */
  passes: number;
  /** Centres the revival moved, in the start that was kept. */
  revived: number;
  /** Small clusters the distance test kept, in the start that was kept. */
  keptSmall: number;
  /** Rows in one batch (e-means only). */
  batchSize: number | null;
}

export function toMatrix(points: Points): Matrix {
  if ('data' in points && points.data instanceof Float64Array) return points as Matrix;
  const rows = points as ArrayLike<ArrayLike<number>>;
  const n = rows.length;
  const dim = n ? rows[0]!.length : 0;
  const data = new Float64Array(n * dim);
  for (let i = 0; i < n; i++) for (let j = 0; j < dim; j++) data[i * dim + j] = rows[i]![j]!;
  return { data, n, dim };
}

/**
 * Rows in one e-means batch. The series says the e-means paper derives it from the number of
 * vectors, k and the passes, and does not print the formula. This default reproduces the two
 * values the series does print (512 for 30,000 sessions, 16,384 for 1,000,000 books): a power of
 * two near n ÷ 60, and never fewer than 8 rows for each centre.
 */
export function defaultBatchSize(n: number, k: number): number {
  if (n <= 0) return 1;
  const pow = Math.pow(2, Math.round(Math.log2(Math.max(1, n / 60))));
  return Math.max(1, Math.min(n, Math.max(pow, 8 * k)));
}

// The squared distance found by the last `nearest` call. A module variable, because returning a
// pair would allocate once per row and this runs tens of millions of times.
let nearestD2 = 0;

function nearest(data: Float64Array, off: number, dim: number, centres: Float64Array, k: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let c = 0; c < k; c++) {
    const co = c * dim;
    let d = 0;
    for (let j = 0; j < dim; j++) {
      const t = data[off + j]! - centres[co + j]!;
      d += t * t;
    }
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  nearestD2 = bestD;
  return best;
}

/**
 * k-means++: the first centre is a row drawn by weight; each next centre is a row drawn with a
 * chance in proportion to weight × squared distance to the nearest centre so far. It prefers rows
 * far from the centres already selected, so the rare rounds get centres. Stops early when every
 * row sits on a centre: the result then has fewer than k centres.
 */
export function kmeansPlusPlus(points: Points, k: number, options: { weights?: ArrayLike<number>; seed?: number } = {}): number[][] {
  const m = toMatrix(points);
  const flat = seed(m, k, options.weights ?? null, createRng(options.seed ?? 1));
  return unflatten(flat, m.dim);
}

function seed(m: Matrix, k: number, w: ArrayLike<number> | null, rng: Rng): Float64Array {
  const { data, n, dim } = m;
  const out = new Float64Array(Math.max(0, k) * dim);
  if (n === 0 || k <= 0) return out.subarray(0, 0);
  const d2 = new Float64Array(n).fill(Infinity);
  let total = 0;
  for (let i = 0; i < n; i++) total += w ? w[i]! : 1;
  let pick = pickByRunningSum(n, rng() * total, (i) => (w ? w[i]! : 1));
  let found = 0;
  for (;;) {
    out.set(data.subarray(pick * dim, pick * dim + dim), found * dim);
    found++;
    if (found >= k) break;
    const co = (found - 1) * dim;
    let mass = 0;
    for (let i = 0; i < n; i++) {
      let d = 0;
      const off = i * dim;
      for (let j = 0; j < dim; j++) {
        const t = data[off + j]! - out[co + j]!;
        d += t * t;
      }
      if (d < d2[i]!) d2[i] = d;
      mass += (w ? w[i]! : 1) * d2[i]!;
    }
    if (!(mass > 0)) break; // every row already sits on a centre
    pick = pickByRunningSum(n, rng() * mass, (i) => (w ? w[i]! : 1) * d2[i]!);
  }
  return out.subarray(0, found * dim);
}

function pickByRunningSum(n: number, target: number, mass: (i: number) => number): number {
  let run = 0;
  let last = 0;
  for (let i = 0; i < n; i++) {
    const v = mass(i);
    if (v > 0) {
      run += v;
      last = i;
      if (run > target) return i;
    }
  }
  return last;
}

function unflatten(flat: Float64Array, dim: number): number[][] {
  const out: number[][] = [];
  for (let c = 0; c * dim < flat.length; c++) out.push(Array.from(flat.subarray(c * dim, c * dim + dim)));
  return out;
}

interface Assigned {
  assignments: Int32Array;
  weights: Float64Array;
  counts: Int32Array;
  /** Squared distance of each row to its centre. */
  d2: Float64Array;
  J: number;
}

function assignAll(m: Matrix, centres: Float64Array, k: number, w: ArrayLike<number> | null): Assigned {
  const { data, n, dim } = m;
  const assignments = new Int32Array(n);
  const weights = new Float64Array(k);
  const counts = new Int32Array(k);
  const d2 = new Float64Array(n);
  let ss = 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const c = nearest(data, i * dim, dim, centres, k);
    const wi = w ? w[i]! : 1;
    assignments[i] = c;
    d2[i] = nearestD2;
    weights[c]! += wi;
    counts[c]!++;
    ss += wi * nearestD2;
    total += wi;
  }
  return { assignments, weights, counts, d2, J: total > 0 ? ss / total : 0 };
}

/**
 * Assign rows to given centres (the "keep the centres" step of a comparison). Returns the cluster
 * of each row, its squared distance, and J for these centres.
 */
export function assignToCentres(points: Points, centres: ArrayLike<ArrayLike<number>>, options: { weights?: ArrayLike<number> } = {}): { assignments: Int32Array; d2: Float64Array; weights: number[]; counts: number[]; J: number } {
  const m = toMatrix(points);
  const flat = toMatrix(centres).data;
  const a = assignAll(m, flat, centres.length, options.weights ?? null);
  return { assignments: a.assignments, d2: a.d2, weights: Array.from(a.weights), counts: Array.from(a.counts), J: a.J };
}

interface OneStart {
  centres: Float64Array;
  k: number;
  passes: number;
  revived: number;
  keptSmall: number;
}

function emeansOnce(m: Matrix, kWanted: number, w: ArrayLike<number> | null, rng: Rng, o: Required<Omit<EmeansOptions, 'weights' | 'seed' | 'starts' | 'revival'>> & { minShare: number; near: number; revive: boolean }): OneStart {
  const { data, n, dim } = m;
  const centres = new Float64Array(seed(m, kWanted, w, rng));
  const k = centres.length / dim;
  if (k === 0) return { centres, k, passes: 0, revived: 0, keptSmall: 0 };

  // The decayed count and total of each centre. They start empty, so the first batch that gives a
  // centre any rows puts it on the mean of those rows; a centre with no rows yet stays on its seed.
  const count = new Float64Array(k);
  const total = new Float64Array(k * dim);
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  const assign = new Int32Array(n);
  const batches = Math.ceil(n / o.batchSize);
  const allBatches = batches * o.passes;
  const batchW = new Float64Array(k);
  const batchSum = new Float64Array(k * dim);
  const passW = new Float64Array(k);
  const lastSum = new Float64Array(k * dim);
  let revived = 0;
  let keptSmall = 0;
  let b = 0;

  for (let pass = 0; pass < o.passes; pass++) {
    const last = pass === o.passes - 1;
    shuffle(order, rng);
    passW.fill(0);
    let passSS = 0;
    for (let start = 0; start < n; start += o.batchSize) {
      const end = Math.min(n, start + o.batchSize);
      // Geometric decay from `step` to `step × stepEnd` over all batches of all passes.
      const step = allBatches > 1 ? o.step * Math.pow(o.stepEnd, b / (allBatches - 1)) : o.step;
      batchW.fill(0);
      batchSum.fill(0);
      for (let p = start; p < end; p++) {
        const i = order[p]!;
        const off = i * dim;
        const c = nearest(data, off, dim, centres, k);
        const wi = w ? w[i]! : 1;
        assign[i] = c;
        batchW[c]! += wi;
        passW[c]! += wi;
        passSS += wi * nearestD2;
        const co = c * dim;
        for (let j = 0; j < dim; j++) batchSum[co + j]! += wi * data[off + j]!;
      }
      for (let c = 0; c < k; c++) {
        const co = c * dim;
        count[c] = (1 - step) * count[c]! + step * batchW[c]!;
        for (let j = 0; j < dim; j++) total[co + j] = (1 - step) * total[co + j]! + step * batchSum[co + j]!;
        if (count[c]! > 0) for (let j = 0; j < dim; j++) centres[co + j] = total[co + j]! / count[c]!;
        if (last) for (let j = 0; j < dim; j++) lastSum[co + j]! += batchSum[co + j]!;
      }
      b++;
    }
    if (last) {
      // "Set each centre to the mean of the rows that it got in the last pass."
      for (let c = 0; c < k; c++) if (passW[c]! > 0) for (let j = 0; j < dim; j++) centres[c * dim + j] = lastSum[c * dim + j]! / passW[c]!;
    } else if (o.revive) {
      const r = revival(m, k, centres, count, total, passW, passSS, assign, w, rng, o.minShare, o.near);
      revived += r.revived;
      keptSmall = r.kept;
    }
  }
  return { centres, k, passes: o.passes, revived, keptSmall };
}

/**
 * The revival after a pass. A cluster is small when it got less than `minShare` of the mean
 * cluster weight. The plain rule gives every small centre to a large cluster. The distance-aware
 * rule does so only when the small centre is near a different centre (within `near` × √J, J being
 * the mean squared distance of that pass): then it is a spare centre inside another cloud. A small
 * cluster that is far from every other centre is a rare type of round, and it stays.
 */
function revival(
  m: Matrix,
  k: number,
  centres: Float64Array,
  count: Float64Array,
  total: Float64Array,
  passW: Float64Array,
  passSS: number,
  assign: Int32Array,
  w: ArrayLike<number> | null,
  rng: Rng,
  minShare: number,
  near: number,
): { revived: number; kept: number } {
  const { data, n, dim } = m;
  let sum = 0;
  for (let c = 0; c < k; c++) sum += passW[c]!;
  if (!(sum > 0) || k < 2) return { revived: 0, kept: 0 };
  const limit = (minShare * sum) / k;
  const nearD2 = near * near * (passSS / sum);
  const donorW = Float64Array.from(passW);
  let revived = 0;
  let kept = 0;
  for (let c = 0; c < k; c++) {
    if (passW[c]! >= limit) continue;
    let remove = passW[c] === 0;
    if (!remove) {
      let dMin = Infinity;
      for (let o = 0; o < k; o++) {
        if (o === c) continue;
        let d = 0;
        for (let j = 0; j < dim; j++) {
          const t = centres[c * dim + j]! - centres[o * dim + j]!;
          d += t * t;
        }
        if (d < dMin) dMin = d;
      }
      remove = dMin <= nearD2;
    }
    if (!remove) {
      kept++;
      continue;
    }
    // Give the centre to the heaviest cluster: a member of it, drawn in proportion to weight ×
    // squared distance from that cluster's centre (the k-means++ rule inside one cluster).
    let donor = -1;
    for (let o = 0; o < k; o++) if (o !== c && passW[o]! >= limit && (donor < 0 || donorW[o]! > donorW[donor]!)) donor = o;
    if (donor < 0) continue;
    const dOff = donor * dim;
    const mass = (i: number): number => {
      if (assign[i] !== donor) return 0;
      let d = 0;
      for (let j = 0; j < dim; j++) {
        const t = data[i * dim + j]! - centres[dOff + j]!;
        d += t * t;
      }
      return (w ? w[i]! : 1) * d;
    };
    let all = 0;
    for (let i = 0; i < n; i++) all += mass(i);
    if (!(all > 0)) continue; // the donor is one repeated row: a second centre there gains nothing
    const pick = pickByRunningSum(n, rng() * all, mass);
    centres.set(data.subarray(pick * dim, pick * dim + dim), c * dim);
    count[c] = 0;
    total.fill(0, c * dim, c * dim + dim);
    // The next spare centre should go to a different large cluster.
    donorW[donor] = donorW[donor]! / 2;
    revived++;
  }
  return { revived, kept };
}

function lloydOnce(m: Matrix, kWanted: number, w: ArrayLike<number> | null, rng: Rng, maxPasses: number): OneStart {
  const { data, n, dim } = m;
  const centres = new Float64Array(seed(m, kWanted, w, rng));
  const k = centres.length / dim;
  const assign = new Int32Array(n).fill(-1);
  const sumW = new Float64Array(k);
  const sum = new Float64Array(k * dim);
  let passes = 0;
  while (k > 0 && passes < maxPasses) {
    passes++;
    let changed = 0;
    sumW.fill(0);
    sum.fill(0);
    for (let i = 0; i < n; i++) {
      const off = i * dim;
      const c = nearest(data, off, dim, centres, k);
      if (assign[i] !== c) {
        assign[i] = c;
        changed++;
      }
      const wi = w ? w[i]! : 1;
      sumW[c]! += wi;
      for (let j = 0; j < dim; j++) sum[c * dim + j]! += wi * data[off + j]!;
    }
    if (changed === 0) break;
    // An empty cluster keeps its centre: moving it into a large cluster would be the plain
    // revival, which removes the small far clusters.
    for (let c = 0; c < k; c++) if (sumW[c]! > 0) for (let j = 0; j < dim; j++) centres[c * dim + j] = sum[c * dim + j]! / sumW[c]!;
  }
  return { centres, k, passes, revived: 0, keptSmall: 0 };
}

function finish(method: 'emeans' | 'lloyd', m: Matrix, w: ArrayLike<number> | null, best: OneStart, allJ: number[], batchSize: number | null): ClusterResult {
  const a = assignAll(m, best.centres, best.k, w);
  // Drop centres that hold no row and list the heaviest cluster first, so a report reads the same
  // way for every seed.
  const live: number[] = [];
  for (let c = 0; c < best.k; c++) if (a.counts[c]! > 0) live.push(c);
  live.sort((x, y) => a.weights[y]! - a.weights[x]! || x - y);
  const remap = new Int32Array(best.k).fill(-1);
  live.forEach((c, i) => (remap[c] = i));
  const assignments = new Int32Array(m.n);
  for (let i = 0; i < m.n; i++) assignments[i] = remap[a.assignments[i]!]!;
  return {
    method,
    k: live.length,
    dim: m.dim,
    centres: live.map((c) => Array.from(best.centres.subarray(c * m.dim, c * m.dim + m.dim))),
    assignments,
    weights: live.map((c) => a.weights[c]!),
    counts: live.map((c) => a.counts[c]!),
    J: a.J,
    allJ,
    passes: best.passes,
    revived: best.revived,
    keptSmall: best.keptSmall,
    batchSize,
  };
}

function runStarts(m: Matrix, w: ArrayLike<number> | null, starts: number, seedValue: number, once: (rng: Rng) => OneStart): { best: OneStart; allJ: number[] } {
  const rng = createRng(seedValue);
  let best: OneStart | null = null;
  let bestJ = Infinity;
  const allJ: number[] = [];
  for (let s = 0; s < Math.max(1, starts); s++) {
    const r = once(rng);
    const J = r.k > 0 ? assignAll(m, r.centres, r.k, w).J : 0;
    allJ.push(J);
    if (!best || J < bestJ) {
      best = r;
      bestJ = J;
    }
  }
  return { best: best!, allJ };
}

/** e-means with a k-means++ start and the distance-aware revival. See the file header. */
export function emeans(points: Points, k: number, options: EmeansOptions = {}): ClusterResult {
  const m = toMatrix(points);
  const w = options.weights ?? null;
  const kk = Math.max(1, Math.min(Math.floor(k), m.n));
  const batchSize = Math.max(1, Math.min(m.n || 1, Math.floor(options.batchSize ?? defaultBatchSize(m.n, kk))));
  const rev = options.revival === false || options.revival === undefined ? {} : options.revival;
  const o = {
    passes: Math.max(1, Math.floor(options.passes ?? 2)),
    batchSize,
    step: Math.min(1, Math.max(1e-6, options.step ?? 1)),
    stepEnd: Math.min(1, Math.max(1e-6, options.stepEnd ?? 0.1)),
    revive: options.revival !== false,
    minShare: rev.minShare ?? 0.1,
    near: rev.near ?? 2,
  };
  const { best, allJ } = runStarts(m, w, options.starts ?? 5, options.seed ?? 1, (rng) => emeansOnce(m, kk, w, rng, o));
  return finish('emeans', m, w, best, allJ, batchSize);
}

/** Lloyd k-means from a k-means++ start: the cross-check for `emeans`. */
export function lloyd(points: Points, k: number, options: LloydOptions = {}): ClusterResult {
  const m = toMatrix(points);
  const w = options.weights ?? null;
  const kk = Math.max(1, Math.min(Math.floor(k), m.n));
  const { best, allJ } = runStarts(m, w, options.starts ?? 5, options.seed ?? 1, (rng) => lloydOnce(m, kk, w, rng, options.maxPasses ?? 100));
  return finish('lloyd', m, w, best, allJ, null);
}

export interface SilhouetteOptions {
  weights?: ArrayLike<number>;
  /** Most rows the calculation reads. A larger input is sampled (by weight). Default 2000. */
  sample?: number;
  seed?: number;
}

/**
 * Mean silhouette: for one row, a = mean distance to the rows of its own group, b = mean distance
 * to the rows of the nearest other group, s = (b − a) ÷ max(a, b). Near 1: a clear group. Near 0:
 * on a border. The cost grows with the square of the rows, so a large input is read through a
 * sample drawn by weight; the sampled rows then count 1 each, like simulated rounds.
 * Returns null when the rows read fall in fewer than 2 groups.
 */
export function silhouette(points: Points, assignments: ArrayLike<number>, options: SilhouetteOptions = {}): number | null {
  return silhouettes(points, [assignments], options)[0]!;
}

/**
 * The mean silhouette of several groupings of the same rows (one for each k of a sweep). The
 * distance between two rows does not depend on the grouping, so it is calculated once and used
 * for every grouping; all groupings are read through the same sample.
 */
export function silhouettes(points: Points, groupings: ArrayLike<ArrayLike<number>>, options: SilhouetteOptions = {}): Array<number | null> {
  const m = toMatrix(points);
  const { data, n, dim } = m;
  const cap = Math.max(2, Math.floor(options.sample ?? 2000));
  let rows: Uint32Array;
  let pw: Float64Array;
  if (n <= cap) {
    rows = new Uint32Array(n);
    pw = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      rows[i] = i;
      pw[i] = options.weights ? options.weights[i]! : 1;
    }
  } else {
    const rng = createRng(options.seed ?? 1);
    rows = new Uint32Array(cap);
    pw = new Float64Array(cap).fill(1);
    if (options.weights) {
      const cum = new Float64Array(n);
      let run = 0;
      for (let i = 0; i < n; i++) cum[i] = run += options.weights[i]!;
      for (let s = 0; s < cap; s++) {
        const target = rng() * run;
        let lo = 0;
        let hi = n - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (cum[mid]! <= target) lo = mid + 1;
          else hi = mid;
        }
        rows[s] = lo;
      }
    } else {
      for (let s = 0; s < cap; s++) rows[s] = Math.floor(rng() * n);
    }
  }
  const count = rows.length;
  const G = groupings.length;
  // For each grouping: the group of each sampled row, the weight of each group, and the sums.
  const group: Int32Array[] = [];
  const groupW: Float64Array[] = [];
  const sums: Float64Array[] = [];
  const usable: boolean[] = [];
  for (let g = 0; g < G; g++) {
    const a = groupings[g]!;
    const of = new Int32Array(count);
    let k = 0;
    for (let s = 0; s < count; s++) {
      of[s] = a[rows[s]!]!;
      k = Math.max(k, of[s]! + 1);
    }
    const gw = new Float64Array(k);
    for (let s = 0; s < count; s++) gw[of[s]!]! += pw[s]!;
    let groups = 0;
    for (let c = 0; c < k; c++) if (gw[c]! > 0) groups++;
    group.push(of);
    groupW.push(gw);
    // One row of sums for each sampled row: the weighted distance to the rows of each group.
    sums.push(new Float64Array(count * k));
    usable.push(groups >= 2);
  }

  // Each pair of rows once: the distance serves both rows, in every grouping.
  for (let s = 0; s < count; s++) {
    const off = rows[s]! * dim;
    for (let t = s + 1; t < count; t++) {
      const o2 = rows[t]! * dim;
      let d = 0;
      for (let j = 0; j < dim; j++) {
        const v = data[off + j]! - data[o2 + j]!;
        d += v * v;
      }
      d = Math.sqrt(d);
      for (let g = 0; g < G; g++) {
        const of = group[g]!;
        const k = groupW[g]!.length;
        sums[g]![s * k + of[t]!]! += pw[t]! * d;
        sums[g]![t * k + of[s]!]! += pw[s]! * d;
      }
    }
  }

  const acc = new Float64Array(G);
  let accW = 0;
  for (let s = 0; s < count; s++) {
    for (let g = 0; g < G; g++) {
      if (!usable[g]) continue;
      const own = group[g]![s]!;
      const gw = groupW[g]!;
      const k = gw.length;
      const sum = sums[g]!;
      const ownW = gw[own]! - pw[s]!;
      let value = 0; // a row alone in its group has no silhouette: count it as 0
      if (ownW > 0) {
        const a = sum[s * k + own]! / ownW;
        let bMin = Infinity;
        for (let c = 0; c < k; c++) if (c !== own && gw[c]! > 0) bMin = Math.min(bMin, sum[s * k + c]! / gw[c]!);
        const top = Math.max(a, bMin);
        value = top > 0 && Number.isFinite(top) ? (bMin - a) / top : 0;
      }
      acc[g]! += pw[s]! * value;
    }
    accW += pw[s]!;
  }
  return usable.map((ok, g) => (ok && accW > 0 ? acc[g]! / accW : null));
}

/**
 * The series' rule for the number of groups: take the mean silhouette of each k, then select the
 * largest k that is not more than `slack` (0.01) below the best value. Never select k with J:
 * more centres always give a smaller J.
 */
export function selectK(scores: Array<{ k: number; silhouette: number | null }>, slack = 0.01): number | null {
  const usable = scores.filter((s): s is { k: number; silhouette: number } => s.silhouette !== null);
  if (!usable.length) return null;
  const best = Math.max(...usable.map((s) => s.silhouette));
  return Math.max(...usable.filter((s) => s.silhouette >= best - slack).map((s) => s.k));
}
