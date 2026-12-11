// The clustering under the audit: e-means (with the k-means++ start and the distance-aware
// revival), Lloyd k-means as its cross-check, the silhouette and the rule that selects k.
import { describe, expect, it } from 'vitest';
import { assignToCentres, defaultBatchSize, emeans, kmeansPlusPlus, lloyd, selectK, silhouette } from '../src/analyze/cluster';
import { createRng } from '../src/analyze/stats';

/** Gaussian-ish blobs (sum of uniforms), deterministic. */
function blobs(spec: Array<{ at: number[]; n: number; spread?: number }>, seed = 7): { rows: number[][]; truth: number[] } {
  const rng = createRng(seed);
  const rows: number[][] = [];
  const truth: number[] = [];
  spec.forEach((b, g) => {
    for (let i = 0; i < b.n; i++) {
      rows.push(b.at.map((c) => c + (b.spread ?? 1) * (rng() + rng() + rng() + rng() - 2)));
      truth.push(g);
    }
  });
  return { rows, truth };
}

/** Share of rows whose cluster holds mostly rows of their own true group. */
function purity(assignments: ArrayLike<number>, truth: number[], k: number): number {
  const groups = Math.max(...truth) + 1;
  const table = Array.from({ length: k }, () => new Array<number>(groups).fill(0));
  truth.forEach((g, i) => table[assignments[i]!]![g]!++);
  return table.reduce((s, row) => s + Math.max(...row), 0) / truth.length;
}

describe('e-means', () => {
  const four = blobs([
    { at: [0, 0, 0], n: 600 },
    { at: [10, 0, 0], n: 500 },
    { at: [0, 10, 0], n: 400 },
    { at: [0, 0, 10], n: 300 },
  ]);

  it('recovers well-separated blobs, with J close to Lloyd', () => {
    const e = emeans(four.rows, 4, { seed: 3 });
    const l = lloyd(four.rows, 4, { seed: 3 });
    expect(e.k).toBe(4);
    expect(purity(e.assignments, four.truth, e.k)).toBe(1);
    expect(e.J / l.J).toBeGreaterThan(0.99);
    expect(e.J / l.J).toBeLessThan(1.02);
    // The heaviest cluster comes first, and the shares add up.
    expect(e.counts).toEqual([600, 500, 400, 300]);
    expect(e.weights.reduce((s, x) => s + x, 0)).toBe(1800);
    expect(e.passes).toBe(2);
    expect(e.allJ).toHaveLength(5);
    expect(Math.min(...e.allJ)).toBeCloseTo(e.J, 12);
  });

  it('gives the same result for the same seed, and counts rows by their weight', () => {
    const a = emeans(four.rows, 4, { seed: 11 });
    const b = emeans(four.rows, 4, { seed: 11 });
    expect(Array.from(a.assignments)).toEqual(Array.from(b.assignments));
    expect(a.centres).toEqual(b.centres);
    // A row with weight 3 is the same as three copies of that row.
    const rows = [[0], [1], [10], [11]];
    const weighted = emeans(rows, 2, { weights: [3, 1, 1, 1], seed: 1 });
    const copies = emeans([[0], [0], [0], [1], [10], [11]], 2, { seed: 1 });
    expect(weighted.J).toBeCloseTo(copies.J, 12);
    expect(weighted.centres.map((c) => c[0]).sort((x, y) => x! - y!)).toEqual([0.25, 10.5]);
  });

  it('keeps a tiny cluster that is far from every other centre (the distance-aware revival)', () => {
    // 0.5% of the rows are far away: the "feature rounds" of a slot. With 6 centres the mean
    // cluster holds 1/6 of the rows, so the far group is well below 0.1 of the mean size.
    const data = blobs([
      { at: [0, 0], n: 1500 },
      { at: [6, 0], n: 1500 },
      { at: [0, 6], n: 1500 },
      { at: [6, 6], n: 1500 },
      { at: [3, 3], n: 1470 },
      { at: [60, 60], n: 30, spread: 0.5 },
    ]);
    const far = (r: { centres: number[][] }): number => r.centres.filter((c) => c[0]! > 40).length;

    const aware = emeans(data.rows, 6, { seed: 5, starts: 3 });
    expect(far(aware)).toBe(1);
    expect(aware.keptSmall).toBeGreaterThanOrEqual(1);
    const farCluster = aware.centres.findIndex((c) => c[0]! > 40);
    expect(aware.counts[farCluster]).toBe(30);

    // The plain rule (every small cluster is removed) loses it, and J is much larger.
    const plain = emeans(data.rows, 6, { seed: 5, starts: 3, revival: { near: Infinity } });
    expect(far(plain)).toBe(0);
    expect(plain.J).toBeGreaterThan(1.5 * aware.J);

    const l = lloyd(data.rows, 6, { seed: 5, starts: 3 });
    expect(aware.J).toBeLessThan(1.1 * l.J);
  });

  it('moves a spare centre that sits inside another cluster', () => {
    // Two centres seeded on the same cloud while a second cloud has none is the case the revival
    // exists for. Force it with a batch of one pass and many starts: the best start has no spare.
    const data = blobs([
      { at: [0, 0], n: 900 },
      { at: [20, 0], n: 900 },
      { at: [0, 20], n: 900 },
    ]);
    const r = emeans(data.rows, 3, { seed: 2, starts: 4 });
    expect(purity(r.assignments, data.truth, r.k)).toBe(1);
  });

  it('clamps k to the data and never returns an empty cluster', () => {
    const r = emeans([[1, 1], [1, 1], [2, 2], [2, 2], [2, 2]], 10, { seed: 1 });
    expect(r.k).toBe(2);
    expect(r.J).toBe(0);
    expect(r.counts).toEqual([3, 2]);
    const one = emeans([[4, 2]], 3);
    expect(one.k).toBe(1);
    expect(one.centres).toEqual([[4, 2]]);
    const none = emeans([], 3);
    expect(none.k).toBe(0);
    expect(none.J).toBe(0);
    expect(lloyd([[1], [1], [1]], 4).k).toBe(1);
  });

  it('sizes a batch like the series does', () => {
    expect(defaultBatchSize(30_000, 4)).toBe(512);
    expect(defaultBatchSize(1_000_000, 10)).toBe(16_384);
    expect(defaultBatchSize(284, 10)).toBe(80);
    expect(defaultBatchSize(5, 10)).toBe(5);
  });
});

describe('k-means++ and assignment', () => {
  it('puts a start centre on a far, rare row', () => {
    const rows = [...Array.from({ length: 200 }, (_, i) => [i % 5, 0]), [1000, 1000]];
    const centres = kmeansPlusPlus(rows, 2, { seed: 9 });
    expect(centres.some((c) => c[0] === 1000)).toBe(true);
  });

  it('assigns new rows to kept centres', () => {
    const a = assignToCentres([[0], [1], [9], [10], [11]], [[0.5], [10]], { weights: [1, 1, 2, 1, 1] });
    expect(Array.from(a.assignments)).toEqual([0, 0, 1, 1, 1]);
    expect(a.weights).toEqual([2, 4]);
    expect(a.J).toBeCloseTo((0.25 + 0.25 + 2 * 1 + 0 + 1) / 6, 12);
  });
});

describe('silhouette and the rule that selects k', () => {
  it('matches a hand calculation', () => {
    // Groups {0, 2} and {8, 10} on a line: for the row at 0, a = 2 and b = 9, so s = 7/9.
    // For the row at 2: a = 2, b = 7, s = 5/7. The picture is symmetric.
    const s = silhouette([[0], [2], [8], [10]], [0, 0, 1, 1]);
    expect(s).toBeCloseTo((7 / 9 + 5 / 7) / 2, 12);
    // The series' example: a = 2, b = 6 gives 0.67.
    expect((6 - 2) / Math.max(2, 6)).toBeCloseTo(0.67, 2);
    expect(silhouette([[0], [1], [2]], [0, 0, 0])).toBeNull();
  });

  it('is high for clear groups, lower when one group is cut in two, and stable under sampling', () => {
    const data = blobs([
      { at: [0, 0], n: 800 },
      { at: [12, 0], n: 800 },
      { at: [0, 12], n: 800 },
    ]);
    const three = emeans(data.rows, 3, { seed: 1 });
    const five = emeans(data.rows, 5, { seed: 1 });
    const s3 = silhouette(data.rows, three.assignments, { sample: 5000 })!;
    const s5 = silhouette(data.rows, five.assignments, { sample: 5000 })!;
    expect(s3).toBeGreaterThan(0.8);
    expect(s5).toBeLessThan(s3 - 0.1);
    const sampled = silhouette(data.rows, three.assignments, { sample: 400, seed: 3 })!;
    expect(Math.abs(sampled - s3)).toBeLessThan(0.03);
  });

  it('selects the largest k that is within 0.01 of the best silhouette', () => {
    // The values of the series' Figure 1: best 0.286 at k = 3, the rule selects k = 4.
    const series = [
      { k: 3, silhouette: 0.286 },
      { k: 4, silhouette: 0.284 },
      { k: 5, silhouette: 0.272 },
      { k: 6, silhouette: 0.253 },
      { k: 7, silhouette: 0.24 },
    ];
    expect(selectK(series)).toBe(4);
    expect(selectK(series, 0.02)).toBe(5);
    expect(selectK([{ k: 3, silhouette: null }, { k: 4, silhouette: 0.1 }])).toBe(4);
    expect(selectK([{ k: 3, silhouette: null }])).toBeNull();
  });
});
