// The findings: from a number to a problem to a lever.
//
// A finding has three parts: what is wrong, with its number (`message`); what the player feels
// (`feel`); the change to test (`knob`). `where` names the one part of the game it is about, when
// there is one. There are three kinds:
// - `error`: the math or the data is wrong (the RTP is not the declared RTP, a payout is above
//   the win cap, a sum of the analyzer does not add up).
// - `warn`: a headline number is outside its healthy range (core.ts), the books are too few or
//   too thin to trust, a threshold of the series is crossed (a length elasticity of 2 or more,
//   teases that hurt more than they thrill), or a limit you set is missed.
// - `info`: worth a look, not a problem by itself.
// A number that only exists is not a finding: it is in the details of the report. The findings on
// the round as a sequence (dead steps, one jump, chains, mechanics) come from feel.ts, with
// limits of their own. "Each change moves the RTP: correct the RTP before you compare."

import { baseMode, coreNumbers, modeKind } from './core';
import { FEEL_RULES, feelIssues, feelLimits, type IssueDraft } from './feel';
import { headline, headlineSpec, formatValue, percent, plain, type Unit } from './headline';
import type { AnalyzeOptions, Check, CoreNumber, Issue, ModeReport, Severity, Target } from './types';

export { baseMode };

/** `1 book`, `2 books`. */
const nOf = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

const RANK: Record<Severity, number> = { error: 0, warn: 1, info: 2 };

/** Levers for the findings that are not a headline number (those carry their own). */
const KNOB = {
  rtp: 'Change the weights until the RTP equals the target, or correct the declared RTP. If the mean payout ÷ price is not the design RTP, the simulation or the weights are wrong.',
  cap: 'Remove these books or pay them at the cap: no round may pay more than the game rules state.',
  entropy: 'Move RTP from the dominant tier to the other tiers.',
  facts: 'Simulate more books (the series uses 1,000,000 rounds for a first look), or add the missing fact to the reader: the multiplier, a counter, a sticky symbol.',
  events: 'Add the events of each round, in sequence, to the books, or give the analyzer a reader for the events of this game (--reader).',
  books: 'Correct the simulation that writes the books: the events of a book must add up to the payout of its row.',
  tease: 'Decrease the rate of teases, or put the chance at the tease nearer to 50%: move a scatter from the first reels to the last reel. At a fixed feature rate the two cannot rise together.',
  elasticity: 'Set a limit on retriggers: long features hold most of the value.',
  dead: 'Make these rounds shorter or less frequent, or add steps that carry news to the base game.',
  oneStep: 'Show the result in more stages, and put the largest factor last. A cue adds no variance; it moves part of it to an earlier step.',
  efficiency: 'Decrease the price of this mode or add steps that show information.',
  cluster: 'Use more starts, or raise k: a rare type of round is small and far, and it must keep its own centre.',
  session: 'Correct the session code: it changes the stake, counts the rounds incorrectly, or uses wrong durations.',
  sample: 'Simulate more books. The series uses 1,000,000 rounds for a first look.',
  target: 'Change one lever, correct the RTP with a second one, and measure the same number again.',
  parity: 'Scale the weights of this mode until it returns what the base game returns, or declare its own RTP and say so in the rules.',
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
  'rtp-range': 'Nothing yet: Artube sends back a game outside 95% to 98%.',
  'rtp-drift': 'The game pays a different share than it states.',
  'mode-rtp': 'One mode quietly pays less than the others.',
  'payout-above-cap': 'A win larger than the rules allow.',
  check: NOT_THE_GAME,
  'no-events': 'Unknown: the books do not say what the player sees.',
  'unreadable-books': 'Unknown for these rounds: their events cannot be read.',
  'unexplained-payout': 'The win on screen and the money paid differ.',
  'feature-no-spins': 'The feature starts and nothing follows.',
  'small-set': UNKNOWN,
  'feature-heavy': 'A flat base game, then everything at once.',
  'feature-light': 'The feature arrives and changes little.',
  'hit-rate-low': 'Rows of dead spins.',
  'hit-rate-high': 'Constant small wins that mean nothing.',
  'real-wins-rare': 'The balance only goes down between features.',
  'buy-below-price': 'Most bought features return less than they cost.',
  'buy-median-low': 'The usual purchase returns a small part of its price.',
  'buy-no-feature': 'A purchase that starts nothing.',
  'volatility-class': 'The game swings more, or less, than it says.',
  'tail-share': 'Without one rare huge win, play feels much poorer.',
  'top-win-unreachable': 'The top win is a number nobody will ever see.',
  'feature-rare': 'Most sessions end before the feature shows up.',
  'feature-common': 'The feature is no event, and it pays little.',
  'ante-no-better': 'The dearer bet buys no better chance.',
  'tier-entropy': 'Every win is about the same size.',
  'dud-rate': 'The feature arrives and pays almost nothing.',
  'feature-skew': 'Most features pay less than the player expects.',
  'length-elasticity': 'Only the long features feel worth the wait.',
  'law-1': UNKNOWN,
  'law-2': UNKNOWN,
  'small-groups': UNKNOWN,
  tingle: 'Teases hurt more than they thrill.',
  'one-step': 'The result lands at once, with no build-up.',
  'mode-efficiency': 'This mode burns money faster for the same excitement.',
  'dead-time': 'Long stretches where nothing seems to happen.',
  'feature-clusters': 'Nothing for the player: the types of round are not reliable.',
  'lloyd-gap': 'Nothing for the player: the types of round are not reliable.',
  'session-price': NOT_THE_GAME,
  'loss-two-ways': NOT_THE_GAME,
  'bankroll-life': 'The money is gone long before the session ends.',
  target: 'Your own limit for this number is missed.',
};

/** The feel line of a finding id, from this file or from the feel rules. */
export function feelOfIssue(id: string): string {
  return FEEL[id] ?? FEEL_RULES[id]?.feel ?? (id.startsWith('check-') ? FEEL.check! : id.startsWith('target-') ? FEEL.target! : '');
}

/** A finding of this file before it gets its feel line and its mode. */
type Draft = Omit<IssueDraft, 'feel'>;

function failed(checks: Check[], id: string): Check | undefined {
  const c = checks.find((k) => k.id === id);
  return c && c.pass === false ? c : undefined;
}

/** The metric a target names for each headline number, so a finding and a limit meet on one id. */
const CORE_METRIC: Record<string, string> = { typicalFeature: 'medianFeatureWin' };

/** The lever of a finding that is about one kind of mode, where the lever of its headline number speaks of every kind. */
const LEVER: Record<string, string> = {
  'rtp-range': 'Reweight the mode until its weights pay between 95% and 98%, then declare the value they give. Artube accepts no RTP outside that range.',
  'buy-below-price': 'Give the feature a floor: a minimum win, or more spins with small pays. Take the money from the largest features.',
  'buy-median-low': 'Give the feature a floor: a minimum win, or more spins with small pays. Take the money from the largest features.',
  'buy-no-feature': 'Every book of a purchase must start the feature: remove the books that do not.',
  'ante-no-better': 'Raise the trigger rate of the dearer round until one feature costs fewer bets than in the base game, or lower its price.',
  'real-wins-rare': 'Raise the smallest pays to one bet or remove them, and move that money into wins of 1 to 5 bets. Then correct the RTP.',
};

/** A headline number outside its healthy range is a finding: the number says what, its explanation says what it feels like and which lever moves it. */
function coreIssues(m: ModeReport, core: CoreNumber[]): Draft[] {
  const out: Draft[] = [];
  for (const c of core) {
    const v = c.values.find((x) => x.mode === m.name);
    // `rtp-declared` and `payout-above-cap` are errors of the data: `modeIssues` reports them.
    if (!v || !v.finding || v.status === 'pass' || v.status === 'skip' || v.finding === 'rtp-declared' || v.finding === 'payout-above-cap') continue;
    out.push({ id: v.finding, severity: v.status === 'fail' ? 'error' : 'warn', metric: CORE_METRIC[c.id] ?? c.id, value: v.value, expected: `healthy: ${c.range}`, message: `${c.label} is ${v.text}. ${v.note}`, knob: LEVER[v.finding] ?? c.lever });
  }
  return out;
}

function modeIssues(m: ModeReport, base: ModeReport | undefined): Draft[] {
  const out: Draft[] = [];
  const p = m.payout;
  const add = (d: Draft): void => void out.push(d);

  // ── the calculation and the data ────────────────────────────────────────────────────
  const t1 = failed(m.checks, 'T1');
  if (t1) add({ id: 'rtp-declared', severity: 'error', metric: 'rtp', value: p.rtp, expected: `declared ${percent(p.declaredRtp)} ± 0.50 points`, message: `The mean payout ÷ price is ${percent(p.rtp)}; the manifest declares ${percent(p.declaredRtp)}.`, knob: KNOB.rtp });
  if (p.booksAboveCap > 0) add({ id: 'payout-above-cap', severity: 'error', metric: 'maxWin', value: p.maxWin, expected: `at most ${plain(p.winCap)}× (settings.config.maxWin)`, message: `${nOf(p.booksAboveCap, 'book')} ${p.booksAboveCap === 1 ? 'pays' : 'pay'} more than the win cap: the largest pays ${plain(p.maxWin)}×.`, knob: KNOB.cap });
  for (const [id, label] of [['L7', 'The hit rate'], ['L8', 'The win tiers'], ['L12', 'Base game + feature = RTP'], ['L33', 'Thrill per stake lost'], ['T4', 'Law 3'], ['T6', 'The shares'], ['L13', 'No free delight'], ['L34', 'The session record'], ['L39', 'The distance bound']] as const) {
    const c = failed(m.checks, id);
    if (c) add({ id: `check-${id}`, severity: 'error', metric: id, value: c.residual, expected: '0', message: `${label} fails: ${c.detail} ${c.failureMeans}`, knob: 'This is an error of the calculation, not of the game. Report it.' });
  }
  if (!m.events) add({ id: 'no-events', severity: 'warn', metric: 'level', value: 0, message: `No book of this mode has events the reader understands: only its payouts are analysed.`, knob: KNOB.events });
  if (m.events && m.events.unreadableBooks > 0) add({ id: 'unreadable-books', severity: 'warn', metric: 'books', value: m.events.unreadableBooks, expected: '0', message: `${m.events.unreadableBooks} of ${m.books} books have no events the reader understands. They count as rounds with one step.`, knob: KNOB.events });
  if (m.events && m.events.unexplainedBooks > 0) add({ id: 'unexplained-payout', severity: 'warn', metric: 'books', value: m.events.unexplainedBooks, expected: '0', message: `${nOf(m.events.unexplainedBooks, 'book')} ${m.events.unexplainedBooks === 1 ? 'has' : 'have'} events that do not add up to the payout of their row.`, knob: KNOB.books });
  if (m.events && m.events.featureWithoutSpins > 0) add({ id: 'feature-no-spins', severity: 'warn', metric: 'books', value: m.events.featureWithoutSpins, expected: '0', message: `${nOf(m.events.featureWithoutSpins, 'book')} ${m.events.featureWithoutSpins === 1 ? 'starts the feature and has' : 'start the feature and have'} no free spins.`, knob: KNOB.books });
  if (m.books < 10_000) add({ id: 'small-set', severity: 'info', metric: 'books', value: m.books, expected: '1,000,000 rounds are sufficient for a first look', message: `The mode has ${m.books.toLocaleString('en-US')} books${m.audit && m.audit.k < m.audit.requestedK ? ` (the round clusters were limited to ${m.audit.k})` : ''}. Belief groups and clusters of a small set are not stable: read the shares with care.`, knob: KNOB.sample });

  // ── against the base game ───────────────────────────────────────────────────────────
  if (base && base !== m && Math.abs(p.rtp - base.payout.rtp) > 0.005 + 1e-9)
    add({ id: 'mode-rtp', severity: 'warn', metric: 'rtp', value: p.rtp, expected: `within 0.5 points of "${base.name}" (${percent(base.payout.rtp)})`, message: `This mode returns ${percent(p.rtp)}; "${base.name}" returns ${percent(base.payout.rtp)}. A ${modeKind(m) === 'buy' ? 'purchase' : 'dearer round'} that pays a different share is not worth its price, or is worth more than it.`, knob: KNOB.parity });

  // ── the payout ──────────────────────────────────────────────────────────────────────
  const top = p.tiers.reduce((a, b) => (b.rtp > a.rtp ? b : a), p.tiers[0]!);
  if (top.rtp >= 0.9) add({ id: 'tier-entropy', severity: 'info', metric: 'tierEntropy', value: p.tierEntropy, expected: 'no tier with 90% of the RTP', message: `One tier (${top.label}) pays ${percent(top.rtp)} of the RTP.`, knob: KNOB.entropy, where: { kind: 'tier', name: top.label } });

  // ── the events ──────────────────────────────────────────────────────────────────────
  const e = m.events;
  const natural = !!e && e.triggerRate > 0 && e.triggerRate < 1;
  const spinsWhere = m.prospect?.chains.some((c) => c.name === 'Free spin') ? { where: { kind: 'chain' as const, name: 'Free spin' } } : {};
  if (e && e.featureBooks > 0 && e.lengthElasticity !== null && e.lengthElasticity >= 2)
    add({ id: 'length-elasticity', severity: 'warn', metric: 'lengthElasticity', value: e.lengthElasticity, expected: 'below 2', message: `The value of the feature grows with its length at an elasticity of ${plain(e.lengthElasticity)} (an estimate from the lengths the books hold).`, knob: KNOB.elasticity, ...spinsWhere });

  // ── belief ──────────────────────────────────────────────────────────────────────────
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
      add({ id: 'tingle', severity: b.blankTeaseRate > 0 ? 'warn' : 'info', metric: 'tingle', value: b.tingle, expected: '1 or more', message: `Tingle is ${plain(b.tingle)}: in the rounds with a tease, the letdown is larger than the delight. Blank teases are ${percent(b.blankTeaseRate)} of the rounds.`, knob: KNOB.tease });
    if (b.oneStepRounds >= 0.999) add({ id: 'one-step', severity: 'info', metric: 'largestStepShare', value: b.largestStepShare, expected: 'below 1', message: 'Every round has one step: the player learns the result at once, and no step before it carries news.', knob: KNOB.oneStep });
    if (base && base !== m && base.belief && b.thrillPerStakeLost !== null && base.belief.thrillPerStakeLost !== null && b.thrillPerStakeLost < base.belief.thrillPerStakeLost)
      add({ id: 'mode-efficiency', severity: 'info', metric: 'thrillPerStakeLost', value: b.thrillPerStakeLost, expected: `not below the base game (${plain(base.belief.thrillPerStakeLost)} in "${base.name}")`, message: `This mode gives ${plain(b.thrillPerStakeLost)} stakes of travel for each stake lost; "${base.name}" gives ${plain(base.belief.thrillPerStakeLost)}. It spends the bankroll faster for the same entertainment.`, knob: KNOB.efficiency });
  }

  // ── the round audit ─────────────────────────────────────────────────────────────────
  const a = m.audit;
  if (a) {
    if (a.deadTime.clusters.length) {
      // With several such types, the one that takes the most time.
      const longest = a.clusters.filter((c) => c.lacksEngagement).reduce((x, y) => (y.time > x.time ? y : x));
      add({ id: 'dead-time', severity: 'info', metric: 'deadTime', value: a.deadTime.time, expected: 'news ÷ time of 0.5 or more in each type', message: `${percent(a.deadTime.time)} of the time of play is in ${nOf(a.deadTime.clusters.length, 'type')} of round that give ${percent(a.deadTime.news)} of the news: ${a.deadTime.clusters.join(', ')}.`, knob: KNOB.dead, where: { kind: 'cluster', name: longest.name } });
    }
    const t7 = failed(m.checks, 'T7');
    if (t7) add({ id: 'feature-clusters', severity: 'warn', metric: 'T7', value: a.featurePurity, expected: '90% or more of the feature rounds in clusters of their own', message: `The rounds with a feature have no cluster of their own. ${t7.detail}`, knob: KNOB.cluster });
    const l38 = failed(m.checks, 'L38');
    if (l38) add({ id: 'lloyd-gap', severity: 'warn', metric: 'J', value: a.J, expected: `not more than 10% above Lloyd's ${plain(a.lloydJ)}`, message: `Lloyd k-means reaches a much smaller J. ${l38.detail}`, knob: KNOB.cluster });
  }

  // ── sessions ────────────────────────────────────────────────────────────────────────
  if (m.sessions) {
    for (const [id, name] of [['T5', 'session-price'], ['L32', 'loss-two-ways']] as const) {
      const c = failed(m.checks, id);
      if (c) add({ id: name, severity: 'warn', metric: id, value: c.residual, expected: `within ${plain(c.tolerance)} ${c.unit}`, message: `${c.name} does not hold. ${c.detail}`, knob: KNOB.session });
    }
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

/** Every finding about the modes of a report, errors first. `feel`: your own limits of the feel rules (`AnalyzeOptions.feel`). */
export function buildIssues(modes: ModeReport[], targets: Record<string, Target> = {}, feel: AnalyzeOptions['feel'] = {}): Issue[] {
  const base = baseMode(modes);
  const limits = feelLimits(feel);
  const core = coreNumbers(modes, targets);
  const out: Array<Issue & { order: number }> = [];
  modes.forEach((m, order) => {
    const drafts: IssueDraft[] = [...modeIssues(m, base), ...coreIssues(m, core), ...targetIssues(m, targets)].map((d) => ({ ...d, feel: feelOfIssue(d.id) }));
    for (const d of [...drafts, ...feelIssues(m, limits)]) {
      const value = typeof d.value === 'number' ? (Number.isFinite(d.value) ? d.value : null) : d.value;
      out.push({ id: d.id, severity: d.severity, mode: m.name, metric: d.metric, value, ...(d.expected ? { expected: d.expected } : {}), message: d.message, knob: d.knob, feel: d.feel, ...(d.where ? { where: d.where } : {}), order });
    }
  });
  out.sort((x, y) => RANK[x.severity] - RANK[y.severity] || x.order - y.order);
  return out.map(({ order: _order, ...issue }) => issue);
}
