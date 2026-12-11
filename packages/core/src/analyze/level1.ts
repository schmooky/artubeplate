// Level 1: what the events of a round tell you (Ludomancy Part 2, the "seven more"): the trigger
// rate and the feature's share of the RTP, the wait cost and the refund, the dud rate and the
// mean-to-median ratio, the effective multiplier, the tease rate and its conversion, the payout
// centroid, and a books-only estimate of the length elasticity. All are weighted sums over the
// table, so a target for any of them is a linear constraint on the weights.

import { finite, ratio, weightedQuantiles } from './stats';
import type { BookTable } from './table';
import type { EventMetrics, PayoutMetrics } from './types';

export interface EventOptions {
  reader: string;
  facts: string[];
  dudThreshold: number;
}

/**
 * True when a book's own events do not add up to the payout of its row. Half a credit of slack
 * absorbs rounding; a book above the round cap is expected to add up to more than it pays.
 */
export function isUnexplained(paid: number, payout: number, credit: number, winCap: number | null): boolean {
  if (!Number.isFinite(paid)) return false;
  if (Math.abs(paid - payout) <= 0.5 * credit + 1e-9 * payout) return false;
  return !(winCap !== null && paid > payout && payout >= winCap - 1e-9);
}

/** Rounds until the first trigger, for a share `level` of the players: ln(1 − level) ÷ ln(1 − p). */
function wait(p: number, level: number): number | null {
  return p > 0 && p < 1 ? finite(Math.log(1 - level) / Math.log(1 - p)) : null;
}

export function eventMetrics(t: BookTable, l0: PayoutMetrics, o: EventOptions): EventMetrics {
  const { n, x, w } = t;
  const W = t.totalW;
  const slack = 1e-9;
  const featureRows: number[] = [];
  let featureW = 0;
  let featureMoney = 0;
  let featureBaseMoney = 0;
  let featureMultMoney = 0;
  let dud = 0;
  let spins = 0;
  let retrig = 0;
  let centroid = 0;
  let centroidW = 0;
  let teaseW = 0;
  let teaseFeature = 0;
  let blank = 0;
  let teaseReels = 0;
  let teaseBooks = 0;
  let unexplained = 0;
  let noSpins = 0;
  let seconds = 0;
  const lengths = new Map<number, { w: number; money: number; books: number }>();

  for (let i = 0; i < n; i++) {
    const wi = w[i]!;
    seconds += wi * t.seconds[i]!;
    // The events of a book must add up to the payout of its row ("before any cap").
    const paid = t.paidEnd[i]!;
    if (isUnexplained(paid, x[i]!, t.credit, l0.winCap)) unexplained++;
    if (t.tease[i]) {
      teaseBooks++;
      teaseW += wi;
      teaseReels += wi * t.teaseReels[i]!;
      if (t.feature[i]) teaseFeature += wi;
      if (x[i]! < t.price - slack) blank += wi;
    }
    if (!t.feature[i]) continue;
    featureRows.push(i);
    const fw = t.featureWin[i]!;
    featureW += wi;
    featureMoney += wi * fw;
    if (fw < o.dudThreshold - slack) dud += wi;
    spins += wi * t.freeSpins[i]!;
    if (t.retriggers[i]! > 0) retrig += wi;
    if (t.freeSpins[i] === 0) noSpins++;
    if (!Number.isNaN(t.featureBase[i]!)) {
      featureBaseMoney += wi * t.featureBase[i]!;
      featureMultMoney += wi * fw;
    }
    if (!Number.isNaN(t.centroid[i]!)) {
      centroid += wi * t.centroid[i]!;
      centroidW += wi;
    }
    const len = t.awardedSpins[i]!;
    const row = lengths.get(len) ?? { w: 0, money: 0, books: 0 };
    row.w += wi;
    row.money += wi * fw;
    row.books++;
    lengths.set(len, row);
  }

  const share = (v: number): number => (W > 0 ? v / W : 0);
  const pT = share(featureW);
  const meanAll = l0.meanPayout;
  const featureMean = ratio(featureMoney, featureW);
  const [median] = weightedQuantiles(t.featureWin, w, [0.5], featureRows);
  const baseMoney = meanAll - share(featureMoney);
  // The mean base-game loss before one trigger: (price − base-game money of a round) ÷ trigger rate.
  const waitCost = pT > 0 ? finite((t.price - baseMoney) / pT) : null;
  let refund = 0;
  let below = 0;
  for (const i of featureRows) {
    if (waitCost !== null && t.featureWin[i]! >= waitCost - slack) refund += w[i]!;
    if (featureMean !== null && t.featureWin[i]! < featureMean - slack) below += w[i]!;
  }

  // After each step: how often the tease is on, and the chance of the feature at that moment.
  const L = t.labels.length;
  const onW = new Float64Array(L);
  const onFeature = new Float64Array(L);
  for (let i = 0; i < n; i++) {
    if (!t.tease[i]) continue;
    for (let j = t.stepStart[i]!; j < t.stepStart[i + 1]!; j++) {
      if (!t.stepTease[j]) continue;
      onW[t.stepLabel[j]!]! += w[i]!;
      if (t.feature[i]) onFeature[t.stepLabel[j]!]! += w[i]!;
    }
  }
  const teaseMoments: EventMetrics['teaseMoments'] = [];
  for (let id = 0; id < L; id++) {
    if (!(onW[id]! > 0)) continue;
    const chance = onFeature[id]! / onW[id]!;
    teaseMoments.push({ step: t.labels[id]!, rate: share(onW[id]!), chance, uncertainty: 4 * chance * (1 - chance) });
  }

  const lengthRows = [...lengths.entries()]
    .map(([len, r]) => ({ spins: len, share: featureW > 0 ? r.w / featureW : 0, meanWin: r.w > 0 ? r.money / r.w : 0, books: r.books }))
    .sort((a, b) => a.spins - b.spins);

  const conversion = ratio(teaseFeature, teaseW);
  return {
    reader: o.reader,
    facts: o.facts,
    unreadableBooks: n - t.readable,
    featureBooks: featureRows.length,
    teaseBooks,
    triggerRate: pT,
    waitMedian: wait(pT, 0.5),
    waitP90: wait(pT, 0.9),
    featureShare: meanAll > 0 ? share(featureMoney) / meanAll : null,
    baseRtp: t.price > 0 ? baseMoney / t.price : 0,
    meanFeatureWin: featureMean,
    medianFeatureWin: median ?? null,
    meanToMedian: featureMean !== null && median !== null && median !== undefined && median > 0 ? finite(featureMean / median) : null,
    dudRate: ratio(dud, featureW),
    dudThreshold: o.dudThreshold,
    belowMeanRate: ratio(below, featureW),
    waitCost,
    refund: waitCost === null ? null : ratio(refund, featureW),
    effectiveMultiplier: featureBaseMoney > 0 ? finite(featureMultMoney / featureBaseMoney) : null,
    payoutCentroid: ratio(centroid, centroidW),
    meanFreeSpins: ratio(spins, featureW),
    retriggerRate: ratio(retrig, featureW),
    lengths: lengthRows,
    lengthElasticity: elasticity(lengthRows),
    teaseRate: share(teaseW),
    conversion,
    blankTeaseRate: share(blank),
    blankTeaseShare: ratio(blank, teaseW),
    teaseProduct: conversion === null ? null : share(teaseW) * conversion,
    teaseMoments,
    meanTeaseReels: ratio(teaseReels, teaseW),
    unexplainedBooks: unexplained,
    featureWithoutSpins: noSpins,
    meanSeconds: share(seconds),
  };
}

/**
 * ε = d log E[feature value] ÷ d log (free spins), from the books: a weighted least-squares line
 * through (log spins, log mean win) of the feature lengths the game awards. With two lengths this
 * is the series' finite difference `log(V(long) / V(short)) / log(long / short)`. The series
 * measures ε on the game model (the same feature played at 8 and at 12 spins); the books only
 * hold the lengths the game gives, so this is an estimate, and null when there is one length.
 * A length needs 5 books to count.
 */
export function elasticity(lengths: Array<{ spins: number; share: number; meanWin: number; books: number }>): number | null {
  const usable = lengths.filter((l) => l.spins > 0 && l.meanWin > 0 && l.books >= 5 && l.share > 0);
  if (usable.length < 2) return null;
  let sw = 0;
  let sx = 0;
  let sy = 0;
  for (const l of usable) {
    sw += l.share;
    sx += l.share * Math.log(l.spins);
    sy += l.share * Math.log(l.meanWin);
  }
  const mx = sx / sw;
  const my = sy / sw;
  let sxx = 0;
  let sxy = 0;
  for (const l of usable) {
    const dx = Math.log(l.spins) - mx;
    sxx += l.share * dx * dx;
    sxy += l.share * dx * (Math.log(l.meanWin) - my);
  }
  return sxx > 0 ? finite(sxy / sxx) : null;
}
