// The round audit (Ludomancy Part 11): each book as 8 numbers, the books as clusters, and three
// shares for each cluster: of the time, of the money and of the news. A cluster with much time
// and little news is dead time. A cluster with much news and almost no money is a promise the
// game does not keep. Then the rules (a rule is a test on one book; the audit says which clusters
// hold the failures) and the far books (the 0.1% farthest from their centre: the distance finds
// an error that gives an impossible combination of numbers).
//
// The clusters are not rule-based classes: they are the centres e-means finds, named afterwards.
// The names here are a heuristic over the members of a cluster; the numbers are the result.

import { assignToCentres, emeans, lloyd, silhouette, type ClusterResult } from './cluster';
import { applyScale, distinctNames, fitScale, keptModel, type Scale } from './encode';
import type { BeliefRows } from './belief';
import { fmt } from './belief';
import { isUnexplained } from './level1';
import { percent, plain } from './headline';
import { createRng, ratio } from './stats';
import type { BookTable } from './table';
import type { Check, ClusterRow, FarBook, KeptModel, RoundAudit, RuleRow } from './types';

export const ROUND_COLUMNS = ['Payout', 'Travel', 'Letdown', 'Delight', 'Share of the largest step', 'Steps with news', 'Reels of a tease', 'Free spins'];
/** The amounts (payouts differ by a factor of 1,000 and more): they pass through the logarithm. */
export const ROUND_LOG = [true, true, true, true, false, false, false, false];
const DIM = ROUND_COLUMNS.length;

/** The 8 numbers of each book, unscaled, row-major. */
export function encodeRounds(t: BookTable, b: BeliefRows): Float64Array {
  const raw = new Float64Array(t.n * DIM);
  for (let i = 0; i < t.n; i++) {
    const o = i * DIM;
    raw[o] = t.x[i]!;
    raw[o + 1] = b.travel[i]!;
    raw[o + 2] = b.letdown[i]!;
    raw[o + 3] = b.delight[i]!;
    raw[o + 4] = b.largestShare[i]!;
    raw[o + 5] = b.newsSteps[i]!;
    raw[o + 6] = t.teaseReels[i]!;
    raw[o + 7] = t.freeSpins[i]!;
  }
  return raw;
}

export interface AuditOptions {
  k: number;
  seed: number;
  starts: number;
  passes: number;
  batchSize?: number;
  step?: number;
  near?: number;
  minShare?: number;
  silhouetteSample: number;
  /** Above this many books, Lloyd is fitted on a sample and scored on all books. */
  lloydMaxRows: number;
  farListed: number;
  dudThreshold: number;
  winCap: number | null;
}

/** The rules of Part 11, plus the planted errors its far-book test names. Each is a test on one book. */
interface Rule {
  id: string;
  rule: string;
  fails: (i: number) => boolean;
}

function rulesFor(t: BookTable, b: BeliefRows, o: AuditOptions): Rule[] {
  const slack = 1e-9;
  const rules: Rule[] = [
    { id: 'ldw', rule: '0 < payout < price of the round', fails: (i) => t.x[i]! > 0 && t.x[i]! < t.price - slack },
    { id: 'blank-tease', rule: 'tease and payout < price of the round', fails: (i) => t.tease[i] === 1 && t.x[i]! < t.price - slack },
    { id: 'dud-feature', rule: `feature and payout < ${o.dudThreshold}×`, fails: (i) => t.feature[i] === 1 && t.x[i]! < o.dudThreshold - slack },
    { id: 'belief-fall', rule: 'belief falls 50× or more from its highest value', fails: (i) => b.maxFall[i]! >= 50 - slack },
    { id: 'feature-no-spins', rule: 'the feature starts and has no free spins', fails: (i) => t.feature[i] === 1 && t.freeSpins[i] === 0 },
    { id: 'unexplained-payout', rule: 'the events do not add up to the payout', fails: (i) => isUnexplained(t.paidEnd[i]!, t.x[i]!, t.credit, o.winCap) },
  ];
  if (o.winCap !== null) {
    const cap = o.winCap;
    rules.push({ id: 'above-cap', rule: `payout above the win cap of ${cap}×`, fails: (i) => t.x[i]! > cap + slack });
    rules.push({ id: 'at-cap', rule: `payout at the win cap of ${cap}×`, fails: (i) => Math.abs(t.x[i]! - cap) <= slack });
  }
  return rules;
}

interface Sums {
  books: number;
  w: number;
  time: number;
  money: number;
  news: number;
  letdown: number;
  delight: number;
  feature: number;
  tease: number;
  ldw: number;
  zero: number;
  raw: number[];
}

/** Shares of each cluster for given assignments: used by the audit and by a comparison. */
export function clusterSums(t: BookTable, b: BeliefRows, raw: Float64Array, assignments: Int32Array, k: number): { sums: Sums[]; total: Sums } {
  const blank = (): Sums => ({ books: 0, w: 0, time: 0, money: 0, news: 0, letdown: 0, delight: 0, feature: 0, tease: 0, ldw: 0, zero: 0, raw: new Array<number>(DIM).fill(0) });
  const sums = Array.from({ length: k }, blank);
  const total = blank();
  const slack = 1e-9;
  const add = (s: Sums, i: number): void => {
    const wi = t.w[i]!;
    const xi = t.x[i]!;
    s.books++;
    s.w += wi;
    s.time += wi * t.seconds[i]!;
    s.money += wi * xi;
    s.news += wi * b.travel[i]!;
    s.letdown += wi * b.letdown[i]!;
    s.delight += wi * b.delight[i]!;
    if (t.feature[i]) s.feature += wi;
    if (t.tease[i]) s.tease += wi;
    if (xi > 0 && xi < t.price - slack) s.ldw += wi;
    if (xi === 0) s.zero += wi;
    for (let j = 0; j < DIM; j++) s.raw[j]! += wi * raw[i * DIM + j]!;
  };
  for (let i = 0; i < t.n; i++) {
    add(sums[assignments[i]!]!, i);
    add(total, i);
  }
  return { sums, total };
}

/** A name from the members of a cluster. A heuristic: the series' own names were given by a person. */
function nameOf(s: Sums, total: Sums, price: number, dudThreshold: number): string {
  const part = (v: number): number => (s.w > 0 ? v / s.w : 0);
  const meanPayout = part(s.money);
  const newsShare = total.news > 0 ? s.news / total.news : 0;
  const timeShare = total.time > 0 ? s.time / total.time : 0;
  if (part(s.feature) > 0.5) return meanPayout < dudThreshold ? 'Feature that pays little' : 'Feature';
  if (part(s.tease) > 0.5) return meanPayout < price ? 'Blank tease' : 'Tease with a win';
  if (part(s.zero) > 0.5) {
    if (part(s.raw[4]!) >= 0.9) return 'Dead spin, one step';
    return timeShare > 0 && newsShare / timeShare >= 1 ? 'False start' : 'Dead spin';
  }
  if (part(s.ldw) > 0.5) return 'Small win';
  if (meanPayout < 5 * price) return 'Line win';
  return meanPayout < 20 * price ? 'Large win' : 'Big win';
}

function rowsOf(sums: Sums[], total: Sums, names: string[], centres: number[][]): ClusterRow[] {
  const share = (v: number, all: number): number => (all > 0 ? v / all : 0);
  return sums.map((s, c) => {
    const time = share(s.time, total.time);
    const money = share(s.money, total.money);
    const news = share(s.news, total.news);
    const perTime = ratio(news, time);
    return {
      name: names[c]!,
      books: s.books,
      rounds: share(s.w, total.w),
      time,
      money,
      news,
      meanPayout: share(s.money, s.w),
      newsPerTime: perTime,
      newsPerMoney: ratio(news, money),
      // "A cluster lacks engagement if its share of the news is less than half of its share of the time."
      lacksEngagement: perTime !== null && perTime < 0.5,
      featureRounds: share(s.feature, s.w),
      teaseRounds: share(s.tease, s.w),
      ldwRounds: share(s.ldw, s.w),
      letdown: share(s.letdown, total.letdown),
      delight: share(s.delight, total.delight),
      centre: centres[c] ? [...centres[c]!] : [],
      means: s.raw.map((v) => share(v, s.w)),
    };
  });
}

/** The cross-check must not cost more than the clustering it checks: Lloyd stops here if it has not settled. */
const LLOYD_PASSES = 60;

/** Lloyd on the same data. Above `maxRows` books it is fitted on a uniform sample of rows and scored on all of them. */
function lloydCheck(z: Float64Array, n: number, w: Float64Array, k: number, o: AuditOptions): { J: number; passes: number; sampled: boolean } {
  const starts = Math.min(o.starts, 3);
  if (n <= o.lloydMaxRows) {
    const l = lloyd({ data: z, n, dim: DIM }, k, { weights: w, seed: o.seed, starts, maxPasses: LLOYD_PASSES });
    return { J: l.J, passes: l.passes, sampled: false };
  }
  const rng = createRng(o.seed + 17);
  const m = o.lloydMaxRows;
  const data = new Float64Array(m * DIM);
  const sw = new Float64Array(m);
  // An even stride with a random offset inside each stride: every part of the file is read.
  const stride = n / m;
  for (let s = 0; s < m; s++) {
    const i = Math.min(n - 1, Math.floor((s + rng()) * stride));
    data.set(z.subarray(i * DIM, i * DIM + DIM), s * DIM);
    sw[s] = w[i]!;
  }
  const l = lloyd({ data, n: m, dim: DIM }, k, { weights: sw, seed: o.seed, starts, maxPasses: LLOYD_PASSES });
  const all = assignToCentres({ data: z, n, dim: DIM }, l.centres, { weights: w });
  return { J: all.J, passes: l.passes, sampled: true };
}

export interface AuditResult {
  audit: RoundAudit;
  model: KeptModel;
  checks: Check[];
  /** The unscaled 8 numbers, kept for a comparison with a baseline. */
  raw: Float64Array;
}

export function roundAudit(t: BookTable, b: BeliefRows, o: AuditOptions): AuditResult {
  const n = t.n;
  const raw = encodeRounds(t, b);
  const scale: Scale = fitScale(raw, DIM, ROUND_LOG, t.w);
  const z = applyScale(raw, DIM, scale);
  const points = { data: z, n, dim: DIM };
  const e: ClusterResult = emeans(points, o.k, {
    weights: t.w,
    seed: o.seed,
    starts: o.starts,
    passes: o.passes,
    ...(o.batchSize ? { batchSize: o.batchSize } : {}),
    ...(o.step ? { step: o.step } : {}),
    revival: { ...(o.near !== undefined ? { near: o.near } : {}), ...(o.minShare !== undefined ? { minShare: o.minShare } : {}) },
  });
  const k = e.k;
  const l = k > 0 ? lloydCheck(z, n, t.w, k, o) : null;
  const sil = k > 1 ? silhouette(points, e.assignments, { weights: t.w, sample: o.silhouetteSample, seed: o.seed }) : null;

  const { sums, total } = clusterSums(t, b, raw, e.assignments, k);
  const names = distinctNames(
    sums.map((s) => nameOf(s, total, t.price, o.dudThreshold)),
    (c) => `≈ ${plain(sums[c]!.w > 0 ? sums[c]!.money / sums[c]!.w : 0)}×`,
  );
  const clusters = rowsOf(sums, total, names, e.centres);

  const dead = clusters.filter((c) => c.lacksEngagement);
  const deadTime = { time: dead.reduce((s, c) => s + c.time, 0), news: dead.reduce((s, c) => s + c.news, 0), rounds: dead.reduce((s, c) => s + c.rounds, 0), clusters: dead.map((c) => c.name) };

  // "The rounds with a feature have clusters of their own."
  let featurePurity: number | null = null;
  if (total.feature > 0 && total.feature < total.w * (1 - 1e-12)) {
    let own = 0;
    sums.forEach((s) => {
      if (s.w > 0 && s.feature / s.w > 0.5) own += s.feature;
    });
    featurePurity = own / total.feature;
  }

  // ── the rules ───────────────────────────────────────────────────────────────────────
  const rules = rulesFor(t, b, o);
  const failW = rules.map(() => new Float64Array(k));
  const failBooks = new Int32Array(rules.length);
  const failMoney = new Float64Array(rules.length);
  for (let i = 0; i < n; i++) {
    for (let r = 0; r < rules.length; r++) {
      if (!rules[r]!.fails(i)) continue;
      failBooks[r]!++;
      failW[r]![e.assignments[i]!]! += t.w[i]!;
      failMoney[r]! += t.w[i]! * t.x[i]!;
    }
  }
  const ruleRows: RuleRow[] = rules.map((rule, r) => {
    const all = failW[r]!.reduce((s, v) => s + v, 0);
    return {
      id: rule.id,
      rule: rule.rule,
      books: failBooks[r]!,
      rounds: total.w > 0 ? all / total.w : 0,
      money: total.money > 0 ? failMoney[r]! / total.money : 0,
      clusters: Array.from(failW[r]!)
        .map((v, c) => ({ cluster: names[c]!, share: all > 0 ? v / all : 0 }))
        .filter((c) => c.share >= 0.005)
        .sort((x, y) => y.share - x.share)
        .slice(0, 4),
    };
  });

  // ── the far books ───────────────────────────────────────────────────────────────────
  const d2 = k > 0 ? assignToCentres(points, e.centres, { weights: t.w }).d2 : new Float64Array(n);
  const farCount = n > 0 ? Math.max(1, Math.floor(n / 1000)) : 0;
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  order.sort((x, y) => d2[y]! - d2[x]! || x - y);
  let farFeature = 0;
  let farRetrigger = 0;
  let holdsMax = false;
  let maxPayout = 0;
  for (let i = 0; i < n; i++) if (t.x[i]! > maxPayout) maxPayout = t.x[i]!;
  const farBooks: FarBook[] = [];
  for (let p = 0; p < farCount; p++) {
    const i = order[p]!;
    if (t.feature[i]) farFeature++;
    if (t.retriggers[i]! > 0) farRetrigger++;
    if (t.x[i] === maxPayout) holdsMax = true;
    if (p < o.farListed) {
      farBooks.push({
        row: i,
        cluster: names[e.assignments[i]!] ?? '',
        distance: Math.sqrt(d2[i]!),
        payout: t.x[i]!,
        values: Array.from(raw.subarray(i * DIM, i * DIM + DIM)),
        feature: t.feature[i] === 1,
        rules: rules.filter((r) => r.fails(i)).map((r) => r.id),
      });
    }
  }
  const markov = [4, 9, 16, 25].map((m) => {
    let beyond = 0;
    for (let i = 0; i < n; i++) if (d2[i]! > m * e.J) beyond += t.w[i]!;
    return { m, limit: 1 / m, share: total.w > 0 ? beyond / total.w : 0 };
  });

  const audit: RoundAudit = {
    columns: [...ROUND_COLUMNS],
    requestedK: o.k,
    k,
    J: e.J,
    allJ: e.allJ,
    lloydJ: l ? l.J : null,
    lloydPasses: l ? l.passes : null,
    lloydSampled: l ? l.sampled : false,
    silhouette: sil,
    starts: e.allJ.length,
    passes: e.passes,
    batchSize: e.batchSize,
    revived: e.revived,
    keptSmall: e.keptSmall,
    clusters,
    deadTime,
    featurePurity,
    rules: ruleRows,
    far: { count: farCount, featureShare: farCount ? farFeature / farCount : 0, retriggerShare: farCount ? farRetrigger / farCount : 0, holdsMaxPayout: holdsMax, books: farBooks },
    markov,
  };

  const sumOf = (pick: (c: ClusterRow) => number): number => clusters.reduce((s, c) => s + pick(c), 0);
  const worstShare = Math.max(Math.abs(sumOf((c) => c.rounds) - 1), Math.abs(sumOf((c) => c.time) - 1), total.money > 0 ? Math.abs(sumOf((c) => c.money) - 1) : 0, total.news > 0 ? Math.abs(sumOf((c) => c.news) - 1) : 0);
  const booksInTypes = clusters.reduce((s, c) => s + c.books, 0);
  const checks: Check[] = [
    {
      id: 'T6',
      name: 'The shares of the rounds, the time, the money and the news each add up to 100%',
      kind: 'exact',
      pass: k > 0 ? worstShare <= 1e-9 && booksInTypes === n : null,
      residual: k > 0 ? worstShare : null,
      tolerance: 1e-9,
      error: null,
      unit: 'share',
      detail: `${booksInTypes} of ${n} books are in exactly one of ${k} types.`,
      failureMeans: 'A book is in 2 types or in no type.',
    },
    {
      id: 'T7',
      name: 'The rounds with a feature have clusters of their own',
      kind: 'structural',
      pass: featurePurity === null ? null : featurePurity >= 0.9,
      residual: featurePurity === null ? null : 1 - featurePurity,
      tolerance: 0.1,
      error: null,
      unit: 'share of feature rounds',
      detail:
        featurePurity === null
          ? 'Not applicable: the mode has no feature rounds, or only feature rounds.'
          : `${percent(featurePurity)} of the feature rounds are in clusters made mostly of feature rounds. The revival moved ${e.revived} ${e.revived === 1 ? 'centre' : 'centres'} and kept ${e.keptSmall} small far ${e.keptSmall === 1 ? 'cluster' : 'clusters'}.`,
      failureMeans: 'The clustering removed a small cluster, or k is too small for the rare rounds to get a centre. Use the distance test, or raise k.',
    },
    {
      id: 'L38',
      name: 'Lloyd k-means on the same data does not give a much smaller J',
      kind: 'statistical',
      pass: l ? e.J <= 1.1 * l.J + 1e-12 : null,
      residual: l && l.J > 0 ? e.J / l.J - 1 : l ? 0 : null,
      tolerance: 0.1,
      error: null,
      unit: 'share of J',
      detail: l ? `e-means J ${fmt(e.J)} in ${e.passes} passes (${e.allJ.length} starts: ${fmt(Math.min(...e.allJ))} to ${fmt(Math.max(...e.allJ))}); Lloyd J ${fmt(l.J)} in ${l.passes} passes${l.sampled ? `, fitted on a sample of ${o.lloydMaxRows} books and scored on all` : ''}.` : 'Not applicable.',
      failureMeans: 'The e-means run stopped in a poor place. Use more starts.',
    },
    {
      id: 'L39',
      name: 'Not more than 1/m of the rounds are farther than √(m × J) from their centre',
      kind: 'exact',
      pass: markov.every((m) => m.share <= m.limit + 1e-12),
      residual: Math.max(...markov.map((m) => m.share - m.limit)),
      tolerance: 0,
      error: null,
      unit: 'share of rounds',
      detail: markov.map((m) => `m = ${m.m}: limit ${percent(m.limit)}, data ${percent(m.share)}`).join('; ') + '.',
      failureMeans: 'J or the distances are wrong.',
    },
  ];
  return { audit, model: keptModel(ROUND_COLUMNS, scale, e.centres, names), checks, raw };
}
