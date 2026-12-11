// The prospect: the round as the player meets it, one stage after another. Level 0 says what a
// round pays and belief says how the value moves; this file says what is still to come at each
// stage (a reel stop, the result, a cascade refill, a free spin, a hold-and-win respin), who gets
// it, and how the mechanics of the game share the work.
//
// Everything is a weighted sum over the book table, in two passes and with no object for a visit.
//
// A VISIT is one round at one step. For a visit, `rest` is what the round still pays after the
// step: payout − money paid so far. The books that show the same facts (the same key) are a
// STATE. Pass 1 gives each state the mean of `rest` (the value the belief pass uses), its
// variance, its range and its largest `rest`. Pass 2 walks each round once and adds every visit
// to its stage (the step label), its mechanic and its chain.
//
// A state is DECIDED when its books agree on `rest`. A state with fewer books than
// `minGroupBooks` is never called decided: one book always agrees with itself, so a thin group
// cannot show that nothing is left to vary. The last step of a round is always decided.

import { feelOf, type FeelLimits } from './feel';
import { LogHistogram, finite, quantilesOfSorted, sortedRows, topShareOfSorted } from './stats';
import type { BookTable } from './table';
import type { ChainLink, ChainProspect, ChannelProspect, MechanicPair, ProspectMetrics, RevealCurve, StageProspect } from './types';

export interface ProspectOptions {
  /** Var(payout) from level 0, squared stakes. */
  variance: number;
  /** Books a state needs before it can be called decided. */
  minGroupBooks: number;
  /** The two limits that sort a stage, a chain or a mechanic. */
  limits: Pick<FeelLimits, 'explosiveTopShare' | 'reliableDelivers'>;
}

/** An amount below this is nothing, stakes. */
const ZERO = 1e-9;
/** Links of a chain the report lists. */
export const MAX_LINKS = 40;
/** A win of this many times the price is the win a player dreams of. */
export const DREAM_AT = 100;
/** A share of the money or of the news below this is a trace: it gives a mechanic no role. */
const ROLE_SHARE = 0.02;
/** Rounds that both mechanics need (as equally weighted rounds) before their correlation is printed. */
const MIN_PAIR_ROUNDS = 30;

const share = (v: number, all: number): number => (all > 0 ? v / all : 0);
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** "Free spin 3" is link 3 of the chain "Free spin". A label with no number at its end is no link. */
export function chainLink(label: string): { stem: string; link: number } | null {
  const m = /^(.*\S)\s+(\d+)$/.exec(label);
  return m ? { stem: m[1]!, link: Number(m[2]) } : null;
}

/** Weighted quantile of a small histogram of whole numbers (`hist[v]` is the weight of the value `v`). */
function countQuantile(hist: Float64Array, q: number): number {
  let total = 0;
  for (let v = 0; v < hist.length; v++) total += hist[v]!;
  if (!(total > 0)) return 0;
  let run = 0;
  for (let v = 0; v < hist.length; v++) {
    run += hist[v]!;
    if (run >= q * total - total * 1e-12) return v;
  }
  return hist.length - 1;
}

/** One reveal curve from the squared news of each stage, in play order. */
function revealCurve(rounds: string, order: number[], labels: string[], mechanics: string[], squared: Float64Array): RevealCurve {
  let total = 0;
  for (const l of order) total += squared[l]!;
  let run = 0;
  let sumSq = 0;
  let releasing = 0;
  const points = order.map((l) => {
    const s = share(squared[l]!, total);
    run += s;
    sumSq += s * s;
    if (s > ZERO) releasing++;
    return { stage: labels[l]!, mechanic: mechanics[l]!, share: s, released: Math.min(1, run) };
  });
  // The running total ends at 1 by definition: remove the rounding of the sum.
  if (total > 0 && points.length) points[points.length - 1]!.released = 1;
  const effectiveSteps = sumSq > 0 ? 1 / sumSq : 0;
  return { rounds, points, effectiveSteps, evenness: releasing > 0 ? Math.min(1, effectiveSteps / releasing) : 1 };
}

export function prospectPass(t: BookTable, o: ProspectOptions): { metrics: ProspectMetrics; notes: string[] } {
  const { n, x, w, stepStart, stepState, stepPaid, stepLabel, stepMech } = t;
  const L = t.labels.length;
  const S = t.states;
  const M = Math.max(1, t.mechanics.length);
  const notes: string[] = [];

  // ── pass 1: the states, and what each stage still expects ─────────────────────────────
  const stateW = new Float64Array(S);
  const stateSum = new Float64Array(S);
  const stateSq = new Float64Array(S);
  const stateMin = new Float64Array(S).fill(Infinity);
  const stateMax = new Float64Array(S).fill(-Infinity);
  const stateBooks = new Int32Array(S);
  const labW = new Float64Array(L);
  const labRest = new Float64Array(L);
  let W = 0;
  let sumX = 0;
  let sumXX = 0;
  let maxX = 0;
  let visits = 0;
  for (let i = 0; i < n; i++) {
    const wi = w[i]!;
    if (!(wi > 0)) continue;
    const xi = x[i]!;
    W += wi;
    sumX += wi * xi;
    sumXX += wi * xi * xi;
    if (xi > maxX) maxX = xi;
    for (let j = stepStart[i]!, to = stepStart[i + 1]!; j < to; j++) {
      const s = stepState[j]!;
      const rest = xi - stepPaid[j]!;
      stateW[s]! += wi;
      stateSum[s]! += wi * rest;
      stateSq[s]! += wi * rest * rest;
      if (rest < stateMin[s]!) stateMin[s] = rest;
      if (rest > stateMax[s]!) stateMax[s] = rest;
      stateBooks[s]!++;
      const lab = stepLabel[j]!;
      labW[lab]! += wi;
      labRest[lab]! += wi * rest;
      visits += wi;
    }
  }
  const mu0 = W > 0 ? sumX / W : 0;
  const variance = o.variance > 0 ? o.variance : W > 0 ? Math.max(0, sumXX / W - mu0 * mu0) : 0;
  const value = new Float64Array(S);
  const within = new Float64Array(S);
  const decided = new Uint8Array(S);
  for (let s = 0; s < S; s++) {
    if (!(stateW[s]! > 0)) continue;
    value[s] = stateSum[s]! / stateW[s]!;
    const agree = stateMax[s]! - stateMin[s]! <= ZERO * Math.max(1, Math.abs(stateMax[s]!));
    within[s] = agree ? 0 : Math.max(0, stateSq[s]! / stateW[s]! - value[s]! * value[s]!);
    if (agree && stateBooks[s]! >= o.minGroupBooks) decided[s] = 1;
  }
  const hope = new Float64Array(L);
  for (let l = 0; l < L; l++) hope[l] = labW[l]! > 0 ? labRest[l]! / labW[l]! : 0;

  // ── chains: labels that end in a number ───────────────────────────────────────────────
  const chainNames: string[] = [];
  const chainOf = new Int32Array(L).fill(-1);
  const linkOf = new Int32Array(L);
  const chainLabels: Array<Map<number, number>> = [];
  for (let l = 0; l < L; l++) {
    const link = chainLink(t.labels[l]!);
    if (!link) continue;
    let c = chainNames.indexOf(link.stem);
    if (c < 0) {
      c = chainNames.length;
      chainNames.push(link.stem);
      chainLabels.push(new Map());
    }
    chainOf[l] = c;
    linkOf[l] = link.link;
    chainLabels[c]!.set(link.link, l);
  }
  const K = chainNames.length;

  // ── pass 2 ────────────────────────────────────────────────────────────────────────────
  // Stages.
  const labSeen = new Int32Array(L).fill(-1);
  const labMech = new Int32Array(L).fill(-1);
  const labRound = new Float64Array(L);
  const labFirst = new Float64Array(L);
  const labBanked = new Float64Array(L);
  const labSq = new Float64Array(L);
  const labWithin = new Float64Array(L);
  const labBlank = new Float64Array(L);
  const labDelivers = new Float64Array(L);
  const labMax = new Float64Array(L);
  const labOpen = new Float64Array(L);
  const labAbs = new Float64Array(L);
  const labD2 = new Float64Array(L);
  const labD2Feature = new Float64Array(L);
  const labFeature = new Float64Array(L);
  const labPays = new Float64Array(L);
  const labAhead = new Float64Array(L);
  const labLiftUp = new Float64Array(L);
  const labLiftDown = new Float64Array(L);
  const labHist = LogHistogram.sized(L);
  // Mechanics.
  const mechSeen = new Int32Array(M).fill(-1);
  const mechTouched = new Int32Array(M);
  const roundMoney = new Float64Array(M);
  const mechVisits = new Float64Array(M);
  const mechD2 = new Float64Array(M);
  const mechRounds = new Float64Array(M);
  const mechMoney = new Float64Array(M);
  const mechMoneySq = new Float64Array(M);
  const mechBlank = new Float64Array(M);
  const mechHist = new LogHistogram(M);
  // Pairs of mechanics, at [a × M + b] with a < b, over the rounds with both.
  const pairW = new Float64Array(M * M);
  const pairW2 = new Float64Array(M * M);
  const pairA = new Float64Array(M * M);
  const pairB = new Float64Array(M * M);
  const pairAA = new Float64Array(M * M);
  const pairBB = new Float64Array(M * M);
  const pairAB = new Float64Array(M * M);
  // Chains. A RUN is the links of one chain that follow each other in a round. A chain can run
  // more than once in a round (the cascades of each free spin): a link number that does not grow
  // starts a new run.
  const chainSeen = new Int32Array(K).fill(-1);
  const chainTouched = new Int32Array(K);
  const chainRounds = new Float64Array(K);
  const runLen = new Int32Array(K);
  const runLast = new Int32Array(K);
  const runNews = new Float64Array(K);
  const runNewsAt = new Float64Array(K);
  const runMoney = new Float64Array(K);
  const runMoneyAt = new Float64Array(K);
  const runLastNews = new Float64Array(K);
  const pendLabel = new Int32Array(K);
  const pendBefore = new Float64Array(K);
  const pendAfter = new Float64Array(K);
  const chainRuns = new Float64Array(K);
  const chainLinks = new Float64Array(K);
  const chainMoney = new Float64Array(K);
  const chainMoneySq = new Float64Array(K);
  const chainBlank = new Float64Array(K);
  const newsCentreUp = new Float64Array(K);
  const newsCentreDown = new Float64Array(K);
  const moneyCentreUp = new Float64Array(K);
  const moneyCentreDown = new Float64Array(K);
  const lastNewsUp = new Float64Array(K);
  const lastNewsDown = new Float64Array(K);
  const lengthHist = chainLabels.map((links) => new Float64Array(links.size + 2));
  const chainHist = new LogHistogram(K);

  const endRun = (c: number, wi: number): void => {
    const len = runLen[c]!;
    if (len === 0) return;
    const money = runMoney[c]!;
    chainRuns[c]! += wi;
    chainLinks[c]! += wi * len;
    const hist = lengthHist[c]!;
    hist[Math.min(len, hist.length - 1)]! += wi;
    chainMoney[c]! += wi * money;
    chainMoneySq[c]! += wi * money * money;
    if (money <= ZERO) chainBlank[c]! += wi;
    chainHist.add(c, money, wi);
    if (len >= 2) {
      newsCentreUp[c]! += (wi * runNewsAt[c]!) / (len - 1);
      newsCentreDown[c]! += wi * runNews[c]!;
      moneyCentreUp[c]! += (wi * runMoneyAt[c]!) / (len - 1);
      moneyCentreDown[c]! += wi * money;
      lastNewsUp[c]! += wi * runLastNews[c]!;
      lastNewsDown[c]! += wi * runNews[c]!;
    }
    runLen[c] = 0;
    runNews[c] = 0;
    runNewsAt[c] = 0;
    runMoney[c] = 0;
    runMoneyAt[c] = 0;
  };

  const dreamAt = DREAM_AT * t.price;
  const dreamExists = dreamAt > 0 && maxX >= dreamAt - ZERO;
  const startOpen = variance > ZERO;
  const CLOSE_BINS = 1000;
  const closeHist = new Float64Array(CLOSE_BINS + 1);
  let closeW = 0;
  let dead = 0;
  let hoping = 0;
  let dreaming = 0;
  let money = 0;
  let squared = 0;
  let featureW = 0;

  for (let i = 0; i < n; i++) {
    const wi = w[i]!;
    if (!(wi > 0)) continue;
    const xi = x[i]!;
    const from = stepStart[i]!;
    const to = stepStart[i + 1]!;
    const steps = to - from;
    const isFeature = t.feature[i] === 1;
    if (isFeature) featureW += wi;
    let prevBelief = mu0;
    let prevPaid = 0;
    let prevDecided = !startOpen;
    let closedAt = -1;
    let touchedMechs = 0;
    let touchedChains = 0;
    for (let j = from; j < to; j++) {
      const last = j === to - 1;
      const s = stepState[j]!;
      const lab = stepLabel[j]!;
      const mech = stepMech[j]!;
      const paid = stepPaid[j]!;
      const rest = xi - paid;
      // The same belief as the belief pass: money so far + the value of the state, and the payout at the end.
      const belief = last ? xi : paid + value[s]!;
      const d = belief - prevBelief;
      const size = d < 0 ? -d : d;
      const pays = paid - prevPaid;
      const open = !last && decided[s] === 0;

      // The stage.
      if (labSeen[lab] !== i) {
        labSeen[lab] = i;
        labRound[lab]! += wi;
        labFirst[lab]! += wi * (j - from);
        if (labMech[lab] === -1) labMech[lab] = mech;
      }
      labBanked[lab]! += wi * paid;
      labSq[lab]! += wi * rest * rest;
      labWithin[lab]! += wi * within[s]!;
      if (rest <= ZERO) labBlank[lab]! += wi;
      else if (rest >= 0.5 * hope[lab]! - ZERO) labDelivers[lab]! += wi;
      if (xi > labMax[lab]!) labMax[lab] = xi;
      if (open) labOpen[lab]! += wi;
      labAbs[lab]! += wi * size;
      labD2[lab]! += wi * d * d;
      if (isFeature) {
        labD2Feature[lab]! += wi * d * d;
        labFeature[lab]! += wi;
      }
      labPays[lab]! += wi * pays;
      labAhead[lab]! += (wi * (to - 1 - j)) / steps;
      labHist.add(lab, rest, wi);

      // The mode.
      if (prevDecided) dead += wi;
      if (open && mu0 > ZERO && belief >= 2 * mu0 - ZERO) hoping += wi;
      // The 100× win is possible while the money so far plus the most the state has ever added reaches it.
      const alive = dreamExists && (last ? xi >= dreamAt - ZERO : paid + stateMax[s]! >= dreamAt - ZERO);
      if (alive) dreaming += wi;
      else if (closedAt < 0) closedAt = j - from;
      money += wi * pays;
      squared += wi * d * d;

      // The mechanic.
      if (mechSeen[mech] !== i) {
        mechSeen[mech] = i;
        mechTouched[touchedMechs++] = mech;
        roundMoney[mech] = 0;
      }
      roundMoney[mech]! += pays;
      mechVisits[mech]! += wi;
      mechD2[mech]! += wi * d * d;

      // The chain.
      const c = chainOf[lab]!;
      if (c >= 0) {
        const link = linkOf[lab]!;
        if (chainSeen[c] !== i) {
          chainSeen[c] = i;
          chainTouched[touchedChains++] = c;
          chainRounds[c]! += wi;
        } else if (runLen[c]! > 0 && link <= runLast[c]!) endRun(c, wi);
        if (runLen[c]! > 0) {
          // The link before this one went on: it counts for the lift.
          const before = pendLabel[c]!;
          labLiftUp[before]! += wi * pendAfter[c]!;
          labLiftDown[before]! += wi * pendBefore[c]!;
        }
        const at = runLen[c]!;
        runLen[c] = at + 1;
        runLast[c] = link;
        runNews[c]! += size;
        runNewsAt[c]! += size * at;
        runMoney[c]! += pays;
        runMoneyAt[c]! += pays * at;
        runLastNews[c] = size;
        pendLabel[c] = lab;
        pendBefore[c] = prevBelief;
        pendAfter[c] = belief;
      }

      prevBelief = belief;
      prevPaid = paid;
      prevDecided = !open;
    }

    for (let k = 0; k < touchedChains; k++) endRun(chainTouched[k]!, wi);
    for (let a = 0; a < touchedMechs; a++) {
      const ma = mechTouched[a]!;
      const va = roundMoney[ma]!;
      mechRounds[ma]! += wi;
      mechMoney[ma]! += wi * va;
      mechMoneySq[ma]! += wi * va * va;
      if (va <= ZERO) mechBlank[ma]! += wi;
      mechHist.add(ma, va, wi);
      for (let b = a + 1; b < touchedMechs; b++) {
        const mb = mechTouched[b]!;
        const lo = ma < mb ? ma : mb;
        const hi = ma < mb ? mb : ma;
        const vl = roundMoney[lo]!;
        const vh = roundMoney[hi]!;
        const at = lo * M + hi;
        pairW[at]! += wi;
        pairW2[at]! += wi * wi;
        pairA[at]! += wi * vl;
        pairB[at]! += wi * vh;
        pairAA[at]! += wi * vl * vl;
        pairBB[at]! += wi * vh * vh;
        pairAB[at]! += wi * vl * vh;
      }
    }
    // Where the 100× win stops being possible, in the feature rounds that never reach it.
    if (isFeature && dreamExists && xi < dreamAt - ZERO) {
      const at = closedAt < 0 ? steps - 1 : closedAt;
      closeHist[Math.round((steps > 1 ? at / (steps - 1) : 1) * CLOSE_BINS)]! += wi;
      closeW += wi;
    }
  }

  // ── stages, in play order ─────────────────────────────────────────────────────────────
  // A label has no fixed place in a round, so the order is the mean place of its first visit.
  // Inside a chain a link never comes before the link with the smaller number.
  const place = new Float64Array(L);
  for (let l = 0; l < L; l++) place[l] = labRound[l]! > 0 ? labFirst[l]! / labRound[l]! : Infinity;
  for (const links of chainLabels) {
    let floor = -Infinity;
    for (const link of [...links.keys()].sort((a, b) => a - b)) {
      const l = links.get(link)!;
      if (place[l]! <= floor) place[l] = floor + 1e-6;
      floor = place[l]!;
    }
  }
  const order: number[] = [];
  for (let l = 0; l < L; l++) if (labW[l]! > 0) order.push(l);
  order.sort((a, b) => place[a]! - place[b]! || a - b);
  const mechName = (l: number): string => t.mechanics[labMech[l]!] ?? '';
  const mechNames = t.labels.map((_label, l) => mechName(l));

  const nextOf = (l: number): number | null => {
    const c = chainOf[l]!;
    if (c < 0) return null;
    const after = chainLabels[c]!.get(linkOf[l]! + 1);
    return after === undefined || !(labW[after]! > 0) ? null : clamp01(labW[after]! / labW[l]!);
  };
  const stages: StageProspect[] = order.map((l) => {
    const visitsOf = labW[l]!;
    const mean = hope[l]!;
    // The variance of what is still to come: what the facts on screen leave open, and all of it.
    const left = Math.max(0, labWithin[l]! / visitsOf);
    const total = Math.max(0, labSq[l]! / visitsOf - mean * mean);
    const hasHope = mean > ZERO;
    const stage = {
      spread: hasHope ? Math.sqrt(left) / mean : null,
      blank: labBlank[l]! / visitsOf,
      delivers: hasHope ? labDelivers[l]! / visitsOf : 0,
      topShare: hasHope ? labHist.topShare(l, 0.1) : null,
      open: labOpen[l]! / visitsOf,
    };
    return {
      stage: t.labels[l]!,
      chain: chainOf[l]! >= 0 ? chainNames[chainOf[l]!]! : null,
      link: chainOf[l]! >= 0 ? linkOf[l]! : null,
      mechanic: mechName(l),
      reach: share(labRound[l]!, W),
      next: nextOf(l),
      banked: labBanked[l]! / visitsOf,
      hope: mean,
      spread: stage.spread,
      blank: stage.blank,
      delivers: stage.delivers,
      topShare: stage.topShare,
      dream: labHist.quantile(l, 0.99),
      ceiling: t.price > 0 ? labMax[l]! / t.price : 0,
      open: stage.open,
      foresight: total > ZERO * Math.max(1, mean * mean) ? clamp01(1 - left / total) : null,
      news: labAbs[l]! / visitsOf,
      feel: feelOf(stage, o.limits),
      remaining: labAhead[l]! / visitsOf,
    };
  });

  // ── chains ────────────────────────────────────────────────────────────────────────────
  const chains: ChainProspect[] = [];
  for (let c = 0; c < K; c++) {
    if (!(chainRuns[c]! > 0)) continue;
    const numbers = [...chainLabels[c]!.keys()].filter((link) => labW[chainLabels[c]!.get(link)!]! > 0).sort((a, b) => a - b);
    const rowOf = (link: number): ChainLink => {
      const l = chainLabels[c]!.get(link)!;
      const next = nextOf(l);
      return {
        link,
        reach: share(labRound[l]!, W),
        next,
        hope: hope[l]!,
        pays: labPays[l]! / labW[l]!,
        news: labAbs[l]! / labW[l]!,
        lift: next !== null && labLiftDown[l]! > ZERO ? finite(labLiftUp[l]! / labLiftDown[l]!) : null,
      };
    };
    const links = numbers.slice(0, MAX_LINKS).map(rowOf);
    if (numbers.length > MAX_LINKS) {
      // The links after the last listed one join it: its numbers become means over their visits.
      let visitsOf = 0;
      let rest = 0;
      let pays = 0;
      let news = 0;
      for (const link of numbers.slice(MAX_LINKS - 1)) {
        const l = chainLabels[c]!.get(link)!;
        visitsOf += labW[l]!;
        rest += labRest[l]!;
        pays += labPays[l]!;
        news += labAbs[l]!;
      }
      const fold = links[MAX_LINKS - 1]!;
      links[MAX_LINKS - 1] = { link: fold.link, reach: fold.reach, next: null, hope: rest / visitsOf, pays: pays / visitsOf, news: news / visitsOf, lift: null };
      notes.push(`The chain "${chainNames[c]}" has ${numbers.length} links. The report lists ${MAX_LINKS}: the last row holds links ${fold.link} to ${numbers[numbers.length - 1]}.`);
    }
    // The size of the news for each visit, in the first third of the links and in the last third.
    const third = Math.max(1, Math.floor(numbers.length / 3));
    const meanNews = (part: number[]): number => {
      let news = 0;
      let visitsOf = 0;
      for (const link of part) {
        const l = chainLabels[c]!.get(link)!;
        news += labAbs[l]!;
        visitsOf += labW[l]!;
      }
      return share(news, visitsOf);
    };
    const early = meanNews(numbers.slice(0, third));
    const late = meanNews(numbers.slice(numbers.length - third));
    const trend = numbers.length < 2 || !(early > ZERO || late > ZERO) ? 'flat' : late >= 1.25 * early ? 'rising' : late <= 0.75 * early ? 'falling' : 'flat';
    const runs = chainRuns[c]!;
    const meanMoney = chainMoney[c]! / runs;
    const sd = Math.sqrt(Math.max(0, chainMoneySq[c]! / runs - meanMoney * meanMoney));
    const paysMoney = meanMoney > ZERO;
    chains.push({
      name: chainNames[c]!,
      mechanic: mechName(chainLabels[c]!.get(numbers[0]!)!),
      rounds: share(chainRounds[c]!, W),
      meanLinks: chainLinks[c]! / runs,
      medianLinks: countQuantile(lengthHist[c]!, 0.5),
      p90Links: countQuantile(lengthHist[c]!, 0.9),
      links,
      newsCentre: newsCentreDown[c]! > ZERO ? clamp01(newsCentreUp[c]! / newsCentreDown[c]!) : null,
      moneyCentre: moneyCentreDown[c]! > ZERO ? clamp01(moneyCentreUp[c]! / moneyCentreDown[c]!) : null,
      lastLinkNews: lastNewsDown[c]! > ZERO ? clamp01(lastNewsUp[c]! / lastNewsDown[c]!) : null,
      trend,
      feel: feelOf({ spread: paysMoney ? sd / meanMoney : null, topShare: paysMoney ? chainHist.topShare(c, 0.1) : null, blank: chainBlank[c]! / runs, delivers: paysMoney ? chainHist.shareAtLeast(c, meanMoney / 2) : 0 }, o.limits),
    });
  }

  // ── mechanics ─────────────────────────────────────────────────────────────────────────
  const channels: ChannelProspect[] = [];
  const listed: number[] = [];
  for (let m = 0; m < t.mechanics.length; m++) {
    if (!(mechRounds[m]! > 0)) continue;
    listed.push(m);
    const rounds = mechRounds[m]!;
    const mean = mechMoney[m]! / rounds;
    const sd = Math.sqrt(Math.max(0, mechMoneySq[m]! / rounds - mean * mean));
    const pays = mean > ZERO;
    const time = share(mechVisits[m]!, visits);
    const moneyShare = clamp01(share(mechMoney[m]!, money));
    const news = share(mechD2[m]!, squared);
    const channel = { spread: pays ? sd / mean : null, topShare: pays ? mechHist.topShare(m, 0.1) : null, blank: mechBlank[m]! / rounds, delivers: pays ? mechHist.shareAtLeast(m, mean / 2) : 0 };
    // The role reads the absolute shares first. A trace of money and a trace of news is dead,
    // however few steps it takes: the ratio of two traces is noise, never a floor or a ceiling.
    // News with a trace of money is pace. Only a mechanic that holds a real share of the money
    // is sorted by the ratio of its money to its news.
    const role: ChannelProspect['role'] = moneyShare < ROLE_SHARE ? (news < ROLE_SHARE ? 'dead' : 'pace') : moneyShare >= 1.5 * news ? 'floor' : news >= 1.5 * moneyShare ? 'ceiling' : 'both';
    channels.push({
      mechanic: t.mechanics[m]!,
      rounds: share(rounds, W),
      time,
      money: moneyShare,
      news,
      meanPays: mean,
      spread: channel.spread,
      blank: channel.blank,
      topShare: channel.topShare,
      role,
      feel: feelOf(channel, o.limits),
    });
  }

  const pairs: MechanicPair[] = [];
  for (let a = 0; a < listed.length; a++) {
    for (let b = a + 1; b < listed.length; b++) {
      const ma = listed[a]!;
      const mb = listed[b]!;
      if (!(mechMoney[ma]! > ZERO) || !(mechMoney[mb]! > ZERO)) continue;
      const at = ma * M + mb;
      const both = pairW[at]!;
      let correlation: number | null = null;
      // The rounds with both, as equally weighted rounds (Kish).
      if (both > 0 && (both * both) / pairW2[at]! >= MIN_PAIR_ROUNDS) {
        const meanA = pairA[at]! / both;
        const meanB = pairB[at]! / both;
        const varA = pairAA[at]! / both - meanA * meanA;
        const varB = pairBB[at]! / both - meanB * meanB;
        if (varA > ZERO && varB > ZERO) correlation = finite(Math.max(-1, Math.min(1, (pairAB[at]! / both - meanA * meanB) / Math.sqrt(varA * varB))));
      }
      // Over all rounds a mechanic that is not in a round pays 0 there, so the product is the same sum.
      const covariance = W > 0 ? pairAB[at]! / W - (mechMoney[ma]! / W) * (mechMoney[mb]! / W) : 0;
      pairs.push({
        a: t.mechanics[ma]!,
        b: t.mechanics[mb]!,
        together: share(both, W),
        correlation,
        varianceShare: variance > ZERO ? (2 * covariance) / variance : 0,
        verdict: correlation !== null && correlation >= 0.3 ? 'stack' : correlation !== null && correlation <= -0.3 ? 'trade' : 'add',
      });
    }
  }

  // ── reveal curves ─────────────────────────────────────────────────────────────────────
  const reveal: RevealCurve[] = [revealCurve('All rounds', order, t.labels, mechNames, labD2)];
  if (featureW > 0) {
    reveal.push(revealCurve('Feature rounds', order.filter((l) => labFeature[l]! > 0), t.labels, mechNames, labD2Feature));
  }

  // ── the feature, from its wins ────────────────────────────────────────────────────────
  let feature: ProspectMetrics['feature'] = null;
  if (featureW > 0) {
    const rows: number[] = [];
    let sum = 0;
    let sq = 0;
    let blank = 0;
    for (let i = 0; i < n; i++) {
      if (!t.feature[i] || !(w[i]! > 0)) continue;
      rows.push(i);
      const win = t.featureWin[i]!;
      sum += w[i]! * win;
      sq += w[i]! * win * win;
      if (win <= ZERO) blank += w[i]!;
    }
    const mean = sum / featureW;
    const sd = Math.sqrt(Math.max(0, sq / featureW - mean * mean));
    const sorted = sortedRows(t.featureWin, rows);
    const [p10, median, p90] = quantilesOfSorted(t.featureWin, w, sorted, [0.1, 0.5, 0.9]);
    let delivers = 0;
    if (mean > ZERO) for (const i of rows) if (t.featureWin[i]! >= mean / 2 - ZERO) delivers += w[i]!;
    const topShare = topShareOfSorted(t.featureWin, w, sorted, 0.1);
    feature = {
      p10: p10 ?? 0,
      median: median ?? 0,
      p90: p90 ?? 0,
      topShare: topShare ?? 0,
      delivers: delivers / featureW,
      feel: feelOf({ spread: mean > ZERO ? sd / mean : null, topShare, blank: blank / featureW, delivers: delivers / featureW }, o.limits),
    };
  }

  const metrics: ProspectMetrics = {
    stages,
    chains,
    channels,
    pairs,
    reveal,
    deadSteps: share(dead, visits),
    hopeTime: share(hoping, visits),
    dreamTime: share(dreaming, visits),
    dreamCloses: closeW > 0 ? countQuantile(closeHist, 0.5) / CLOSE_BINS : null,
    feature,
  };
  return { metrics, notes };
}
