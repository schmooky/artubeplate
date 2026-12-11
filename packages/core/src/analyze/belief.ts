// Level 2: belief, the fair value of the round after each step (Ludomancy Parts 3 to 5).
//
// The estimator uses only the books and the weights. A step's key is the short list of facts on
// screen; the books with the same key are the books "that agree with what the player saw". For
// each key the table holds V = the weighted mean of what those books still pay (payout − money
// paid so far), and the belief of a round at that step is its own money so far + V. This is the
// value-table form of the series ("in the feature, belief = the money won so far + V"): it keeps
// the continuous fact "win so far" out of the key, where it would make groups of one book.
// The first belief is the mean payout of the mode; the last belief is the payout.
//
// Because a key is the CURRENT state and not the whole history, the laws are real tests here:
// Law 1 and Law 2 hold when the facts in the key are enough to value the rest of the round, and
// they drift when "a group of books is too small or a fact is missing".

import { percent } from './headline';
import { ratio, finite } from './stats';
import type { BookTable } from './table';
import type { BeliefMetrics, Check, StepNews } from './types';

/** One number for each row, for the audit and the sessions. */
export interface BeliefRows {
  travel: Float64Array;
  letdown: Float64Array;
  delight: Float64Array;
  /** Largest news ÷ travel (1 when the round has one step or no news). */
  largestShare: Float64Array;
  /** Steps that move belief. */
  newsSteps: Float64Array;
  /** Largest fall of belief from its highest value so far, the end included. */
  maxFall: Float64Array;
}

export interface BeliefOptions {
  minGroupBooks: number;
  /** A step "moves belief" when its news is larger than this, stakes. */
  newsEpsilon: number;
  law1: number;
  law2: number;
  /** Variance of the payout and RTP from level 0 (the same table, so the same numbers). */
  variance: number;
  rtp: number;
  effectiveBooks: number;
}

export const FEATURE_GROUP = 'Feature';

export function beliefPass(t: BookTable, o: BeliefOptions): { rows: BeliefRows; metrics: BeliefMetrics; checks: Check[] } {
  const { n, x, w, stepStart, stepState, stepPaid, stepLabel } = t;
  const W = t.totalW;
  let mu0 = 0;
  for (let i = 0; i < n; i++) mu0 += w[i]! * x[i]!;
  mu0 = W > 0 ? mu0 / W : 0;

  // Pass 1: the value table. For each key, the weight of its books and what they still pay.
  const stateW = new Float64Array(t.states);
  const stateRest = new Float64Array(t.states);
  const stateBooks = new Int32Array(t.states);
  for (let i = 0; i < n; i++) {
    const wi = w[i]!;
    for (let j = stepStart[i]!; j < stepStart[i + 1]!; j++) {
      const s = stepState[j]!;
      stateW[s]! += wi;
      stateRest[s]! += wi * (x[i]! - stepPaid[j]!);
      stateBooks[s]!++;
    }
  }
  const value = new Float64Array(t.states);
  let smallGroups = 0;
  for (let s = 0; s < t.states; s++) {
    value[s] = stateW[s]! > 0 ? stateRest[s]! / stateW[s]! : 0;
    if (stateBooks[s]! < o.minGroupBooks) smallGroups++;
  }

  // Pass 2: the belief path of each round.
  const L = t.labels.length;
  const labW = new Float64Array(L);
  const labD = new Float64Array(L);
  const labD2 = new Float64Array(L);
  const labAbs = new Float64Array(L);
  const rows: BeliefRows = {
    travel: new Float64Array(n),
    letdown: new Float64Array(n),
    delight: new Float64Array(n),
    largestShare: new Float64Array(n),
    newsSteps: new Float64Array(n),
    maxFall: new Float64Array(n),
  };
  let sTravel = 0;
  let sLetdown = 0;
  let sDelight = 0;
  let sGood = 0;
  let sBad = 0;
  let sUp = 0;
  let sDown = 0;
  let sSq = 0;
  let sSmallSq = 0;
  let sLargest = 0;
  let sOneStep = 0;
  let teaseDelight = 0;
  let teaseLetdown = 0;
  let blankTease = 0;
  let law3 = 0;
  let sSeconds = 0;
  const slack = 1e-9;

  for (let i = 0; i < n; i++) {
    const wi = w[i]!;
    const xi = x[i]!;
    const from = stepStart[i]!;
    const to = stepStart[i + 1]!;
    let prev = mu0;
    let peak = mu0; // the highest belief BEFORE the end; the start value is part of it
    let high = mu0;
    let fall = 0;
    let travel = 0;
    let largest = 0;
    let news = 0;
    let prevSmall = false;
    for (let j = from; j < to; j++) {
      const last = j === to - 1;
      const s = stepState[j]!;
      const belief = last ? xi : stepPaid[j]! + value[s]!;
      const d = belief - prev;
      const a = Math.abs(d);
      const lab = stepLabel[j]!;
      labW[lab]! += wi;
      labD[lab]! += wi * d;
      labD2[lab]! += wi * d * d;
      labAbs[lab]! += wi * a;
      travel += a;
      if (a > largest) largest = a;
      if (a > o.newsEpsilon) {
        news++;
        if (d > 0) {
          sGood += wi * d;
          sUp += wi;
        } else {
          sBad += wi * a;
          sDown += wi;
        }
      }
      const small = !last && stateBooks[s]! < o.minGroupBooks;
      if (small || prevSmall) sSmallSq += wi * d * d;
      prevSmall = small;
      sSq += wi * d * d;
      if (!last && belief > peak) peak = belief;
      if (belief > high) high = belief;
      else if (high - belief > fall) fall = high - belief;
      prev = belief;
    }
    const letdown = Math.max(0, peak - xi);
    const delight = Math.max(0, xi - peak);
    const share = travel > slack ? largest / travel : 1;
    rows.travel[i] = travel;
    rows.letdown[i] = letdown;
    rows.delight[i] = delight;
    rows.largestShare[i] = share;
    rows.newsSteps[i] = news;
    rows.maxFall[i] = fall;
    sTravel += wi * travel;
    sLetdown += wi * letdown;
    sDelight += wi * delight;
    sLargest += wi * largest;
    if (share > 1 - 1e-6) sOneStep += wi;
    sSeconds += wi * t.seconds[i]!;
    if (t.tease[i]) {
      teaseDelight += wi * delight;
      teaseLetdown += wi * letdown;
      if (xi < t.price - slack) blankTease += wi;
    }
    // Law 3, round by round. It can only fail if the news does not add up to the result.
    if (travel < Math.abs(xi - mu0) - 1e-7 * Math.max(1, Math.abs(xi))) law3++;
  }

  const per = (v: number): number => (W > 0 ? v / W : 0);
  const released = per(sSq);
  const steps: StepNews[] = t.labels.map((label, id) => ({
    step: label,
    group: t.groups[id]!,
    rounds: per(labW[id]!),
    meanNews: labW[id]! > 0 ? labD[id]! / labW[id]! : 0,
    meanSize: labW[id]! > 0 ? labAbs[id]! / labW[id]! : 0,
    variance: per(labD2[id]!),
    share: sSq > 0 ? labD2[id]! / sSq : 0,
  }));
  const byGroup: BeliefMetrics['byGroup'] = [];
  for (const st of steps) {
    const row = byGroup.find((g) => g.group === st.group);
    if (row) {
      row.variance += st.variance;
      row.share += st.share;
    } else byGroup.push({ group: st.group, variance: st.variance, share: st.share });
  }
  const meanSeconds = per(sSeconds);
  const travel = per(sTravel);
  const keeps = t.price * (1 - o.rtp);

  const metrics: BeliefMetrics = {
    startValue: mu0,
    groups: t.states,
    minGroupBooks: o.minGroupBooks,
    smallGroupShare: sSq > 0 ? sSmallSq / sSq : 0,
    travel,
    letdown: per(sLetdown),
    delight: per(sDelight),
    tingle: ratio(teaseDelight, teaseLetdown),
    blankTeaseRate: per(blankTease),
    budget: o.variance,
    released,
    steps,
    byGroup,
    featureVarianceShare: byGroup.find((g) => g.group === FEATURE_GROUP)?.share ?? 0,
    goodNews: per(sGood),
    badNews: per(sBad),
    stepsUp: per(sUp),
    stepsDown: per(sDown),
    meanStepUp: ratio(sGood, sUp),
    meanStepDown: ratio(sBad, sDown),
    form: sUp > 0 && sDown > 0 && sBad > 0 ? finite(sGood / sUp / (sBad / sDown)) : null,
    largestStepShare: ratio(sLargest, sTravel),
    oneStepRounds: per(sOneStep),
    thrillPerMinute: meanSeconds > 0 ? (60 * travel) / meanSeconds : 0,
    lossPerMinute: meanSeconds > 0 ? (60 * keeps) / meanSeconds : 0,
    thrillPerStakeLost: keeps > 1e-12 ? finite(travel / keeps) : null,
  };

  // ── the laws as tests ──────────────────────────────────────────────────────────────
  // Law 1, for each step: the mean news over all rounds (a round without the step counts 0).
  let worst = 0;
  let worstLabel = '';
  let worstError = 0;
  for (let id = 0; id < L; id++) {
    const mean = per(labD[id]!);
    if (Math.abs(mean) >= Math.abs(worst)) {
      worst = mean;
      worstLabel = t.labels[id]!;
      worstError = Math.sqrt(Math.max(0, per(labD2[id]!) - mean * mean) / Math.max(1, o.effectiveBooks));
    }
  }
  const tol1 = Math.max(o.law1 * Math.abs(mu0), 1e-9);
  const rel2 = o.variance > 0 ? (released - o.variance) / o.variance : released;
  const smallText = `${smallGroups} of ${t.states} belief groups hold fewer than ${o.minGroupBooks} books`;
  const checks: Check[] = [
    {
      id: 'T2',
      name: 'Law 1: the mean news of each step is 0',
      kind: 'statistical',
      pass: Math.abs(worst) <= tol1,
      residual: worst,
      tolerance: tol1,
      error: worstError,
      unit: 'stakes',
      detail: `Largest mean news of a step: ${fmt(worst)} stakes at "${worstLabel}" (limit ${fmt(tol1)} = ${percent(o.law1)} of the start value ${fmt(mu0)}). ${smallText}.`,
      failureMeans: 'A fact that changes the value of the round is not in the list of facts, or a group of books is too small.',
    },
    {
      id: 'T3',
      name: 'Law 2: the mean of the sum of the squared news = the variance of the payout',
      kind: 'statistical',
      pass: Math.abs(rel2) <= o.law2,
      residual: rel2,
      tolerance: o.law2,
      error: null,
      unit: 'share of Var(X)',
      detail: `The steps release ${fmt(released)} squared stakes; Var(X) is ${fmt(o.variance)} (difference ${percent(rel2)}, limit ${percent(o.law2)}).`,
      failureMeans: 'A step is not in the record, a fact is missing from the keys, or a group of books is too small.',
    },
    {
      id: 'T4',
      name: 'Law 3: in each round, travel ≥ |payout − first belief|',
      kind: 'exact',
      pass: law3 === 0,
      residual: law3,
      tolerance: 0,
      error: null,
      unit: 'books',
      detail: `${law3} of ${n} books break it.`,
      failureMeans: 'The news of a round does not add up to its result.',
    },
    {
      id: 'L13',
      name: 'No free delight: good news = bad news in the mean round',
      kind: 'exact',
      pass: Math.abs(per(sGood) - per(sBad)) <= 1e-6 * Math.max(1, per(sGood)),
      residual: per(sGood) - per(sBad),
      tolerance: 1e-6 * Math.max(1, per(sGood)),
      error: null,
      unit: 'stakes',
      detail: `Good news ${fmt(per(sGood))} and bad news ${fmt(per(sBad))} stakes for each round: each is half of the travel.`,
      failureMeans: 'The belief values are wrong: the first belief is not the mean payout, or the last belief is not the payout.',
    },
  ];
  return { rows, metrics, checks };
}

/** A number for a sentence: 4 significant digits, no exponent for ordinary sizes. */
export function fmt(v: number): string {
  if (!Number.isFinite(v)) return 'n/a';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1000) return v.toFixed(0);
  if (a >= 100) return v.toFixed(1);
  if (a >= 1) return v.toFixed(3);
  if (a >= 0.0001) return v.toPrecision(3);
  return v.toExponential(1);
}
