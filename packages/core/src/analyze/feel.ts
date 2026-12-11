// The feel rules: from the prospect of a mode (prospect.ts) to findings that say what the player
// misses. A payout table says how much a game pays. These rules look at the round as a sequence:
// steps that are played after the result is known, a round that tells everything in one step, a
// chain that fades or that only counts at its end, a feature with no floor or no ceiling, a
// mechanic that takes time and brings nothing, mechanics that all do the same work.
//
// Each rule has a limit in `AnalyzeOptions.feel`. The limits are this tool's own: the series
// gives none. A finding is one sentence with its number, the feeling, and one change to test.

import { percent, plain } from './headline';
import type { AnalyzeOptions, Feel, Issue, ModeReport, RevealCurve, Severity } from './types';

export interface FeelLimits {
  explosiveTopShare: number;
  reliableDelivers: number;
  deadSteps: number;
  oneJump: number;
  evenness: number;
  cliff: number;
  chainNextLow: number;
  chainNextHigh: number;
  spoiler: number;
  hopeTime: number;
  dreamCloses: number;
}

export const FEEL_LIMITS: FeelLimits = {
  explosiveTopShare: 0.6,
  reliableDelivers: 0.6,
  deadSteps: 0.15,
  oneJump: 0.7,
  evenness: 0.35,
  cliff: 0.6,
  chainNextLow: 0.1,
  chainNextHigh: 0.97,
  spoiler: 0.9,
  hopeTime: 0.01,
  dreamCloses: 0.4,
};

/** The limits with your own values over the defaults. A value that is not a number is ignored. */
export function feelLimits(own: AnalyzeOptions['feel'] = {}): FeelLimits {
  const out = { ...FEEL_LIMITS };
  for (const key of Object.keys(out) as Array<keyof FeelLimits>) {
    const v = own[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = v;
  }
  return out;
}

/** Fixed parts of the sorting: a top share below this is even, a blank rate from this is a gamble, a stage open less often than this is decided. */
const EVEN_TOP_SHARE = 0.35;
const BLANK_GAMBLE = 0.7;
const OPEN_DECIDED = 0.05;

/**
 * How a stage, a chain, a mechanic or the feature feels, from who gets the value: `decided` when
 * nothing is left to vary, `explosive` when the best 10% take most of it or most get nothing,
 * `reliable` when most get at least half of the mean and the top takes little, else `swingy`.
 * `open` is for a stage only: the share of its visits where the result is still open.
 */
export function feelOf(v: { spread: number | null; topShare: number | null; blank: number; delivers: number; open?: number }, limits: Pick<FeelLimits, 'explosiveTopShare' | 'reliableDelivers'> = FEEL_LIMITS): Feel {
  if ((v.open !== undefined && v.open < OPEN_DECIDED) || v.spread === null || v.spread <= 1e-9) return 'decided';
  if ((v.topShare !== null && v.topShare >= limits.explosiveTopShare) || v.blank >= BLANK_GAMBLE) return 'explosive';
  if (v.delivers >= limits.reliableDelivers && (v.topShare === null || v.topShare < EVEN_TOP_SHARE)) return 'reliable';
  return 'swingy';
}

/** A finding before it gets its mode. `feel` is not optional here: every finding says what the player feels. */
export interface IssueDraft {
  id: string;
  severity: Severity;
  metric: string;
  value: number | string | null;
  expected?: string;
  message: string;
  feel: string;
  knob: string;
  where?: Issue['where'];
}

/** What the player feels and the change to test, for each feel rule. */
export const FEEL_RULES: Record<string, { feel: string; knob: string }> = {
  'dead-steps': { feel: 'The round is decided and still plays.', knob: 'Cut the steps that follow a decided result, or keep one outcome open until the last step.' },
  'one-jump': { feel: 'One moment tells everything, the rest is filler.', knob: 'Move part of the result to other steps: a multiplier, a counter or a second stage that is settled later.' },
  'uneven-reveal': { feel: 'A few steps matter, the others pass unnoticed.', knob: 'Give the quiet steps something to decide, or remove them.' },
  anticlimax: { feel: 'The best moment comes first, then it fades.', knob: 'Put the largest factor late: a multiplier that grows, or a prize that is settled at the last link.' },
  'cliff-end': { feel: 'Nothing counts until the very last step.', knob: 'Show part of the result earlier: count values as they land, or raise what is at stake link by link.' },
  'chain-rarely-continues': { feel: 'The chain almost never gets going.', knob: 'Raise the chance of a second link, or pay more at the first link and drop the chain.' },
  'chain-always-continues': { feel: 'One more link is certain, so the length holds no suspense.', knob: 'Let the chain end by chance at each link, or add a retrigger.' },
  'no-floor': { feel: 'Most features feel like a miss.', knob: 'Add a part that pays in most features (a minimum win, more spins with small pays) and take its money from the top.' },
  'no-ceiling': { feel: 'No feature ever feels big.', knob: 'Add a rare multiplier or a retrigger that lets a few features run far.' },
  'dream-closes-early': { feel: 'The player sees early that the big win is gone.', knob: 'Keep one late chance open: a multiplier or a retrigger that can still land in the last spins.' },
  spoiler: { feel: 'The player knows the outcome long before the end.', knob: 'Hide or delay the fact that gives the result away, or shorten what follows it.' },
  'blind-round': { feel: 'Nothing on screen hints at how the round will end.', knob: 'Show a fact that matters before the end: a counter, a multiplier, symbols that stay.' },
  'dead-mechanic': { feel: 'Time passes on it and nothing is at stake.', knob: 'Give the mechanic a pay or a fact that changes the round, or cut its steps.' },
  'all-explosive': { feel: 'Every part of the game is all or nothing.', knob: 'Make one mechanic pay small and often, so the others can stay rare and large.' },
  'all-reliable': { feel: 'Steady pay, and no win to dream of.', knob: 'Let one mechanic carry a rare large win: a multiplier, a jackpot cell or a retrigger.' },
  'mechanics-stack': { feel: 'Good rounds get everything, the others get nothing.', knob: 'Let one of the two pay when the other is small, or cap what they reach together.' },
  'mechanics-trade': { feel: 'One part makes up for the other, so rounds end alike.', knob: 'To make the game swing more, let the two pay in the same rounds.' },
  'little-hope-time': { feel: 'The player rarely has something to hope for.', knob: 'Start the feature more often, or add a smaller event that lifts the round and stays open for a few steps.' },
};

/** The curve a rule reads: the feature rounds when the mode has a feature, else all rounds. */
export function revealOf(m: ModeReport): RevealCurve | undefined {
  const curves = m.prospect?.reveal ?? [];
  return curves.find((c) => c.rounds === 'Feature rounds') ?? curves.find((c) => c.rounds === 'All rounds');
}

/** A channel pays when it holds 2% of the money or more: a trace of money does not make a mechanic a paying one. */
const PAYS = 0.02;
/** A dead mechanic is a finding once it takes this share of the steps. */
const DEAD_TIME = 0.1;

/** The findings of the feel rules for one mode. Empty below level 2. */
export function feelIssues(m: ModeReport, limits: FeelLimits = FEEL_LIMITS): IssueDraft[] {
  const p = m.prospect;
  if (!p) return [];
  const out: IssueDraft[] = [];
  const add = (id: string, severity: Severity, rest: Omit<IssueDraft, 'id' | 'severity' | 'feel' | 'knob'>): void => void out.push({ id, severity, ...rest, ...FEEL_RULES[id]! });

  // ── steps ───────────────────────────────────────────────────────────────────────────
  if (p.deadSteps > limits.deadSteps) add('dead-steps', 'warn', { metric: 'deadSteps', value: p.deadSteps, expected: `at most ${percent(limits.deadSteps)}`, message: `${percent(p.deadSteps)} of the steps are played after the result of the round is decided.` });

  const curve = revealOf(m);
  let jumped = false;
  if (curve && curve.points.length >= 3) {
    const top = curve.points.reduce((a, b) => (b.share > a.share ? b : a), curve.points[0]!);
    const rounds = curve.rounds === 'Feature rounds' ? 'the feature rounds' : 'the round';
    if (top.share > limits.oneJump) {
      jumped = true;
      add('one-jump', 'warn', { metric: 'revealShare', value: top.share, expected: `no step above ${percent(limits.oneJump)}`, message: `The step "${top.stage}" releases ${percent(top.share)} of the variance of ${rounds}.`, where: { kind: 'stage', name: top.stage } });
    }
    const releasing = curve.points.filter((x) => x.share > 1e-9).length;
    if (!jumped && curve.evenness < limits.evenness)
      add('uneven-reveal', 'info', { metric: 'evenness', value: curve.evenness, expected: `${plain(limits.evenness)} or more`, message: `The variance of ${rounds} comes out as if in ${plain(curve.effectiveSteps)} equal steps, and ${releasing} steps release some: evenness ${plain(curve.evenness)}.` });
  }

  // ── chains ──────────────────────────────────────────────────────────────────────────
  for (const c of p.chains) {
    const where = { kind: 'chain' as const, name: c.name };
    const links = c.links.length;
    if (links >= 3 && c.trend === 'falling' && c.newsCentre !== null && c.newsCentre < 0.35)
      add('anticlimax', 'warn', { metric: 'newsCentre', value: c.newsCentre, expected: 'the news of a chain does not fall from link to link', message: `In the chain "${c.name}" the news gets smaller link by link, and its centre is at ${percent(c.newsCentre)} of the chain.`, where });
    if (c.lastLinkNews !== null && c.lastLinkNews > limits.cliff)
      add('cliff-end', 'warn', { metric: 'lastLinkNews', value: c.lastLinkNews, expected: `at most ${percent(limits.cliff)}`, message: `The last link of the chain "${c.name}" brings ${percent(c.lastLinkNews)} of the news of the chain.`, where });
    // The number of reel stops is the size of the board: it is not a chance.
    if (c.mechanic === 'reels') continue;
    const first = c.links[0];
    if (first && first.next !== null && c.rounds >= 0.01 && first.next < limits.chainNextLow)
      add('chain-rarely-continues', 'info', { metric: 'next', value: first.next, expected: `${percent(limits.chainNextLow)} or more`, message: `The chain "${c.name}" goes on after its first link in ${percent(first.next)} of the cases.`, where });
    // A chain of one fixed length (free spins with no retrigger, a set number of picks) is a
    // countdown on screen: its length holds no news, its links must carry it. Not this rule.
    const fixedLength = c.meanLinks === c.medianLinks && c.p90Links === c.medianLinks;
    let reach = 0;
    let goes = 0;
    for (const l of fixedLength ? [] : c.links) {
      if (l.next === null) continue;
      reach += l.reach;
      goes += l.reach * l.next;
    }
    if (reach > 0 && goes / reach > limits.chainNextHigh)
      add('chain-always-continues', 'info', { metric: 'next', value: goes / reach, expected: `at most ${percent(limits.chainNextHigh)}`, message: `In the chain "${c.name}" one more link follows in ${percent(goes / reach)} of the cases.`, where });
  }

  // ── the feature ─────────────────────────────────────────────────────────────────────
  const f = p.feature;
  if (f) {
    if (f.feel === 'explosive' && f.delivers < 0.25) add('no-floor', 'warn', { metric: 'featureDelivers', value: f.delivers, expected: '25% or more', message: `The feature is explosive, and ${percent(f.delivers)} of the features pay half of the mean feature or more.` });
    if (f.topShare < 0.25 && f.p90 < 3 * f.median)
      add('no-ceiling', 'warn', { metric: 'featureTopShare', value: f.topShare, expected: '25% or more', message: `The best 10% of the features take ${percent(f.topShare)} of the feature money, and 9 features in 10 pay ${plain(f.p90)}× or less (the median is ${plain(f.median)}×).` });
  }
  if (p.dreamCloses !== null && p.dreamCloses < limits.dreamCloses)
    add('dream-closes-early', 'info', { metric: 'dreamCloses', value: p.dreamCloses, expected: `${percent(limits.dreamCloses)} or more`, message: `In the features that stay under 100× the price, the 100× win is out of reach after ${percent(p.dreamCloses)} of the round (median).` });

  // ── what the screen tells ───────────────────────────────────────────────────────────
  // The first stage in play order that gives the result away: the stages after it repeat the finding.
  const spoiler = p.stages.find((s) => s.foresight !== null && s.foresight >= limits.spoiler && s.reach >= 0.01 && (s.remaining ?? 0) >= 0.5);
  if (spoiler)
    add('spoiler', 'info', {
      metric: 'foresight',
      value: spoiler.foresight,
      expected: `below ${percent(limits.spoiler)} while half of the round is still to come`,
      message: `After "${spoiler.stage}" the screen explains ${percent(spoiler.foresight)} of what the round still pays, with ${percent(spoiler.remaining ?? 0)} of its steps still to come.`,
      where: { kind: 'stage', name: spoiler.stage },
    });
  // Stages that are not the end of the round: at least 5% of the steps of their rounds follow them.
  const early = p.stages.filter((s) => s.reach >= 0.01 && (s.remaining ?? 0) >= 0.05 && s.foresight !== null);
  if (early.length >= 2) {
    const best = Math.max(...early.map((s) => s.foresight ?? 0));
    if (best < 0.1) add('blind-round', 'info', { metric: 'foresight', value: best, expected: '10% or more at one step before the end', message: `No step before the last explains more than ${percent(best)} of what the round still pays.` });
  }

  // ── mechanics ───────────────────────────────────────────────────────────────────────
  for (const c of p.channels) {
    // Reel stops are the board itself and cannot be cut. The default reader keys them on the
    // scatters alone, so in a game whose scatters tell nothing they look dead while the player
    // watches the symbols land.
    if (c.role === 'dead' && c.time >= DEAD_TIME && c.mechanic !== 'reels')
      add('dead-mechanic', 'warn', { metric: 'channelTime', value: c.time, expected: 'money or news from each mechanic that takes 10% of the steps', message: `The mechanic "${c.mechanic}" takes ${percent(c.time)} of the steps and brings ${percent(c.money)} of the money and ${percent(c.news)} of the news.`, where: { kind: 'mechanic', name: c.mechanic } });
  }
  const paying = p.channels.filter((c) => c.money >= PAYS);
  if (paying.length >= 2 && paying.every((c) => c.feel === 'explosive'))
    add('all-explosive', 'warn', { metric: 'channelFeel', value: paying.length, expected: 'one mechanic that pays often and evenly', message: `All ${paying.length} mechanics that pay are explosive: ${paying.map((c) => `${c.mechanic} (the best 10% of its rounds take ${percent(c.topShare)})`).join(', ')}.` });
  const tail = m.payout.tail.find((t) => t.x === 100)?.share ?? 0;
  if (paying.length >= 2 && paying.every((c) => c.feel === 'reliable') && tail < 0.02)
    add('all-reliable', 'info', { metric: 'tail100', value: tail, expected: '2% of the RTP or more from wins of 100× the price', message: `All ${paying.length} mechanics that pay are reliable, and wins of 100× the price or more hold ${percent(tail)} of the RTP.` });
  for (const pair of p.pairs) {
    const where = { kind: 'pair' as const, name: `${pair.a} + ${pair.b}` };
    // A stack adds variance: a positive share, as the verdict says.
    if (pair.verdict === 'stack' && pair.varianceShare >= 0.2)
      add('mechanics-stack', 'info', { metric: 'pairVariance', value: pair.varianceShare, expected: 'below 20% of the variance', message: `"${pair.a}" and "${pair.b}" pay in the same rounds (correlation ${plain(pair.correlation)}), which adds ${percent(pair.varianceShare)} of the variance of the payout.`, where });
    // The verdict reads the rounds with both mechanics, the share reads all rounds. A trade is a
    // finding only when both agree: the pair takes variance away from the payout.
    if (pair.verdict === 'trade' && pair.varianceShare <= -0.1)
      add('mechanics-trade', 'info', { metric: 'pairVariance', value: pair.varianceShare, expected: 'within 10% of the variance', message: `"${pair.a}" pays when "${pair.b}" does not (correlation ${plain(pair.correlation)}), which takes away variance equal to ${percent(-pair.varianceShare)} of the variance of the payout.`, where });
  }
  if (p.hopeTime < limits.hopeTime)
    add('little-hope-time', 'info', { metric: 'hopeTime', value: p.hopeTime, expected: `${percent(limits.hopeTime)} or more`, message: `${percent(p.hopeTime)} of the steps are played with the round worth 2 times its start value or more and the result still open.` });
  return out;
}
