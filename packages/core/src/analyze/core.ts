// The headline numbers: the nine a complete analysis needs, and no more.
//
// Each answers one question a reviewer asks (does it pay what it declares, where does the money
// come from, how often does anything happen, how swingy is it, how big is the top end, can the
// player reach the feature, is the feature worth it, how does a session go). Each carries its own
// explanation: what it means, what is healthy and why, what the player feels when it is off, and
// the lever in the math that moves it. A report shows those four lines where it shows the number.
//
// The healthy ranges are this tool's own values for a slot with one main feature. They are not a
// law: set your own with `targets` (`{ "hitRate": { "min": 0.25 } }`), and a limit you set
// replaces the built-in range. Every other number the analyzer measures is a detail: it explains
// a headline number that is off.

import { odds, oddsShort, plain, share as percent } from './headline';
import { rtpRangeOf } from '../math/trc';
import type { CoreNumber, CoreValue, ModeKind, ModeReport, Status, Target } from './types';

export const CORE_IDS = ['rtp', 'featureShare', 'hitRate', 'realWinRate', 'volatility', 'maxWin', 'triggerRate', 'typicalFeature', 'lasting'] as const;
export type CoreId = (typeof CORE_IDS)[number];

/** The built-in healthy ranges. Shares are 0..1. */
export const CORE_RANGES = {
  /** RTP against the declared RTP, in points: within `rtpHealthy` passes, beyond `rtpLimit` the Hub rejects the set. */
  rtpHealthy: 0.1,
  rtpLimit: 0.5,
  featureShare: { min: 0.25, max: 0.6 },
  hitRate: { min: 0.2, max: 0.5 },
  realWinRate: { min: 0.1 },
  /** Purchases that pay their price back. */
  buyRealWinRate: { min: 0.2 },
  /** Upper limits of Very Low, Low, Medium and High. Above the last: Very High. */
  volatilityBands: [3, 5, 10, 20],
  /** The largest payout must not be rarer than this. */
  maxWinProbability: { min: 1 / 50_000_000 },
  /** Share of the RTP in wins of 100 times the price and more. */
  tail100: { max: 0.5 },
  triggerRate: { min: 1 / 250, max: 1 / 80 },
  /** Median feature win ÷ mean feature win. */
  medianToMean: { min: 0.35 },
  dudRate: { max: 0.25 },
  /** Median purchase ÷ its price. */
  buyMedianReturn: { min: 0.3 },
  lasting: { min: 0.25 },
} as const;

export const VOLATILITY_CLASSES = ['Very Low', 'Low', 'Medium', 'High', 'Very High'] as const;

/** The class of a volatility (SD of the payout ÷ price of the round). */
export function volatilityClass(v: number): (typeof VOLATILITY_CLASSES)[number] {
  const i = CORE_RANGES.volatilityBands.findIndex((limit) => v < limit);
  return VOLATILITY_CLASSES[i < 0 ? VOLATILITY_CLASSES.length - 1 : i]!;
}

/** The base game: the mode a player pays one stake for. */
export function baseMode(modes: ModeReport[]): ModeReport | undefined {
  return modes.find((m) => m.type === 'None' && Math.abs(m.price - 1) < 1e-9) ?? modes.find((m) => m.type === 'None') ?? modes.find((m) => Math.abs(m.price - 1) < 1e-9);
}

/** What a mode is to the player. A purchase, or a dearer round that always starts the feature, is a buy. */
export function modeKind(m: ModeReport): ModeKind {
  const always = !!m.events && m.events.triggerRate >= 1 - 1e-9;
  if (m.type === 'Purchase' || (always && m.price > 1 + 1e-9)) return 'buy';
  if (m.type === 'LuckyBet' || m.price > 1 + 1e-9) return 'ante';
  return 'base';
}

/** Bets a player spends, on average, for one feature: price of a round ÷ trigger rate. null: no feature. */
export function costOfFeature(m: ModeReport): number | null {
  const rate = m.events?.triggerRate ?? 0;
  return rate > 0 ? m.price / rate : null;
}

const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
/** An RTP with the two decimals the contract compares. */
export const rtpText = (v: number): string => `${round2(v * 100)}%`;
const one = (v: number): string => plain(Math.round(v * 10) / 10);
const KIND_WORD: Record<ModeKind, string> = { base: 'base game', ante: 'ante bet', buy: 'feature buy' };
export const kindWord = (k: ModeKind): string => KIND_WORD[k];

type Read = Omit<CoreValue, 'mode' | 'kind'>;
interface Ctx {
  kind: ModeKind;
  base: ModeReport | undefined;
  /** The limit you set on a number in this mode, if any. */
  own: (id: string) => Target | undefined;
}
interface Spec extends Omit<CoreNumber, 'values'> {
  id: CoreId;
  read: (m: ModeReport, c: Ctx) => Read;
}

const skip = (text: string, note: string, value: number | null = null): Read => ({ value, text, status: 'skip', note });
const outside = (v: number, r: Target): 'low' | 'high' | null => (r.min !== undefined && v < r.min ? 'low' : r.max !== undefined && v > r.max ? 'high' : null);
function rangeText(r: Target, fmt: (v: number) => string): string {
  if (r.min !== undefined && r.max !== undefined) return `${fmt(r.min)} to ${fmt(r.max)}`;
  if (r.min !== undefined) return `${fmt(r.min)} or more`;
  if (r.max !== undefined) return `at most ${fmt(r.max)}`;
  return 'any value';
}
/** A value against its range: the built-in one, or the limit you set. */
function judge(v: number, builtIn: Target, own: Target | undefined, fmt: (v: number) => string, finding: { low?: string; high?: string }, facts: string): Pick<Read, 'status' | 'note' | 'finding'> {
  const r = own ?? builtIn;
  const off = outside(v, r);
  if (!off) return { status: 'pass', note: own ? `Inside your target (${rangeText(r, fmt)}). ${facts}` : facts };
  const limit = off === 'low' ? `Below ${fmt(r.min!)}` : `Above ${fmt(r.max!)}`;
  // A limit you set makes its own finding (`target-<id>`): the built-in one is not repeated.
  const id = own ? undefined : (finding[off] ?? finding.low ?? finding.high);
  return { status: 'warn', note: `${limit}${own ? ', your target' : ''}. ${facts}`, ...(id ? { finding: id } : {}) };
}

const SPECS: Spec[] = [
  {
    id: 'rtp',
    label: 'RTP',
    question: 'Does the game pay what it declares?',
    means: 'The share of all money bet that the game pays back in the long run, exact from the weights.',
    healthy: "Inside Artube's 95% to 98%, and within 0.1 points of the RTP the manifest declares. Artube's review rejects a mode outside the range, the Hub rejects a set that is more than 0.5 points off, and every mode of one game should pay the same share.",
    feels: 'One session never shows it. Over months a lower RTP is shorter sessions for everyone, and a mode that pays less than the others is a trap.',
    lever: 'The weights. Scale the weight of the paying books against the dead ones, or reweight in your generator with the declared RTP as the target.',
    range: '95% to 98%, as declared',
    read: (m, c) => {
      const p = m.payout;
      const diff = round2(p.rtp * 100) - round2(p.declaredRtp * 100);
      const a = Math.abs(diff);
      const text = rtpText(p.rtp);
      const where = a < 0.005 ? `Equal to the declared ${rtpText(p.declaredRtp)}.` : `${a.toFixed(2)} points ${diff > 0 ? 'above' : 'below'} the declared ${rtpText(p.declaredRtp)}.`;
      // Row 68 of Artube's TRC: a hard rule, so a target of your own does not replace it.
      const allowed = rtpRangeOf(p.declaredRtp * 100, p.rtp * 100);
      if (allowed.code === 'range') return { value: p.rtp, text, status: 'fail', note: `${allowed.reason} Artube's review rejects it (TRC row 68).`, finding: 'rtp-range' };
      if (a > CORE_RANGES.rtpLimit + 1e-9) return { value: p.rtp, text, status: 'fail', note: `${where} The Hub rejects more than 0.5 points.`, finding: 'rtp-declared' };
      const own = c.own('rtp');
      if (own) {
        const off = outside(p.rtp, own);
        return { value: p.rtp, text, status: off ? 'warn' : 'pass', note: `${off ? 'Outside' : 'Inside'} your target (${rangeText(own, rtpText)}). ${where}` };
      }
      if (a > CORE_RANGES.rtpHealthy + 1e-9) return { value: p.rtp, text, status: 'warn', note: `${where} The Hub accepts it; players and the other modes are told a different number.`, finding: 'rtp-drift' };
      return { value: p.rtp, text, status: 'pass', note: where };
    },
  },
  {
    id: 'featureShare',
    label: 'Money from the feature',
    question: 'Where does the RTP come from?',
    means: 'The part of the RTP paid inside the feature. The rest is paid by ordinary spins.',
    healthy: '25% to 60% for a game with one main feature. Under 25% the feature is decoration. Over 60% the base game only exists to wait in.',
    feels: 'Too high: long flat stretches, then everything at once, and a session without a feature is a plain loss. Too low: the feature arrives and changes nothing.',
    lever: 'Move RTP between the base game pays and the feature: raise the line pays and lower the feature multiplier or its spin count, or the other way round. Then correct the total RTP.',
    range: '25% to 60%',
    read: (m, c) => {
      const e = m.events;
      if (!e) return skip('n/a', 'The books carry no events the reader understands.');
      if (e.featureShare === null || !(e.triggerRate > 0)) return skip('no feature', 'No book of this mode starts a feature.');
      const text = percent(e.featureShare);
      if (c.kind === 'buy') return skip(text, 'A bought round is the feature: there is no base game to compare with.', e.featureShare);
      const facts = `Base game ${percent(e.baseRtp)} + feature ${percent(m.payout.rtp - e.baseRtp)} = RTP ${percent(m.payout.rtp)}.`;
      return { value: e.featureShare, text, ...judge(e.featureShare, CORE_RANGES.featureShare, c.own('featureShare'), percent, { low: 'feature-light', high: 'feature-heavy' }, facts) };
    },
  },
  {
    id: 'hitRate',
    label: 'Hit rate',
    question: 'How often does anything happen?',
    means: 'The share of rounds that pay anything at all.',
    healthy: '20% to 50% for a paid spin. Lines games sit near the low end, ways and cluster games near the high end.',
    feels: 'Too low: rows of dead spins, and the game feels broken. Too high: constant small wins that mean nothing, usually paid for with a weak top end.',
    lever: 'The low pays and how often low symbols connect: the reel strips, the symbol counts, the smallest rows of the paytable.',
    range: '20% to 50%',
    read: (m, c) => {
      const p = m.payout;
      const text = percent(p.hitRate);
      if (c.kind === 'buy') return skip(text, 'A bought round nearly always pays something: read the real win rate instead.', p.hitRate);
      const facts = p.hitRate > 0 ? `1 round in ${plain(1 / p.hitRate)} pays something.` : 'No round pays.';
      return { value: p.hitRate, text, ...judge(p.hitRate, CORE_RANGES.hitRate, c.own('hitRate'), percent, { low: 'hit-rate-low', high: 'hit-rate-high' }, facts) };
    },
  },
  {
    id: 'realWinRate',
    label: 'Real win rate',
    question: 'How often does the player actually win?',
    means: 'The share of rounds that pay at least their price. A hit below the price is a loss with a win animation.',
    healthy: '10% or more of spins. For a bought feature: 20% or more of the purchases pay their price back.',
    feels: 'Too low: the balance only goes down between features, and players learn that a win on screen is not a win. For a buy: nearly every purchase loses.',
    lever: 'Raise the smallest pays to one bet or remove them, and move that money into wins of 1 to 5 bets. For a buy, give the feature a floor: a minimum win, or more spins with small pays.',
    range: '10% or more (buy 20%)',
    read: (m, c) => {
      const p = m.payout;
      const text = percent(p.realWinRate);
      if (c.kind === 'buy') {
        const facts = `${percent(1 - p.realWinRate)} of the purchases pay back less than the ${plain(m.price)}× they cost.`;
        return { value: p.realWinRate, text, ...judge(p.realWinRate, CORE_RANGES.buyRealWinRate, c.own('realWinRate'), percent, { low: 'buy-below-price' }, facts) };
      }
      const gap = p.drySpell.p90 !== null ? ` 1 gap in 10 between two real wins is longer than ${plain(p.drySpell.p90)} rounds.` : '';
      const facts = `${percent(p.ldwRate)} of the rounds pay something and less than their price.${gap}`;
      return { value: p.realWinRate, text, ...judge(p.realWinRate, CORE_RANGES.realWinRate, c.own('realWinRate'), percent, { low: 'real-wins-rare' }, facts) };
    },
  },
  {
    id: 'volatility',
    label: 'Volatility',
    question: 'How swingy is it?',
    means: 'The standard deviation of one round, in bets: how much a session depends on a few rounds.',
    healthy: 'The class it measures as is the class the manifest declares: under 3 Very Low, 3 to 5 Low, 5 to 10 Medium, 10 to 20 High, 20 and more Very High.',
    feels: 'Higher than declared: players who chose a calm game go broke fast. Lower than declared: players who came for big wins find none.',
    lever: 'The size and the weight of the rare big wins. Thin out the top books to lower it, add or fatten them to raise it, or correct the declared class.',
    range: 'the declared class',
    read: (m, c) => {
      const v = m.payout.volatility;
      const declared = m.declaredVolatility ?? null;
      const own = c.own('volatility');
      if (own) return { value: v, text: one(v), ...judge(v, own, own, plain, {}, declared ? `The manifest declares "${declared}".` : '') };
      // The classes are for a round of about one stake: the SD of a purchase ÷ its price is another scale.
      if (m.price > 2 + 1e-9) return skip(one(v), `The SD of one purchase ÷ its price of ${plain(m.price)}×: not on the scale of a 1× round.${declared ? ` The manifest declares "${declared}" for it.` : ''}`, v);
      const cls = volatilityClass(v);
      const text = `${one(v)} (${cls})`;
      if (!declared) return { value: v, text, status: 'pass', note: 'The manifest declares no class to compare with.' };
      if (declared === cls) return { value: v, text, status: 'pass', note: `The declared class is "${declared}".` };
      return { value: v, text, status: 'warn', note: `It measures as ${cls}; the manifest declares "${declared}".`, finding: 'volatility-class' };
    },
  },
  {
    id: 'maxWin',
    label: 'Top win',
    question: 'How big and how rare is the top end?',
    means: 'The largest payout and how often it comes. The tail is the share of the RTP in wins of 100× and more.',
    healthy: 'At or under the stated cap, not rarer than 1 in 50 million rounds, and wins of 100× and more hold at most half of the RTP.',
    feels: 'Too rare or too heavy a top: the advertised win is a number nobody meets, and everyone else plays a much poorer game. Above the cap: a win the rules forbid.',
    lever: 'The weights of the top books. Move weight from wins of 100× and more to wins of 20× to 100×, or change the cap in the config and the books together.',
    range: 'under the cap, tail at most 50%',
    read: (m, c) => {
      const p = m.payout;
      const text = `${plain(p.maxWin)}× at ${oddsShort(p.maxWinProbability)}`;
      const tail = p.tail.find((t) => t.x === 100);
      const cap = p.winCap === null ? 'The config states no cap.' : p.booksAtCap > 0 ? `The cap of ${plain(p.winCap)}× is paid by ${p.booksAtCap} ${p.booksAtCap === 1 ? 'book' : 'books'}.` : `The cap is ${plain(p.winCap)}×.`;
      const tailText = tail && tail.share > 0 ? ` Wins of 100× and more come ${odds(tail.probability)} rounds and pay ${percent(tail.share)} of the RTP; a player who gets none plays at ${percent(p.rtpWithoutTail)}.` : '';
      if (p.booksAboveCap > 0) return { value: p.maxWin, text, status: 'fail', note: `${p.booksAboveCap} ${p.booksAboveCap === 1 ? 'book pays' : 'books pay'} more than the cap of ${plain(p.winCap)}×.`, finding: 'payout-above-cap' };
      if (c.kind !== 'buy' && p.maxWin > 0 && p.maxWinProbability < (c.own('maxWinProbability')?.min ?? CORE_RANGES.maxWinProbability.min)) return { value: p.maxWin, text, status: 'warn', note: `Rarer than 1 in 50 million rounds. ${cap}${tailText}`, finding: 'top-win-unreachable' };
      const limit = c.own('tail100') ?? CORE_RANGES.tail100;
      if (c.kind !== 'buy' && tail && outside(tail.share, limit) === 'high') return { value: p.maxWin, text, status: 'warn', note: `Too much of the RTP sits in the tail (healthy: at most ${percent(limit.max)}).${tailText} ${cap}`, ...(c.own('tail100') ? {} : { finding: 'tail-share' }) };
      return { value: p.maxWin, text, status: 'pass', note: `${cap}${tailText}` };
    },
  },
  {
    id: 'triggerRate',
    label: 'Feature frequency',
    question: 'Can the player reach the feature?',
    means: 'How many paid rounds it takes, on average, to start the feature.',
    healthy: '1 in 80 to 1 in 250 spins for a main feature. A dearer bet (an ante) must make one feature cheaper than the base game does, or it is not worth its price.',
    feels: 'Too rare: most sessions end before the feature is seen. Too frequent: it stops being an event, and it has to pay little.',
    lever: 'The scatter counts on the reel strips, or the trigger weights. Pay for a higher rate with a smaller mean feature win.',
    range: '1 in 80 to 1 in 250',
    read: (m, c) => {
      const e = m.events;
      if (!e) return skip('n/a', 'The books carry no events the reader understands.');
      if (!(e.triggerRate > 0)) return skip('no feature', 'No book of this mode starts a feature.');
      if (c.kind === 'buy') {
        if (e.triggerRate >= 1 - 1e-9) return skip('every round', 'The price buys the feature.', 1);
        return { value: e.triggerRate, text: percent(e.triggerRate), status: 'warn', note: `${percent(1 - e.triggerRate)} of the purchases start no feature.`, finding: 'buy-no-feature' };
      }
      const text = odds(e.triggerRate);
      const wait = e.waitMedian !== null ? `Half of the players wait more than ${plain(Math.round(e.waitMedian))} rounds, 1 in 10 more than ${plain(Math.round(e.waitP90 ?? 0))}.` : '';
      const cost = costOfFeature(m);
      const baseCost = c.base && c.base !== m ? costOfFeature(c.base) : null;
      if (c.kind === 'ante' && cost !== null && baseCost !== null && !c.own('triggerRate')) {
        const facts = `One feature costs ${plain(cost)} bets here and ${plain(baseCost)} in "${c.base!.name}". ${wait}`;
        if (cost > baseCost * (1 + 1e-9)) return { value: e.triggerRate, text, status: 'warn', note: `The dearer round buys no cheaper feature. ${facts}`, finding: 'ante-no-better' };
        return { value: e.triggerRate, text, status: 'pass', note: facts };
      }
      const j = judge(e.triggerRate, CORE_RANGES.triggerRate, c.own('triggerRate'), odds, { low: 'feature-rare', high: 'feature-common' }, wait);
      // "Below 1 in 250" reads wrong for a rate: say rarer or more often.
      const note = j.status === 'warn' && !c.own('triggerRate') ? j.note.replace(/^Below /, 'Rarer than ').replace(/^Above /, 'More often than ') : j.note;
      return { value: e.triggerRate, text, ...j, note };
    },
  },
  {
    id: 'typicalFeature',
    label: 'Typical feature',
    question: 'Is the feature worth the wait, or its price?',
    means: 'The median feature win: half of the features pay less. A few large ones lift the mean above it.',
    healthy: 'The median is at least 35% of the mean, and at most 25% of the features pay under 10×. For a buy: the median purchase returns at least 30% of its price.',
    feels: 'Off: the feature arrives and pays almost nothing, most of the time. The mean says it is fine; the player meets the median.',
    lever: 'More free spins with a slower multiplier, a minimum feature win, or a guaranteed first hit. Take the money from the largest features.',
    range: 'median 35% of mean, duds under 25%',
    read: (m, c) => {
      const e = m.events;
      if (!e) return skip('n/a', 'The books carry no events the reader understands.');
      if (!e.featureBooks || e.medianFeatureWin === null || e.meanFeatureWin === null) return skip('no feature', 'No book of this mode starts a feature.');
      const median = e.medianFeatureWin;
      const mean = e.meanFeatureWin;
      if (c.kind === 'buy') {
        const back = m.price > 0 ? median / m.price : 0;
        const facts = `The median purchase returns ${percent(back)} of its ${plain(m.price)}×; the mean is ${plain(mean)}×.`;
        return { value: median, text: `${plain(median)}×`, ...judge(back, CORE_RANGES.buyMedianReturn, c.own('buyMedianReturn'), percent, { low: 'buy-median-low' }, facts) };
      }
      const ratio = mean > 0 ? median / mean : 0;
      const refund = e.refund !== null && e.waitCost !== null ? ` The wait for one costs ${plain(e.waitCost)}×, and ${percent(e.refund)} of the features pay it back.` : '';
      const facts = `The mean is ${plain(mean)}×, so the median is ${percent(ratio)} of it. ${percent(e.dudRate)} of the features pay under ${plain(e.dudThreshold)}×.${refund}`;
      const text = `${plain(median)}×`;
      const dudLimit = c.own('dudRate') ?? CORE_RANGES.dudRate;
      if (e.dudRate !== null && outside(e.dudRate, dudLimit) === 'high') return { value: median, text, status: 'warn', note: `More than ${percent(dudLimit.max)} of the features are duds. ${facts}`, ...(c.own('dudRate') ? {} : { finding: 'dud-rate' }) };
      // The limit you set is on the mean ÷ median, the number the report has always printed.
      const skew = c.own('meanToMedian');
      if (skew ? e.meanToMedian !== null && outside(e.meanToMedian, skew) !== null : ratio < CORE_RANGES.medianToMean.min) return { value: median, text, status: 'warn', note: `The median is far below the mean. ${facts}`, ...(skew ? {} : { finding: 'feature-skew' }) };
      return { value: median, text, status: 'pass', note: facts };
    },
  },
  {
    id: 'lasting',
    label: 'Sessions that last',
    question: 'How does a typical session go?',
    means: 'The share of simulated players who still have money when the session clock ends.',
    healthy: '25% or more with the default 100 bets and 30 minutes. Below that, most players are out of money long before a normal session ends.',
    feels: 'Too low: the money is gone in minutes, and many players never see the feature. Very high goes with low volatility: long, calm, and little to hope for.',
    lever: 'Volatility and the real win rate: more money in small and medium wins makes a bankroll last. A dearer round does the reverse.',
    range: '25% or more',
    read: (m, c) => {
      const s = m.sessions;
      if (!s) return skip('n/a', 'No sessions were simulated for this mode.');
      const affordable = m.price > 0 ? Math.floor(s.bankroll / m.price + 1e-9) : 0;
      if (affordable < 10) return skip('n/a', `A bankroll of ${plain(s.bankroll)} bets pays ${affordable} ${affordable === 1 ? 'round' : 'rounds'} of this mode: too few for a session.`, s.lasting);
      const half = s.halfLife === null ? 'More than half never fall to half the bankroll.' : `Half of the players are down to half their money within ${plain(s.halfLife)} minutes.`;
      const none = s.noFeature !== undefined && m.events && m.events.triggerRate > 0 && m.events.triggerRate < 1 ? ` ${percent(s.noFeature)} of the sessions never see the feature.` : '';
      const facts = `${plain(s.bankroll)} bets, ${plain(s.minutes)} minutes. ${half}${none} Play costs ${plain(s.lossPerMinuteFormula)} bets a minute.`;
      return { value: s.lasting, text: percent(s.lasting), ...judge(s.lasting, CORE_RANGES.lasting, c.own('lasting'), percent, { low: 'bankroll-life' }, facts) };
    },
  },
];

/** The headline numbers of a report, each with its explanation and its value in every mode. */
export function coreNumbers(modes: ModeReport[], targets: Record<string, Target> = {}): CoreNumber[] {
  const base = baseMode(modes);
  return SPECS.map(({ read, ...spec }) => ({
    ...spec,
    values: modes.map((m) => {
      const kind = modeKind(m);
      const own = (id: string): Target | undefined => targets[`${m.name}.${id}`] ?? targets[id];
      return { mode: m.name, kind, ...read(m, { kind, base, own }) };
    }),
  }));
}

/** The explanation of one headline number, without values: for a help text or a page of documentation. */
export function coreSpec(id: string): Omit<CoreNumber, 'values'> | undefined {
  const spec = SPECS.find((s) => s.id === id);
  if (!spec) return undefined;
  const { read: _read, ...rest } = spec;
  return rest;
}

/** The worst status of a headline number over the modes. `skip` when it applies to none. */
export function worstStatus(values: Array<{ status: Status }>): Status {
  const rank: Record<Status, number> = { fail: 0, warn: 1, pass: 2, skip: 3 };
  return values.reduce<Status>((worst, v) => (rank[v.status] < rank[worst] ? v.status : worst), 'skip');
}
