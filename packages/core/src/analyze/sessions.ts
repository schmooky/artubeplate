// Level 3: sessions (Ludomancy Parts 9 and 10). Many rounds in sequence, with a bankroll and a
// clock. The model has 5 rules: a bankroll of 100 stakes; the same stake in each round; the
// session stops after 30 minutes or when the bankroll cannot pay the next round; each round is
// drawn independently from the book table by weight; each round has a duration.
//
// A session is described by 12 numbers (the feel vector). The typical sessions (archetypes) are
// the centres of the same clustering the audit uses, with k selected by the mean silhouette.
// At a fixed RTP a design cannot change the mean loss of a session; it changes which sessions pay
// it. So the report gives shares of archetypes, never the group of one session.

import { emeans, lloyd, selectK, silhouettes, type ClusterResult } from './cluster';
import { applyScale, distinctNames, fitScale, keptModel } from './encode';
import type { BeliefRows } from './belief';
import { fmt } from './belief';
import { plain } from './headline';
import { createRng, drawIndex, quantileSorted } from './stats';
import type { BookTable } from './table';
import type { Archetype, Check, FeelNumber, KeptModel, SessionMetrics } from './types';

export const FEEL_COLUMNS = [
  'Minutes played',
  'Net result',
  'Largest win',
  'Thrill per minute',
  'Letdown per minute',
  'Delight per minute',
  'Blank teases per minute',
  'Longest drought',
  'Time to first feature',
  'Features',
  'Largest drawdown',
  'Last 3 minutes',
];
export const FEEL_UNITS = ['min', '×', '×', '×/min', '×/min', '×/min', '/min', 's', 'min', '', '×', '×'];
/** The amounts in stakes have a long tail: they pass through the (signed) logarithm. */
export const FEEL_LOG = [false, true, true, true, true, true, false, false, false, false, true, true];
const DIM = FEEL_COLUMNS.length;

export interface SessionOptions {
  sessions: number;
  seed: number;
  bankroll: number;
  minutes: number;
  /** RTP and mean seconds of a round, from the table: for the two identities. */
  rtp: number;
  meanSeconds: number;
  triggerRate: number;
  kRange: [number, number];
  starts: number;
  passes: number;
  silhouetteSample: number;
}

export interface SessionRun {
  n: number;
  /** The 12 numbers of each session, unscaled, row-major. */
  feel: Float64Array;
  rounds: Float64Array;
  net: Float64Array;
  seconds: Float64Array;
  bust: Uint8Array;
  /** Seconds until the balance first is half the bankroll or less (Infinity: never). */
  half: Float64Array;
  largest: Float64Array;
  longestRound: number;
}

/** Play `sessions` sessions. Deterministic for a seed. */
export function simulateSessions(t: BookTable, b: BeliefRows, o: Pick<SessionOptions, 'sessions' | 'seed' | 'bankroll' | 'minutes'>): SessionRun {
  const n = Math.max(0, Math.floor(o.sessions));
  const rng = createRng(o.seed);
  const { x, cum, totalW, seconds, price } = t;
  const limit = o.minutes * 60;
  const run: SessionRun = {
    n,
    feel: new Float64Array(n * DIM),
    rounds: new Float64Array(n),
    net: new Float64Array(n),
    seconds: new Float64Array(n),
    bust: new Uint8Array(n),
    half: new Float64Array(n).fill(Infinity),
    largest: new Float64Array(n),
    longestRound: 0,
  };
  for (let i = 0; i < t.n; i++) if (seconds[i]! > run.longestRound) run.longestRound = seconds[i]!;
  // The time and the balance after each round of the current session: for "the last 3 minutes".
  let histT = new Float64Array(1024);
  let histB = new Float64Array(1024);
  const slack = 1e-9;

  for (let s = 0; s < n; s++) {
    let balance = o.bankroll;
    let clock = 0;
    let rounds = 0;
    let largest = 0;
    let travel = 0;
    let letdown = 0;
    let delight = 0;
    let blank = 0;
    let dry = 0;
    let longestDry = 0;
    let firstFeature = -1;
    let features = 0;
    let peak = balance;
    let drawdown = 0;
    let bust = 0;
    for (;;) {
      if (balance < price - slack) {
        bust = 1;
        break;
      }
      if (clock >= limit) break;
      const i = drawIndex(cum, totalW, rng());
      const xi = x[i]!;
      const before = clock;
      balance += xi - price;
      clock += seconds[i]!;
      if (xi > largest) largest = xi;
      travel += b.travel[i]!;
      letdown += b.letdown[i]!;
      delight += b.delight[i]!;
      if (t.tease[i] && xi < price - slack) blank++;
      // A drought is time with no real win (no payout of the price or more).
      if (xi >= price - slack) dry = 0;
      else {
        dry += seconds[i]!;
        if (dry > longestDry) longestDry = dry;
      }
      if (t.feature[i]) {
        features++;
        if (firstFeature < 0) firstFeature = before;
      }
      if (balance > peak) peak = balance;
      else if (peak - balance > drawdown) drawdown = peak - balance;
      if (run.half[s] === Infinity && balance <= o.bankroll / 2 + slack) run.half[s] = clock;
      if (rounds >= histT.length) {
        const nt = new Float64Array(histT.length * 2);
        nt.set(histT);
        histT = nt;
        const nb = new Float64Array(histB.length * 2);
        nb.set(histB);
        histB = nb;
      }
      histT[rounds] = clock;
      histB[rounds] = balance;
      rounds++;
    }
    // The balance 3 minutes before the end (the start balance when the session is shorter).
    let earlier = o.bankroll;
    for (let r = rounds - 1; r >= 0; r--) {
      if (histT[r]! <= clock - 180) {
        earlier = histB[r]!;
        break;
      }
    }
    const minutes = clock / 60;
    const perMinute = (v: number): number => (minutes > 0 ? v / minutes : 0);
    const f = s * DIM;
    run.feel[f] = minutes;
    run.feel[f + 1] = balance - o.bankroll;
    run.feel[f + 2] = largest;
    run.feel[f + 3] = perMinute(travel);
    run.feel[f + 4] = perMinute(letdown);
    run.feel[f + 5] = perMinute(delight);
    run.feel[f + 6] = perMinute(blank);
    run.feel[f + 7] = longestDry;
    // Part 10's definition: the full clock when no feature starts (Part 9 uses the session length).
    run.feel[f + 8] = firstFeature < 0 ? o.minutes : firstFeature / 60;
    run.feel[f + 9] = features;
    run.feel[f + 10] = drawdown;
    run.feel[f + 11] = balance - earlier;
    run.rounds[s] = rounds;
    run.net[s] = balance - o.bankroll;
    run.seconds[s] = clock;
    run.bust[s] = bust;
    run.largest[s] = largest;
  }
  return run;
}

export interface SessionResult {
  metrics: SessionMetrics;
  model: KeptModel | null;
  checks: Check[];
  run: SessionRun;
}

/** A name from the centre of a group of sessions. A heuristic over the series' four names. */
function archetypeName(c: { features: number; lasting: number; last3: number }, featuresVary: boolean): string {
  if (featuresVary && c.features < 0.5) return 'No feature';
  if (c.last3 >= 1) return 'Strong finish';
  if (c.lasting >= 0.5) return 'Long ride';
  return featuresVary ? 'False rescue' : 'Short session';
}

export function sessionMetrics(t: BookTable, b: BeliefRows, o: SessionOptions): SessionResult {
  const run = simulateSessions(t, b, o);
  const n = run.n;
  const mean = (a: ArrayLike<number>): number => {
    let s = 0;
    for (let i = 0; i < n; i++) s += a[i]!;
    return n ? s / n : 0;
  };
  const meanRounds = mean(run.rounds);
  const meanNet = mean(run.net);
  const totalMinutes = (mean(run.seconds) * n) / 60;
  const keeps = t.price * (1 - o.rtp);

  let lasting = 0;
  let peakEnd = 0;
  let longest = 0;
  let noFeature = 0;
  for (let s = 0; s < n; s++) {
    if (!run.bust[s]) lasting++;
    if (!(run.feel[s * DIM + 9]! > 0)) noFeature++;
    // "A rough model" of peak-end memory: half the largest win (capped at 5 bankrolls), half the result.
    peakEnd += (0.5 * Math.min(run.largest[s]!, 5 * o.bankroll)) / o.bankroll + (0.5 * run.net[s]!) / o.bankroll;
    if (run.seconds[s]! > longest) longest = run.seconds[s]!;
  }
  const survival: number[] = [];
  for (let m = 0; m <= o.minutes; m++) {
    let alive = 0;
    for (let s = 0; s < n; s++) if (!run.bust[s] || run.seconds[s]! > m * 60) alive++;
    survival.push(n ? alive / n : 0);
  }
  // At the end of the clock a session is "in play" when it can still pay the next round.
  if (survival.length) survival[survival.length - 1] = n ? lasting / n : 0;
  const halfSorted = Float64Array.from(run.half).sort();
  const halfMedian = quantileSorted(halfSorted, 0.5);

  const feel: FeelNumber[] = FEEL_COLUMNS.map((name, j) => {
    const col = new Float64Array(n);
    for (let s = 0; s < n; s++) col[s] = run.feel[s * DIM + j]!;
    const m = mean(col);
    col.sort();
    return { name, unit: FEEL_UNITS[j]!, mean: m, p10: quantileSorted(col, 0.1) ?? 0, median: quantileSorted(col, 0.5) ?? 0, p90: quantileSorted(col, 0.9) ?? 0 };
  });

  // ── the archetypes ──────────────────────────────────────────────────────────────────
  let archetypes: SessionMetrics['archetypes'] = null;
  let model: KeptModel | null = null;
  if (n >= 2 * o.kRange[0]) {
    const scale = fitScale(run.feel, DIM, FEEL_LOG);
    const z = applyScale(run.feel, DIM, scale);
    const points = { data: z, n, dim: DIM };
    const results = new Map<number, ClusterResult>();
    for (let k = o.kRange[0]; k <= o.kRange[1]; k++) {
      const e = emeans(points, k, { seed: o.seed + k, starts: o.starts, passes: o.passes });
      if (!results.has(e.k)) results.set(e.k, e); // the data can hold fewer distinct sessions than k
    }
    // One pass for all k: the distances between sessions are the same for every grouping.
    const tried = [...results.values()];
    const scores = silhouettes(points, tried.map((e) => e.assignments), { sample: o.silhouetteSample, seed: o.seed });
    const byK = tried.map((e, i) => ({ k: e.k, silhouette: e.k > 1 ? scores[i]! : null, J: e.J }));
    const chosen = selectK(byK);
    const e = chosen === null ? undefined : results.get(chosen);
    if (e && chosen !== null) {
      const l = lloyd(points, e.k, { seed: o.seed + e.k, starts: Math.min(o.starts, 3) });
      const featuresVary = o.triggerRate > 0 && o.triggerRate < 1;
      const stats = e.centres.map(() => ({ count: 0, minutes: 0, net: 0, features: 0, lasting: 0 }));
      for (let s = 0; s < n; s++) {
        const st = stats[e.assignments[s]!]!;
        st.count++;
        st.minutes += run.seconds[s]! / 60;
        st.net += run.net[s]!;
        st.features += run.feel[s * DIM + 9]!;
        if (!run.bust[s]) st.lasting++;
      }
      const per = (v: number, c: number): number => (c > 0 ? v / c : 0);
      const names = distinctNames(
        stats.map((st, c) => archetypeName({ features: per(st.features, st.count), lasting: per(st.lasting, st.count), last3: e.centres[c]![11]! }, featuresVary)),
        (c) => `≈ ${plain(per(stats[c]!.minutes, stats[c]!.count))} min`,
      );
      const list: Archetype[] = stats.map((st, c) => ({
        name: names[c]!,
        share: n ? st.count / n : 0,
        minutes: per(st.minutes, st.count),
        net: per(st.net, st.count),
        features: per(st.features, st.count),
        centre: [...e.centres[c]!],
      }));
      archetypes = { k: e.k, byK, J: e.J, lloydJ: l.J, silhouette: byK.find((r) => r.k === e.k)?.silhouette ?? null, list };
      model = keptModel(FEEL_COLUMNS, scale, e.centres, names);
    }
  }

  const lossPerMinute = totalMinutes > 0 ? (-meanNet * n) / totalMinutes : 0;
  const lossFormula = o.meanSeconds > 0 ? (60 * keeps) / o.meanSeconds : 0;
  const metrics: SessionMetrics = {
    sessions: n,
    bankroll: o.bankroll,
    minutes: o.minutes,
    meanRounds,
    meanMinutes: n ? totalMinutes / n : 0,
    meanNet,
    lossPerMinute,
    lossPerMinuteFormula: lossFormula,
    halfLife: halfMedian !== null && Number.isFinite(halfMedian) ? halfMedian / 60 : null,
    lasting: n ? lasting / n : 0,
    survival,
    peakEnd: n ? peakEnd / n : 0,
    noFeature: n ? noFeature / n : 0,
    feel,
    archetypes,
  };

  // ── the session laws ────────────────────────────────────────────────────────────────
  // Wald's identity: E[net] = −price × (1 − RTP) × E[N]. Per session, net + price × (1 − RTP) × N has
  // mean 0, so its standard error is the error of the test.
  let sv = 0;
  let svv = 0;
  for (let s = 0; s < n; s++) {
    const v = run.net[s]! + keeps * run.rounds[s]!;
    sv += v;
    svv += v * v;
  }
  const waldMean = n ? sv / n : 0;
  const waldSe = n > 1 ? Math.sqrt(Math.max(0, svv / n - waldMean * waldMean) / n) : 0;
  const waldTol = 3 * waldSe + 1e-9;
  const minuteTol = (metrics.meanMinutes > 0 ? waldTol / metrics.meanMinutes : 0) + 0.02 * Math.abs(lossFormula);
  let monotone = true;
  for (let m = 1; m < survival.length; m++) if (survival[m]! > survival[m - 1]! + 1e-12) monotone = false;
  const tooLong = longest > o.minutes * 60 + run.longestRound + 1e-6;
  const checks: Check[] = [
    {
      id: 'T5',
      name: 'The price of a session: mean result = −(1 − RTP) × price × mean number of rounds',
      kind: 'statistical',
      pass: n > 1 ? Math.abs(waldMean) <= waldTol : null,
      residual: n > 1 ? waldMean : null,
      tolerance: waldTol,
      error: waldSe,
      unit: 'stakes',
      detail: `Mean result ${fmt(meanNet)} stakes over ${fmt(meanRounds)} rounds; the identity gives ${fmt(-keeps * meanRounds)} (difference ${fmt(waldMean)}, standard error ${fmt(waldSe)}, ${n} sessions).`,
      failureMeans: 'The session code changes the stake or counts the rounds incorrectly.',
    },
    {
      id: 'L32',
      name: 'Loss per minute two ways: total loss ÷ total minutes = 60 × price × (1 − RTP) ÷ mean seconds of a round',
      kind: 'statistical',
      pass: n > 1 ? Math.abs(lossPerMinute - lossFormula) <= minuteTol : null,
      residual: n > 1 ? lossPerMinute - lossFormula : null,
      tolerance: minuteTol,
      error: metrics.meanMinutes > 0 ? waldSe / metrics.meanMinutes : null,
      unit: 'stakes per minute',
      detail: `Simulated ${fmt(lossPerMinute)}, formula ${fmt(lossFormula)} stakes per minute.`,
      failureMeans: 'The durations or the RTP are wrong.',
    },
    {
      id: 'L34',
      name: 'Session record: no session is longer than the clock plus one round; the survival curve starts at 100% and never goes up',
      kind: 'exact',
      pass: n > 0 ? !tooLong && monotone && Math.abs((survival[0] ?? 1) - 1) < 1e-12 : null,
      residual: n > 0 ? Math.max(0, longest - o.minutes * 60 - run.longestRound) : null,
      tolerance: 0,
      error: null,
      unit: 'seconds',
      detail: `The longest session took ${fmt(longest / 60)} minutes (clock ${o.minutes} minutes, longest round ${fmt(run.longestRound)} s).`,
      failureMeans: 'The stop rule of the session is wrong.',
    },
  ];
  return { metrics, model, checks, run };
}
