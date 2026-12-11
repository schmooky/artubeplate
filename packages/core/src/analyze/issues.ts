// The findings: from a number to a problem to a knob (Ludomancy Part 12, "From a problem to a
// knob", and the "Use it" line of each metric).
//
// The series gives few thresholds, and this file invents none:
// - `error`: the math or the data is wrong (the RTP is not the declared RTP, a payout is above
//   the win cap, a book is in no type, the news of a round does not add up).
// - `warn`: a test of the series fails, an explicit threshold of the series is crossed (tingle
//   below 1, a type of round with news ÷ time below 0.5, a length elasticity of 2 or more, a mode
//   with less travel for each stake lost than the base game), or a target you set is missed.
// - `info`: a number the series tells you to look at before you tune, with the value of its test
//   game as a reference. A reference is not a norm.
// Every finding names the change the series suggests to test. "Each change moves the RTP:
// correct the RTP before you compare."
//
// A finding has three parts: what is wrong, with its number (`message`); what the player feels
// (`feel`); the change to test (`knob`). `where` names the one part of the game it is about, when
// there is one. The findings on the round as a sequence (dead steps, one jump, chains, mechanics)
// come from feel.ts, with limits of their own.

import { FEEL_RULES, feelIssues, feelLimits, type IssueDraft } from './feel';
import { headline, headlineSpec, formatValue, percent, plain, odds, type Unit } from './headline';
import type { AnalyzeOptions, Check, Issue, ModeReport, Severity, Target } from './types';

/** `1 book`, `2 books`. */
const nOf = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

const RANK: Record<Severity, number> = { error: 0, warn: 1, info: 2 };

/** Knobs, in the series' words. */
const KNOB = {
  rtp: 'Change the weights until the RTP equals the target, or correct the declared RTP. If the mean payout ÷ price is not the design RTP, the simulation or the weights are wrong.',
  cap: 'Remove these books or pay them at the cap: no round may pay more than the game rules state.',
  ldw: 'Increase the smallest pays to the stake or remove them: move this money to payouts of 1 stake or more. Correct the RTP after the change.',
  tail: 'Move weight from the books with these wins to books with smaller wins. Set a range for the tail share at 100× in the optimiser.',
  entropy: 'Move RTP from the dominant tier to the other tiers.',
  facts: 'Add the missing fact to the reader (the multiplier, a counter, a sticky symbol), or simulate more books: a group of books is too small or a fact is missing.',
  events: 'Add the events of each round, in sequence, to the books. Levels 1 to 3 need them.',
  books: 'Correct the simulation that writes the books: the events of a book must add up to the payout of its row.',
  tease: 'Decrease the rate of teases, or put the chance at the tease nearer to 50%: move a scatter from the first reels to the last reel (levers 4 and 5). At a fixed feature rate the two cannot rise together.',
  blank: 'Set a maximum for this rate before the optimiser starts (it is a linear constraint), or decrease the tease rate.',
  dud: 'Set a maximum for the dud rate. Test more free spins with a smaller multiplier step.',
  skew: 'Choose a multiplier law that grows more slowly: a small number of large features hold the mean up.',
  refund: 'Increase the RTP of the base game or the trigger rate.',
  wait: 'To shorten the wait, increase the trigger rate and decrease the mean feature win.',
  elasticity: 'Set a limit on retriggers: long features hold most of the value.',
  dead: 'Make these rounds shorter or less frequent, or add steps that carry news to the base game (lever 3).',
  oneStep: 'Show the result in more stages, and put the largest factor last. A cue adds no variance; it moves part of it to an earlier step.',
  efficiency: 'Decrease the price of this mode or add steps that show information.',
  drySpell: 'Set a maximum for the 90th percentile and increase the real-win rate until the game obeys it. Keep the RTP.',
  flat: 'Add steps that show information, or make the rounds shorter. More steps add as much bad news as good news; shorter rounds increase the loss for each minute.',
  peakEnd: 'Test a feature that starts more frequently.',
  bankroll: 'Decrease the volatility or the price of a round. Low volatility also gives less thrill for each stake lost: read the two together.',
  lossPerMinute: 'Make rounds longer or decrease the price of a round.',
  noFeature: 'Make the feature more frequent (more scatters on the first and the last reel), and correct the RTP with the low pays.',
  cluster: 'Use more starts, or raise k: a rare type of round is small and far, and it must keep its own centre.',
  session: 'Correct the session code: it changes the stake, counts the rounds incorrectly, or uses wrong durations.',
  sample: 'Simulate more books. The series uses 1,000,000 rounds for a first look.',
  target: 'Change one knob, correct the RTP with a second knob, and measure the same number again.',
};

/** A calculation that is wrong says nothing about the game, and data the reader cannot follow hides what the player sees. */
const NOT_THE_GAME = 'Nothing for the player: a number of this report is wrong.';
const UNKNOWN = 'Unknown: the step by step numbers cannot be trusted yet.';

/**
 * What the player feels, for each finding of this file, in 12 words or fewer. The ids
 * `check-<test>` and `target-<metric>` are under `check` and `target`.
 */
export const FEEL: Record<string, string> = {
  'rtp-declared': 'The game pays a different share than it states.',
  'payout-above-cap': 'A win larger than the rules allow.',
  'payout-at-cap': 'The largest win is cut off at the cap.',
  check: NOT_THE_GAME,
  'no-events': 'Unknown: the books do not say what the player sees.',
  'unreadable-books': 'Unknown for these rounds: their events cannot be read.',
  'unexplained-payout': 'The win on screen and the money paid differ.',
  'feature-no-spins': 'The feature starts and nothing follows.',
  'small-set': UNKNOWN,
  'buy-below-price': 'Most bought features return less than they cost.',
  ldw: 'The game shows a win while the balance goes down.',
  'tail-share': 'Without one rare huge win, play feels much poorer.',
  'dry-spell': 'Long runs of spins with no real win.',
  'tier-entropy': 'Every win is about the same size.',
  'feature-wait': 'A long wait before the feature shows up.',
  refund: 'The feature rarely pays back what the wait cost.',
  'tease-budget': 'Some features arrive with no build-up.',
  'dud-rate': 'The feature arrives and pays almost nothing.',
  'feature-skew': 'Most features pay less than the player expects.',
  'length-elasticity': 'Only the long features feel worth the wait.',
  'blank-teases': 'The game promises a feature, then gives nothing.',
  'tease-chance': 'The tease rarely comes true, so it stops exciting.',
  'law-1': UNKNOWN,
  'law-2': UNKNOWN,
  'small-groups': UNKNOWN,
  tingle: 'Teases hurt more than they thrill.',
  'thrill-per-minute': 'How much happens in a minute of play.',
  'one-step': 'The result lands at once, with no build-up.',
  'mode-efficiency': 'This mode burns money faster for the same excitement.',
  'dead-time': 'Long stretches where nothing seems to happen.',
  'feature-clusters': 'Nothing for the player: the types of round are not reliable.',
  'lloyd-gap': 'Nothing for the player: the types of round are not reliable.',
  'session-price': NOT_THE_GAME,
  'loss-two-ways': NOT_THE_GAME,
  'bankroll-life': 'How long the money lasts in a session.',
  'loss-per-minute': 'How fast the balance falls during play.',
  'peak-end': 'What the player remembers: the best win and the ending.',
  'no-feature-sessions': 'The money ends before the feature is ever seen.',
  target: 'Your own limit for this number is missed.',
};

/** The feel line of a finding id, from this file or from the feel rules. */
export function feelOfIssue(id: string): string {
  return FEEL[id] ?? FEEL_RULES[id]?.feel ?? (id.startsWith('check-') ? FEEL.check! : id.startsWith('target-') ? FEEL.target! : '');
}

/** A finding of this file before it gets its feel line and its mode. */
type Draft = Omit<IssueDraft, 'feel'>;

function reference(id: string, note = ''): string {
  const h = headlineSpec(id);
  if (!h || h.reference === undefined) return note;
  return `test game: ${formatValue(h.reference, h.unit)}${note ? `, ${note}` : ''} (a reference, not a norm)`;
}

function failed(checks: Check[], id: string): Check | undefined {
  const c = checks.find((k) => k.id === id);
  return c && c.pass === false ? c : undefined;
}

function modeIssues(m: ModeReport, base: ModeReport | undefined): Draft[] {
  const out: Draft[] = [];
  const p = m.payout;
  const add = (d: Draft): void => void out.push(d);

  // ── the calculation and the data ────────────────────────────────────────────────────
  const t1 = failed(m.checks, 'T1');
  if (t1) add({ id: 'rtp-declared', severity: 'error', metric: 'rtp', value: p.rtp, expected: `declared ${percent(p.declaredRtp)} ± 0.50 points`, message: `The mean payout ÷ price is ${percent(p.rtp)}; the manifest declares ${percent(p.declaredRtp)}.`, knob: KNOB.rtp });
  if (p.booksAboveCap > 0) add({ id: 'payout-above-cap', severity: 'error', metric: 'maxWin', value: p.maxWin, expected: `at most ${plain(p.winCap)}× (settings.config.maxWin)`, message: `${nOf(p.booksAboveCap, 'book')} ${p.booksAboveCap === 1 ? 'pays' : 'pay'} more than the win cap: the largest pays ${plain(p.maxWin)}×.`, knob: KNOB.cap });
  if (p.booksAtCap > 0) add({ id: 'payout-at-cap', severity: 'info', metric: 'maxWin', value: p.booksAtCap, expected: 'test game: no payout at the cap in 1,000,000 books (a reference, not a norm)', message: `${nOf(p.booksAtCap, 'book')} ${p.booksAtCap === 1 ? 'pays' : 'pay'} exactly the win cap of ${plain(p.winCap)}× (${odds(p.maxWinProbability)} rounds).`, knob: 'Read these books: a cap that is reached often moves RTP into the top tier.' });
  for (const [id, severity, label] of [['T4', 'error', 'Law 3'], ['T6', 'error', 'The shares'], ['L13', 'error', 'No free delight'], ['L34', 'error', 'The session record'], ['L39', 'error', 'The distance bound']] as const) {
    const c = failed(m.checks, id);
    if (c) add({ id: `check-${id}`, severity, metric: id, value: c.residual, expected: '0', message: `${label} fails: ${c.detail} ${c.failureMeans}`, knob: 'This is an error of the calculation, not of the game. Report it.' });
  }
  if (!m.events) add({ id: 'no-events', severity: 'info', metric: 'level', value: 0, message: `No book of this mode has events the reader understands: only the payout level (L0) is reported.`, knob: KNOB.events });
  if (m.events && m.events.unreadableBooks > 0) add({ id: 'unreadable-books', severity: 'warn', metric: 'books', value: m.events.unreadableBooks, expected: '0', message: `${m.events.unreadableBooks} of ${m.books} books have no events the reader understands. They count as rounds with one step.`, knob: KNOB.events });
  if (m.events && m.events.unexplainedBooks > 0) add({ id: 'unexplained-payout', severity: 'warn', metric: 'books', value: m.events.unexplainedBooks, expected: '0', message: `${nOf(m.events.unexplainedBooks, 'book')} ${m.events.unexplainedBooks === 1 ? 'has' : 'have'} events that do not add up to the payout of their row.`, knob: KNOB.books });
  if (m.events && m.events.featureWithoutSpins > 0) add({ id: 'feature-no-spins', severity: 'warn', metric: 'books', value: m.events.featureWithoutSpins, expected: '0', message: `${nOf(m.events.featureWithoutSpins, 'book')} ${m.events.featureWithoutSpins === 1 ? 'starts the feature and has' : 'start the feature and have'} no free spins.`, knob: KNOB.books });
  if (m.books < 10_000) add({ id: 'small-set', severity: 'info', metric: 'books', value: m.books, expected: '1,000,000 rounds are sufficient for a first look', message: `The mode has ${m.books.toLocaleString('en-US')} books${m.audit && m.audit.k < m.audit.requestedK ? ` (the round clusters were limited to ${m.audit.k})` : ''}. Belief groups and clusters of a small set are not stable: read the shares with care.`, knob: KNOB.sample });

  // ── level 0 ─────────────────────────────────────────────────────────────────────────
  const bought = !!m.events && m.events.triggerRate >= 1 - 1e-9 && m.price > 1 + 1e-9;
  if (bought && p.ldwRate > 0) add({ id: 'buy-below-price', severity: 'info', metric: 'ldwRate', value: p.ldwRate, expected: 'test game: 71% of the bought features pay less than their price (a reference, not a norm)', message: `${percent(p.ldwRate)} of the bought rounds pay less than their price of ${plain(m.price)}× (${percent(p.ldwMoney)} of the RTP).`, knob: KNOB.efficiency });
  else if (p.ldwRate > 0) {
    // The tier below the first limit is the tier of these rounds when that limit is the price.
    const below = p.tiers[1];
    add({ id: 'ldw', severity: 'info', metric: 'ldwRate', value: p.ldwRate, expected: reference('ldwRate', '12.7% of the money'), message: `${percent(p.ldwRate)} of the rounds pay above 0 and below the price (${percent(p.ldwMoney)} of the RTP).`, knob: KNOB.ldw, ...(below && below.to === 1 ? { where: { kind: 'tier' as const, name: below.label } } : {}) });
  }
  const tail = p.tail.find((t) => t.x === 100);
  if (tail && tail.share > 0) add({ id: 'tail-share', severity: 'info', metric: 'tail100', value: tail.share, expected: reference('tail100', "the series' example range for an optimiser is 20% to 30%"), message: `Wins of 100× the price or more come ${odds(tail.probability)} rounds and pay ${percent(tail.share)} of the RTP. A player who gets none plays at an RTP of ${percent(p.rtpWithoutTail)}.`, knob: KNOB.tail });
  if (p.drySpell.p90 !== null && p.realWinRate < 1) add({ id: 'dry-spell', severity: 'info', metric: 'drySpellP90', value: p.drySpell.p90, expected: reference('drySpellP90', 'median 4'), message: `Half of the gaps between two real wins are longer than ${plain(p.drySpell.median)} rounds, 1 in 10 is longer than ${plain(p.drySpell.p90)}.`, knob: KNOB.drySpell });
  const top = p.tiers.reduce((a, b) => (b.rtp > a.rtp ? b : a), p.tiers[0]!);
  if (top.rtp >= 0.9) add({ id: 'tier-entropy', severity: 'info', metric: 'tierEntropy', value: p.tierEntropy, expected: reference('tierEntropy'), message: `One tier (${top.label}) pays ${percent(top.rtp)} of the RTP.`, knob: KNOB.entropy, where: { kind: 'tier', name: top.label } });

  // ── level 1 ─────────────────────────────────────────────────────────────────────────
  const e = m.events;
  const natural = !!e && e.triggerRate > 0 && e.triggerRate < 1;
  // The part a finding on the feature is about: the free spins, when the mode has them as a mechanic and as a chain.
  const featureWhere = m.prospect?.channels.some((c) => c.mechanic === 'freeSpins') ? { where: { kind: 'mechanic' as const, name: 'freeSpins' } } : {};
  const spinsWhere = m.prospect?.chains.some((c) => c.name === 'Free spin') ? { where: { kind: 'chain' as const, name: 'Free spin' } } : {};
  if (e && natural) {
    if (e.waitMedian !== null) add({ id: 'feature-wait', severity: 'info', metric: 'triggerRate', value: e.triggerRate, expected: 'test game: 1 in 151; half of the players wait more than 104 spins (a reference, not a norm)', message: `The feature starts ${odds(e.triggerRate)} rounds. Half of the players wait more than ${plain(Math.round(e.waitMedian))} rounds, 1 in 10 waits more than ${plain(Math.round(e.waitP90 ?? 0))}.`, knob: KNOB.wait });
    if (e.refund !== null && e.waitCost !== null) add({ id: 'refund', severity: 'info', metric: 'refund', value: e.refund, expected: reference('refund', 'wait cost 71.1×'), message: `The wait for one feature costs ${plain(e.waitCost)}× on average; ${percent(e.refund)} of the features pay it back.`, knob: KNOB.refund });
    if (e.teaseProduct !== null && Math.abs(e.teaseProduct - e.triggerRate) > 0.01 * e.triggerRate) add({ id: 'tease-budget', severity: 'info', metric: 'conversion', value: e.teaseProduct, expected: `= the feature rate ${percent(e.triggerRate)} when every feature start is first a tease`, message: `Tease rate × conversion is ${percent(e.teaseProduct)}, the feature rate is ${percent(e.triggerRate)}: ${percent(1 - e.teaseProduct / e.triggerRate)} of the features start with no tease before them.`, knob: 'Nothing to correct: the tease budget is an identity only when the last symbol always lands on a later reel. Read the tease numbers with this in mind.' });
  }
  if (e && e.featureBooks > 0) {
    if (e.dudRate !== null && e.dudRate > 0) add({ id: 'dud-rate', severity: 'info', metric: 'dudRate', value: e.dudRate, expected: reference('dudRate'), message: `${percent(e.dudRate)} of the features pay less than ${plain(e.dudThreshold)}×.`, knob: KNOB.dud, ...featureWhere });
    if (e.meanToMedian !== null && e.meanToMedian > 1) add({ id: 'feature-skew', severity: 'info', metric: 'meanToMedian', value: e.meanToMedian, expected: reference('meanToMedian', '1.52 for a flat multiplier, 2.22 for a geometric one'), message: `The mean feature pays ${plain(e.meanFeatureWin)}×, the median ${plain(e.medianFeatureWin)}×: ${percent(e.belowMeanRate)} of the features pay less than the mean.`, knob: KNOB.skew, ...featureWhere });
    if (e.lengthElasticity !== null && e.lengthElasticity >= 2) add({ id: 'length-elasticity', severity: 'warn', metric: 'lengthElasticity', value: e.lengthElasticity, expected: 'below 2', message: `The value of the feature grows with its length at an elasticity of ${plain(e.lengthElasticity)} (an estimate from the lengths the books hold).`, knob: KNOB.elasticity, ...spinsWhere });
  }
  if (e && natural && e.teaseBooks > 0) {
    if (e.blankTeaseRate > 0) add({ id: 'blank-teases', severity: 'info', metric: 'blankTeaseRate', value: e.blankTeaseRate, expected: reference('blankTeaseRate', '80% of the teases are blank'), message: `${percent(e.blankTeaseRate)} of the rounds are blank teases (a tease that pays less than the price): ${percent(e.blankTeaseShare)} of the teases. ${percent(e.conversion)} of the teases start the feature.`, knob: KNOB.blank });
    const lastMoment = e.teaseMoments[e.teaseMoments.length - 1];
    if (lastMoment) add({ id: 'tease-chance', severity: 'info', metric: 'uncertainty', value: lastMoment.uncertainty, expected: 'test game: chance 9.2%, uncertainty 0.34 before the last reel (a reference, not a norm)', message: `With the tease on after "${lastMoment.step}" the feature starts in ${percent(lastMoment.chance)} of the rounds (uncertainty ${plain(lastMoment.uncertainty)}; 1 is a chance of 50%).`, knob: KNOB.tease, where: { kind: 'step', name: lastMoment.step } });
  }

  // ── level 2 ─────────────────────────────────────────────────────────────────────────
  const b = m.belief;
  if (b) {
    for (const [id, law] of [['T2', 'Law 1'], ['T3', 'Law 2']] as const) {
      const c = failed(m.checks, id);
      // Law 1 names the step with the largest mean news.
      const step = id === 'T2' ? /at "([^"]+)"/.exec(c?.detail ?? '')?.[1] : undefined;
      if (c) add({ id: id === 'T2' ? 'law-1' : 'law-2', severity: 'warn', metric: id, value: c.residual, expected: `within ${plain(c.tolerance)} ${c.unit}`, message: `${law} does not hold. ${c.detail}`, knob: KNOB.facts, ...(step ? { where: { kind: 'step' as const, name: step } } : {}) });
    }
    if (b.smallGroupShare > 0.1) add({ id: 'small-groups', severity: 'warn', metric: 'smallGroupShare', value: b.smallGroupShare, expected: 'at most 10%', message: `${percent(b.smallGroupShare)} of the news comes from belief groups with fewer than ${b.minGroupBooks} books. In a group of 1 book the belief is the payout of that book.`, knob: KNOB.facts });
    // "Teases annoy the player: tingle below 1, together with the blank-tease rate" (Part 12).
    if (natural && b.tingle !== null && b.tingle < 1)
      add({ id: 'tingle', severity: b.blankTeaseRate > 0 ? 'warn' : 'info', metric: 'tingle', value: b.tingle, expected: `1 or more (${reference('tingle')})`, message: `Tingle is ${plain(b.tingle)}: in the rounds with a tease, the letdown is larger than the delight. Blank teases are ${percent(b.blankTeaseRate)} of the rounds.`, knob: KNOB.tease });
    add({ id: 'thrill-per-minute', severity: 'info', metric: 'thrillPerMinute', value: b.thrillPerMinute, expected: reference('thrillPerMinute', 'measured with every symbol as a fact: the level is not comparable'), message: `A minute of play carries ${plain(b.thrillPerMinute)} stakes of travel (${plain(b.travel)} for each round).`, knob: KNOB.flat });
    if (b.oneStepRounds >= 0.999) add({ id: 'one-step', severity: 'info', metric: 'largestStepShare', value: b.largestStepShare, expected: 'below 1', message: 'Every round has one step: the player learns the result at once, and no step before it carries news.', knob: KNOB.oneStep });
    if (base && base !== m && base.belief && b.thrillPerStakeLost !== null && base.belief.thrillPerStakeLost !== null && b.thrillPerStakeLost < base.belief.thrillPerStakeLost)
      add({ id: 'mode-efficiency', severity: 'warn', metric: 'thrillPerStakeLost', value: b.thrillPerStakeLost, expected: `not below the base game (${plain(base.belief.thrillPerStakeLost)} in "${base.name}")`, message: `This mode gives ${plain(b.thrillPerStakeLost)} stakes of travel for each stake lost; "${base.name}" gives ${plain(base.belief.thrillPerStakeLost)}. It spends the bankroll faster for the same entertainment.`, knob: KNOB.efficiency });
  }

  // ── the round audit ─────────────────────────────────────────────────────────────────
  const a = m.audit;
  if (a) {
    if (a.deadTime.clusters.length) {
      // With several such types, the one that takes the most time.
      const longest = a.clusters.filter((c) => c.lacksEngagement).reduce((x, y) => (y.time > x.time ? y : x));
      add({ id: 'dead-time', severity: 'warn', metric: 'deadTime', value: a.deadTime.time, expected: `news ÷ time of 0.5 or more in each type (${reference('deadTime', '19% of the news')})`, message: `${percent(a.deadTime.time)} of the time of play is in ${nOf(a.deadTime.clusters.length, 'type')} of round that give ${percent(a.deadTime.news)} of the news: ${a.deadTime.clusters.join(', ')}.`, knob: KNOB.dead, where: { kind: 'cluster', name: longest.name } });
    }
    const t7 = failed(m.checks, 'T7');
    if (t7) add({ id: 'feature-clusters', severity: 'warn', metric: 'T7', value: a.featurePurity, expected: '90% or more of the feature rounds in clusters of their own', message: `The rounds with a feature have no cluster of their own. ${t7.detail}`, knob: KNOB.cluster });
    const l38 = failed(m.checks, 'L38');
    if (l38) add({ id: 'lloyd-gap', severity: 'warn', metric: 'J', value: a.J, expected: `not more than 10% above Lloyd's ${plain(a.lloydJ)}`, message: `Lloyd k-means reaches a much smaller J. ${l38.detail}`, knob: KNOB.cluster });
  }

  // ── sessions ────────────────────────────────────────────────────────────────────────
  const s = m.sessions;
  if (s) {
    for (const [id, name] of [['T5', 'session-price'], ['L32', 'loss-two-ways']] as const) {
      const c = failed(m.checks, id);
      if (c) add({ id: name, severity: 'warn', metric: id, value: c.residual, expected: `within ${plain(c.tolerance)} ${c.unit}`, message: `${c.name} does not hold. ${c.detail}`, knob: KNOB.session });
    }
    const playable = m.price > 0 && s.bankroll / m.price >= 10 - 1e-9;
    if (playable) add({ id: 'bankroll-life', severity: 'info', metric: 'lasting', value: s.lasting, expected: reference('lasting', 'half-life 5.5 minutes'), message: `${percent(s.lasting)} of the sessions are in play after ${s.minutes} minutes. ${s.halfLife === null ? 'More than half never fall to half the bankroll.' : `Half of them fall to ${plain(s.bankroll / 2)} stakes within ${plain(s.halfLife)} minutes.`}`, knob: KNOB.bankroll });
    add({ id: 'loss-per-minute', severity: 'info', metric: 'lossPerMinute', value: s.lossPerMinuteFormula, expected: reference('lossPerMinute'), message: `Play costs ${plain(s.lossPerMinuteFormula)} stakes for each minute.`, knob: KNOB.lossPerMinute });
    if (playable) add({ id: 'peak-end', severity: 'info', metric: 'peakEnd', value: s.peakEnd, expected: reference('peakEnd'), message: `The peak-end score of a session is ${plain(s.peakEnd)} (half the largest win, half the result, in bankrolls: a rough model of what a player remembers).`, knob: KNOB.peakEnd });
    const none = s.archetypes?.list.filter((x) => x.name.startsWith('No feature')) ?? [];
    if (none.length)
      add({ id: 'no-feature-sessions', severity: 'info', metric: 'noFeatureSessions', value: none.reduce((v, x) => v + x.share, 0), expected: reference('noFeatureSessions', "the series' example target is 15% or less"), message: `${percent(none.reduce((v, x) => v + x.share, 0))} of the sessions are of the type "No feature".`, knob: KNOB.noFeature, where: { kind: 'archetype', name: none.reduce((x, y) => (y.share > x.share ? y : x)).name } });
  }
  return out;
}

function targetIssues(m: ModeReport, targets: Record<string, Target>): Draft[] {
  const values = headline(m);
  const out: Draft[] = [];
  for (const [key, limit] of Object.entries(targets)) {
    const dot = key.indexOf('.');
    const mode = dot > 0 ? key.slice(0, dot) : null;
    const id = dot > 0 ? key.slice(dot + 1) : key;
    if (mode !== null && mode !== m.name) continue;
    const v = values[id];
    const spec = headlineSpec(id);
    if (v === undefined || !spec) continue;
    const unit: Unit = spec.unit;
    const low = limit.min !== undefined && v < limit.min;
    const high = limit.max !== undefined && v > limit.max;
    if (!low && !high) continue;
    const range = [limit.min !== undefined ? `at least ${formatValue(limit.min, unit)}` : '', limit.max !== undefined ? `at most ${formatValue(limit.max, unit)}` : ''].filter(Boolean).join(', ');
    out.push({ id: `target-${id}`, severity: 'warn', metric: id, value: v, expected: `your target: ${range}`, message: `${spec.label} is ${formatValue(v, unit)}, ${low ? 'below' : 'above'} your target.`, knob: KNOB.target });
  }
  return out;
}

/** The base game: the mode a player pays one stake for. */
export function baseMode(modes: ModeReport[]): ModeReport | undefined {
  return modes.find((m) => m.type === 'None' && Math.abs(m.price - 1) < 1e-9) ?? modes.find((m) => m.type === 'None') ?? modes.find((m) => Math.abs(m.price - 1) < 1e-9);
}

/** Every finding of a report, errors first. `feel`: your own limits of the feel rules (`AnalyzeOptions.feel`). */
export function buildIssues(modes: ModeReport[], targets: Record<string, Target> = {}, feel: AnalyzeOptions['feel'] = {}): Issue[] {
  const base = baseMode(modes);
  const limits = feelLimits(feel);
  const out: Array<Issue & { order: number }> = [];
  modes.forEach((m, order) => {
    const drafts: IssueDraft[] = [...modeIssues(m, base), ...targetIssues(m, targets)].map((d) => ({ ...d, feel: feelOfIssue(d.id) }));
    for (const d of [...drafts, ...feelIssues(m, limits)]) {
      const value = typeof d.value === 'number' ? (Number.isFinite(d.value) ? d.value : null) : d.value;
      out.push({ id: d.id, severity: d.severity, mode: m.name, metric: d.metric, value, ...(d.expected ? { expected: d.expected } : {}), message: d.message, knob: d.knob, feel: d.feel, ...(d.where ? { where: d.where } : {}), order });
    }
  });
  out.sort((x, y) => RANK[x.severity] - RANK[y.severity] || x.order - y.order);
  return out.map(({ order: _order, ...issue }) => issue);
}
