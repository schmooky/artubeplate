// Every number of a mode that has an id, as one flat map with a label and a unit. The map is
// what a `targets` option limits and what a comparison with a baseline lists. The nine numbers a
// report leads with are in core.ts: this is the longer list behind them, the details.
//
// The test-game values are REFERENCES. The series says so itself: use the method, do not copy the
// values as targets. They belong to one 5×3, 243-ways game with a feature in 1 of 151 spins.
// The numbers of the prospect (dead steps, hope time, the feature's top share) are this tool's
// own: they have no reference, and their part is 0.

import type { ModeReport } from './types';

export type Unit = 'share' | 'stakes' | 'number' | 'rounds' | 'minutes';

export interface HeadlineSpec {
  id: string;
  label: string;
  unit: Unit;
  /** The series' test game, base mode. */
  reference?: number;
  /** Where the series defines it. 0: a number of this tool, not of the series. */
  part: number;
  read: (m: ModeReport) => number | null | undefined;
}

const archetypeShare = (m: ModeReport, name: string): number | null => {
  const list = m.sessions?.archetypes?.list;
  if (!list) return null;
  const hit = list.filter((a) => a.name.startsWith(name));
  return hit.length ? hit.reduce((s, a) => s + a.share, 0) : null;
};

export const HEADLINE: HeadlineSpec[] = [
  { id: 'rtp', label: 'RTP', unit: 'share', reference: 0.961, part: 2, read: (m) => m.payout.rtp },
  { id: 'volatility', label: 'Volatility (SD of the payout ÷ price)', unit: 'number', reference: 9.1, part: 2, read: (m) => m.payout.volatility },
  { id: 'hitRate', label: 'Hit rate', unit: 'share', reference: 0.549, part: 2, read: (m) => m.payout.hitRate },
  { id: 'realWinRate', label: 'Real-win rate (pays the price or more)', unit: 'share', reference: 0.15, part: 2, read: (m) => m.payout.realWinRate },
  { id: 'ldwRate', label: 'Losses disguised as wins (above 0, below the price)', unit: 'share', reference: 0.399, part: 2, read: (m) => m.payout.ldwRate },
  { id: 'ldwMoney', label: 'Share of the RTP paid by those rounds', unit: 'share', reference: 0.127, part: 2, read: (m) => m.payout.ldwMoney },
  { id: 'tail100', label: 'Share of the RTP from wins of 100× the price or more', unit: 'share', reference: 0.271, part: 2, read: (m) => m.payout.tail.find((t) => t.x === 100)?.share },
  { id: 'tierEntropy', label: 'Tier entropy', unit: 'number', reference: 0.92, part: 2, read: (m) => m.payout.tierEntropy },
  { id: 'maxWin', label: 'Largest payout', unit: 'stakes', part: 2, read: (m) => m.payout.maxWin },
  { id: 'maxWinProbability', label: 'Chance of the largest payout', unit: 'share', part: 0, read: (m) => m.payout.maxWinProbability },
  { id: 'drySpellP90', label: 'Rounds between two real wins, 90th percentile', unit: 'rounds', reference: 14, part: 2, read: (m) => m.payout.drySpell.p90 },
  { id: 'triggerRate', label: 'Trigger rate', unit: 'share', reference: 1 / 150.6, part: 2, read: (m) => m.events?.triggerRate },
  { id: 'featureShare', label: 'Share of the RTP from the feature', unit: 'share', reference: 0.45, part: 2, read: (m) => m.events?.featureShare },
  { id: 'meanFeatureWin', label: 'Mean feature win', unit: 'stakes', reference: 65, part: 2, read: (m) => m.events?.meanFeatureWin },
  { id: 'medianFeatureWin', label: 'Median feature win', unit: 'stakes', part: 2, read: (m) => m.events?.medianFeatureWin },
  { id: 'dudRate', label: 'Features that pay less than 10×', unit: 'share', reference: 0.16, part: 2, read: (m) => m.events?.dudRate },
  { id: 'meanToMedian', label: 'Mean feature ÷ median feature', unit: 'number', reference: 1.84, part: 2, read: (m) => m.events?.meanToMedian },
  { id: 'refund', label: 'Features that pay back the wait', unit: 'share', reference: 0.28, part: 2, read: (m) => m.events?.refund },
  { id: 'payoutCentroid', label: 'Payout centroid of the feature', unit: 'number', reference: 0.66, part: 2, read: (m) => m.events?.payoutCentroid },
  { id: 'effectiveMultiplier', label: 'Effective multiplier', unit: 'number', reference: 8.3, part: 2, read: (m) => m.events?.effectiveMultiplier },
  { id: 'lengthElasticity', label: 'Length elasticity (estimate from the books)', unit: 'number', reference: 1.91, part: 2, read: (m) => m.events?.lengthElasticity },
  { id: 'teaseRate', label: 'Tease rate', unit: 'share', reference: 0.044, part: 2, read: (m) => m.events?.teaseRate },
  { id: 'conversion', label: 'Teases that start the feature', unit: 'share', reference: 0.15, part: 2, read: (m) => m.events?.conversion },
  { id: 'blankTeaseRate', label: 'Blank teases, share of all rounds', unit: 'share', reference: 0.035, part: 4, read: (m) => m.events?.blankTeaseRate },
  { id: 'travel', label: 'Travel for each round', unit: 'stakes', reference: 4.25, part: 4, read: (m) => m.belief?.travel },
  { id: 'letdown', label: 'Letdown for each round', unit: 'stakes', reference: 1.31, part: 4, read: (m) => m.belief?.letdown },
  { id: 'delight', label: 'Delight for each round', unit: 'stakes', reference: 0.34, part: 4, read: (m) => m.belief?.delight },
  { id: 'tingle', label: 'Tingle (delight ÷ letdown in teased rounds)', unit: 'number', reference: 0.59, part: 4, read: (m) => m.belief?.tingle },
  { id: 'form', label: 'Form of the news (mean step up ÷ mean step down)', unit: 'number', reference: 2.1, part: 5, read: (m) => m.belief?.form },
  { id: 'featureVarianceShare', label: 'Share of the variance released in the feature', unit: 'share', reference: 0.65, part: 5, read: (m) => m.belief?.featureVarianceShare },
  { id: 'thrillPerMinute', label: 'Thrill for each minute', unit: 'stakes', reference: 94, part: 9, read: (m) => m.belief?.thrillPerMinute },
  { id: 'lossPerMinute', label: 'Loss for each minute', unit: 'stakes', reference: 0.87, part: 9, read: (m) => m.belief?.lossPerMinute },
  { id: 'thrillPerStakeLost', label: 'Travel for each stake that the game keeps', unit: 'number', reference: 108, part: 10, read: (m) => m.belief?.thrillPerStakeLost },
  { id: 'deadTime', label: 'Time in the types of round with little news', unit: 'share', reference: 0.6, part: 11, read: (m) => m.audit?.deadTime.time },
  { id: 'halfLife', label: 'Bankroll half-life', unit: 'minutes', reference: 5.5, part: 9, read: (m) => m.sessions?.halfLife },
  { id: 'lasting', label: 'Sessions in play when the clock ends', unit: 'share', reference: 0.31, part: 9, read: (m) => m.sessions?.lasting },
  { id: 'peakEnd', label: 'Peak-end score', unit: 'number', reference: 0.37, part: 9, read: (m) => m.sessions?.peakEnd },
  { id: 'noFeatureSessions', label: 'Sessions in the archetype "No feature"', unit: 'share', reference: 0.26, part: 10, read: (m) => archetypeShare(m, 'No feature') },
  { id: 'deadSteps', label: 'Steps played after the result is decided', unit: 'share', part: 0, read: (m) => m.prospect?.deadSteps },
  { id: 'hopeTime', label: 'Steps played with hope (the round worth 2× its start value or more, still open)', unit: 'share', part: 0, read: (m) => m.prospect?.hopeTime },
  { id: 'dreamTime', label: 'Steps played while a win of 100× the price is still possible', unit: 'share', part: 0, read: (m) => m.prospect?.dreamTime },
  { id: 'evenness', label: 'Evenness of the reveal (1: every step tells the same amount)', unit: 'number', part: 0, read: (m) => (m.prospect?.reveal.find((c) => c.rounds === 'Feature rounds') ?? m.prospect?.reveal[0])?.evenness },
  { id: 'featureTopShare', label: 'Share of the feature money in the best 10% of the features', unit: 'share', part: 0, read: (m) => m.prospect?.feature?.topShare },
  { id: 'featureDelivers', label: 'Features that pay half of the mean feature or more', unit: 'share', part: 0, read: (m) => m.prospect?.feature?.delivers },
];

/**
 * The rows of the old "numbers on one page" table.
 * @deprecated The report leads with the headline numbers of `coreNumbers` (`CORE_IDS`). Kept for callers of 3.x.
 */
export const ONE_PAGE = ['rtp', 'volatility', 'ldwRate', 'travel', 'tingle', 'blankTeaseRate', 'lasting', 'thrillPerStakeLost', 'deadTime', 'deadSteps', 'hopeTime'];

/** Every headline number of a mode that exists, by id. */
export function headline(m: ModeReport): Record<string, number> {
  const out: Record<string, number> = {};
  for (const h of HEADLINE) {
    const v = h.read(m);
    if (typeof v === 'number' && Number.isFinite(v)) out[h.id] = v;
  }
  return out;
}

export function headlineSpec(id: string): HeadlineSpec | undefined {
  return HEADLINE.find((h) => h.id === id);
}

/** "39.9%", "4.25×", "1 in 151": a headline value as a reader expects it. */
export function formatValue(v: number | null | undefined, unit: Unit): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'n/a';
  switch (unit) {
    case 'share':
      return percent(v);
    case 'stakes':
      return `${plain(v)}×`;
    case 'rounds':
      return plain(v);
    case 'minutes':
      return `${plain(v)} min`;
    default:
      return plain(v);
  }
}

/** A share as a percentage, with enough digits for a rare event. */
export function percent(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'n/a';
  const p = v * 100;
  const a = Math.abs(p);
  if (a === 0) return '0%';
  if (a >= 99.95) return `${p.toFixed(0)}%`;
  if (a >= 9.995) return `${p.toFixed(1)}%`;
  if (a >= 0.0995) return `${p.toFixed(2)}%`;
  if (a >= 0.00995) return `${p.toFixed(3)}%`;
  return `${p.toPrecision(2)}%`;
}

/** A plain number: 3 or 4 significant digits, thousands separated. */
export function plain(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'n/a';
  const a = Math.abs(v);
  if (a === 0) return '0';
  if (a >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (a >= 1000) return Math.round(v).toLocaleString('en-US');
  if (a >= 100) return v.toFixed(1).replace(/\.0$/, '');
  if (a >= 10) return v.toFixed(2).replace(/\.?0+$/, '');
  if (a >= 1) return v.toFixed(2).replace(/\.?0+$/, '');
  if (a >= 0.01) return v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  return v.toPrecision(2);
}

/** "1 in 151" for a probability. */
export function odds(p: number | null | undefined): string {
  if (p === null || p === undefined || !(p > 0)) return 'never';
  if (p >= 0.5) return percent(p);
  const n = 1 / p;
  return `1 in ${n >= 100 ? Math.round(n).toLocaleString('en-US') : n.toFixed(1).replace(/\.0$/, '')}`;
}

/** A share for reading: one decimal at most. "5.9%", "96.2%", "under 0.1%". */
export function share(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'n/a';
  const p = v * 100;
  const a = Math.abs(p);
  if (a === 0) return '0%';
  if (a < 0.05) return p > 0 ? 'under 0.1%' : '0%';
  if (a >= 99.95) return `${Math.round(p)}%`;
  return `${p.toFixed(1).replace(/\.0$/, '')}%`;
}

/** "1 in 376k" for a table or an axis. */
export function oddsShort(p: number | null | undefined): string {
  if (p === null || p === undefined || !(p > 0)) return 'never';
  if (p >= 0.9995) return 'every round';
  const n = 1 / p;
  if (n >= 999_500) return `1 in ${(n / 1e6).toFixed(n >= 9_950_000 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (n >= 9_950) return `1 in ${Math.round(n / 1000)}k`;
  return `1 in ${n >= 100 ? Math.round(n).toLocaleString('en-US') : n.toFixed(n >= 10 ? 0 : 1).replace(/\.0$/, '')}`;
}
