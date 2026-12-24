// `analyzeMath`: the whole method in the order the series works (Part 12): the payout, the events,
// belief, the round audit, the sessions, then the tests and the findings. One pass over the books
// of a mode fills flat arrays (table.ts); every later step walks those arrays. The last step is
// the overview: the verdict, what to fix, the headline numbers and the coverage checklist.
//
// The report is deterministic: the same artifact, options and seed give the same JSON. It holds
// no time stamp and no duration.

import { percent } from './headline';
import type { LoadedArtifact, LoadedMode } from '../math/artifact';
import { roundAudit } from './audit';
import { beliefPass, fmt } from './belief';
import { compareMode } from './compare';
import { coreNumbers } from './core';
import { coverageOf } from './coverage';
import { feelLimits } from './feel';
import { buildIssues } from './issues';
import { eventMetrics } from './level1';
import { DEFAULT_TIERS, payoutMetrics } from './level0';
import { buildOverview } from './overview';
import { prospectPass } from './prospect';
import { artubeBookReader, readerSettings, type BookReader } from './reader';
import { sessionMetrics } from './sessions';
import { deriveSeed, effectiveSize } from './stats';
import { DEFAULT_TIMING, buildTable, clearTeasesWhenFeatureIsCertain, rowPayouts, rowWeights } from './table';
import { REPORT_VERSION, type AnalysisReport, type AnalyzeOptions, type Check, type ModeReport, type PayoutMetrics, type TimingModel } from './types';

/** The limits the series asks every report to repeat (Parts 3, 10, 12), and the two this tool adds. */
export const LIMITS = [
  'Belief is the value of the round for a player who knows the mathematics. A real player estimates it from sounds and pictures. The numbers measure the signal the game sends, not what one player feels.',
  'Travel and uncertainty measure the pull (wanting), not the pleasure (liking).',
  'The brain-science basis comes from monkeys, juice and small laboratory stakes. The formulas are simple models, and people differ.',
  'The session model has one stake, one bankroll, independent rounds and a fixed clock. Real players change the stake and stop early.',
  'Belief here is estimated from the books with a short list of facts (the "scatter cues only" display of the series). Its level of travel is not comparable with a display where every symbol is a fact; compare versions of one game measured the same way.',
  'The values of the test game are references. Do not copy them as targets.',
];

/**
 * Sessions for each mode. The series uses 30,000; 10,000 keep a run on a small set to a second or
 * two and give an archetype share to about half a point. Ask for more with `sessions`.
 */
export const DEFAULT_SESSIONS = 10_000;

const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;

function payoutChecks(p: PayoutMetrics, declaredPercent: number): Check[] {
  // The Hub's rule (math validate): both sides rounded to 0.01 points, then within 0.5 points.
  const diff = round2(p.rtp * 100) - round2(declaredPercent);
  const tierRounds = p.tiers.reduce((s, t) => s + t.rounds, 0);
  const tierMoney = p.tiers.reduce((s, t) => s + t.rtp, 0);
  const tail100 = p.tail.find((t) => t.x === 100)?.share ?? 0;
  const tiersFrom100 = p.tiers.filter((t) => t.from >= 100).reduce((s, t) => s + t.rtp, 0);
  const hasTier100 = p.tiers.some((t) => t.from === 100);
  const tierResidual = Math.max(Math.abs(tierRounds - 1), p.meanPayout > 0 ? Math.abs(tierMoney - 1) : 0, hasTier100 ? Math.abs(tail100 - tiersFrom100) : 0);
  return [
    {
      id: 'T1',
      name: 'The price: mean payout ÷ price of the round = the declared RTP',
      kind: 'exact',
      pass: Math.abs(diff) <= 0.5 + 1e-9,
      residual: diff,
      tolerance: 0.5,
      error: null,
      unit: 'points of RTP',
      detail: `The weights give ${(p.rtp * 100).toFixed(4)}%; the manifest declares ${declaredPercent}%. The value is exact for the table (a weighted sum over every row), so it has no simulation error.`,
      failureMeans: 'The simulation or the weights are wrong.',
    },
    {
      id: 'L7',
      name: 'Real-win rate + rate of losses disguised as wins = hit rate',
      kind: 'exact',
      pass: Math.abs(p.realWinRate + p.ldwRate - p.hitRate) <= 1e-9,
      residual: p.realWinRate + p.ldwRate - p.hitRate,
      tolerance: 1e-9,
      error: null,
      unit: 'share of rounds',
      detail: `${percent(p.realWinRate)} + ${percent(p.ldwRate)} = ${percent(p.hitRate)}.`,
      failureMeans: 'A round is counted twice or not at all.',
    },
    {
      id: 'L8',
      name: 'Win tiers: each column adds up to 100%, and the tail share at 100× is the sum of the tiers from 100×',
      kind: 'exact',
      pass: tierResidual <= 1e-9,
      residual: tierResidual,
      tolerance: 1e-9,
      error: null,
      unit: 'share',
      detail: `Rounds ${percent(tierRounds)}, RTP ${percent(tierMoney)}${hasTier100 ? `, tail at 100× ${percent(tail100)} against ${percent(tiersFrom100)}` : ''}.`,
      failureMeans: 'A payout is in two tiers or in none.',
    },
  ];
}

function eventChecks(p: PayoutMetrics, e: NonNullable<ModeReport['events']>, price: number, b: NonNullable<ModeReport['belief']>): Check[] {
  const featureMoney = e.meanFeatureWin !== null ? (e.triggerRate * e.meanFeatureWin) / price : 0;
  const residual = e.baseRtp + featureMoney - p.rtp;
  const perStake = b.lossPerMinute > 0 ? b.thrillPerMinute / b.lossPerMinute : null;
  return [
    {
      id: 'L12',
      name: 'RTP of the base game + trigger rate × mean feature win = RTP',
      kind: 'exact',
      pass: Math.abs(residual) <= 1e-9,
      residual,
      tolerance: 1e-9,
      error: null,
      unit: 'share of the price',
      detail: `${percent(e.baseRtp)} + ${percent(featureMoney)} = ${percent(p.rtp)}.`,
      failureMeans: 'Money of the feature is counted in the base game, or twice.',
    },
    {
      id: 'L33',
      name: 'Thrill per stake lost = thrill per minute ÷ loss per minute',
      kind: 'exact',
      pass: perStake === null || b.thrillPerStakeLost === null ? null : Math.abs(perStake - b.thrillPerStakeLost) <= 1e-6 * Math.max(1, Math.abs(perStake)),
      residual: perStake === null || b.thrillPerStakeLost === null ? null : perStake - b.thrillPerStakeLost,
      tolerance: 1e-6,
      error: null,
      unit: 'stakes of travel',
      detail: perStake === null ? 'Not applicable: the mode keeps nothing (RTP of 100% or more).' : `${fmt(b.thrillPerMinute)} ÷ ${fmt(b.lossPerMinute)} = ${fmt(perStake)}.`,
      failureMeans: 'The durations differ between the two numbers.',
    },
  ];
}

interface Resolved {
  seed: number;
  k: number;
  sessions: number;
  bankroll: number;
  minutes: number;
  timing: Required<TimingModel>;
  tiers: number[];
  dudThreshold: number;
  minGroupBooks: number;
  reader: BookReader;
  winCap: number | null;
}

function winCapOf(config: unknown): number | null {
  if (typeof config !== 'object' || config === null) return null;
  const cap = (config as { maxWin?: unknown }).maxWin;
  return typeof cap === 'number' && Number.isFinite(cap) && cap > 0 ? cap : null;
}

const positive = (v: number | undefined, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback);

/** A salt from the mode's name, so a mode draws the same sessions whichever modes run with it. */
function nameSalt(name: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

async function analyzeMode(mode: LoadedMode, artifact: LoadedArtifact, options: AnalyzeOptions, r: Resolved): Promise<{ report: ModeReport; compare: Parameters<typeof compareMode>[2] }> {
  const say = (text: string): void => options.onProgress?.(`${mode.name}: ${text}`);
  const betCredit = artifact.betCredit;
  const price = mode.cost / betCredit;
  const x = rowPayouts(mode, betCredit);
  const w = rowWeights(mode);
  const n = x.length;
  const notes: string[] = [];
  const payout = payoutMetrics({ x, w, price, declaredRtp: mode.rtp / 100, tiers: r.tiers, ...(options.rtpError ? { rtpError: options.rtpError } : {}), winCap: r.winCap });
  const checks: Check[] = payoutChecks(payout, mode.rtp);
  const report: ModeReport = {
    name: mode.name,
    type: String(mode.type),
    declaredVolatility: typeof mode.volatility === 'string' && mode.volatility ? mode.volatility : null,
    price,
    books: n,
    effectiveBooks: effectiveSize(w),
    level: 0,
    notes,
    payout,
    events: null,
    belief: null,
    prospect: null,
    audit: null,
    sessions: null,
    checks,
    comparison: null,
    model: { rounds: null, sessions: null },
  };
  if (n === 0) {
    notes.push('The mode has no books.');
    return { report, compare: null };
  }

  say(`reading ${n.toLocaleString('en-US')} books`);
  try {
    await mode.books.load();
  } catch (err) {
    notes.push(`The books could not be read (${err instanceof Error ? err.message : String(err)}): only the payout level is reported.`);
    return { report, compare: null };
  }
  const table = await buildTable(mode, betCredit, r.reader, { timing: r.timing, ...(options.onProgress ? { onProgress: options.onProgress } : {}) });
  if (table.readable === 0) {
    notes.push(`No book has events the reader "${r.reader.name}" understands: only the payout level is reported. Give the analyzer a reader for the events of this game (the \`reader\` option).`);
    return { report, compare: null };
  }
  if (table.readable < n) notes.push(`${n - table.readable} of ${n} books have no events the reader understands. They count as rounds with one step.`);
  if (clearTeasesWhenFeatureIsCertain(table)) notes.push('Every round of this mode starts the feature, so a reel stop is not a tease here: the tease numbers are 0.');

  // Level 1 and level 2.
  const events = eventMetrics(table, payout, { reader: r.reader.name, facts: r.reader.facts, dudThreshold: r.dudThreshold });
  say('belief');
  const belief = beliefPass(table, {
    minGroupBooks: r.minGroupBooks,
    newsEpsilon: 1e-9,
    law1: options.lawTolerance?.law1 ?? 0.02,
    law2: options.lawTolerance?.law2 ?? 0.05,
    variance: payout.variance,
    rtp: payout.rtp,
    effectiveBooks: report.effectiveBooks,
  });
  report.events = events;
  report.belief = belief.metrics;
  report.level = 2;
  checks.push(...belief.checks, ...eventChecks(payout, events, price, belief.metrics));
  say('prospect');
  const prospect = prospectPass(table, { variance: payout.variance, minGroupBooks: r.minGroupBooks, limits: feelLimits(options.feel) });
  report.prospect = prospect.metrics;
  notes.push(...prospect.notes);

  // The round audit. With few books a cluster of 2 or 3 books says nothing: at most 1 cluster for each 5 books.
  const c = options.cluster ?? {};
  const k = Math.max(1, Math.min(r.k, Math.floor(n / 5) || 1));
  if (k < r.k) notes.push(`The mode has ${n} books: the round clusters are limited to ${k} (asked: ${r.k}).`);
  say(`round audit, k = ${k}`);
  const audit = roundAudit(table, belief.rows, {
    k,
    seed: deriveSeed(r.seed, nameSalt(`rounds:${mode.name}`)),
    starts: Math.max(1, Math.floor(positive(c.starts, 5))),
    passes: Math.max(1, Math.floor(positive(c.passes, 2))),
    ...(c.batchSize ? { batchSize: c.batchSize } : {}),
    ...(c.step ? { step: c.step } : {}),
    ...(c.near !== undefined ? { near: c.near } : {}),
    ...(c.minShare !== undefined ? { minShare: c.minShare } : {}),
    silhouetteSample: Math.max(10, Math.floor(positive(c.silhouetteSample, 2000))),
    lloydMaxRows: Math.max(100, Math.floor(positive(c.lloydMaxRows, 100_000))),
    farListed: Math.max(0, Math.floor(options.farBooksListed ?? 20)),
    dudThreshold: r.dudThreshold,
    winCap: r.winCap,
  });
  audit.audit.requestedK = r.k;
  report.audit = audit.audit;
  report.model.rounds = audit.model;
  checks.push(...audit.checks);
  if (audit.audit.k < k) notes.push(`The books hold ${audit.audit.k} distinct kinds of round: the audit has ${audit.audit.k} clusters.`);

  // Level 3.
  let run: ReturnType<typeof sessionMetrics>['run'] | null = null;
  if (r.sessions > 0) {
    say(`${r.sessions.toLocaleString('en-US')} sessions`);
    const range = options.archetypeK ?? [3, 7];
    const lo = Math.max(2, Math.floor(range[0]));
    const hi = Math.max(lo, Math.floor(range[1]));
    const affordable = price > 0 ? Math.floor(r.bankroll / price + 1e-9) : 0;
    const s = sessionMetrics(table, belief.rows, {
      sessions: r.sessions,
      seed: deriveSeed(r.seed, nameSalt(`sessions:${mode.name}`)),
      bankroll: r.bankroll,
      minutes: r.minutes,
      rtp: payout.rtp,
      meanSeconds: events.meanSeconds,
      triggerRate: events.triggerRate,
      // A bankroll that pays fewer than 10 rounds gives sessions of one or two rounds: no types to find.
      kRange: affordable >= 10 ? [lo, hi] : [1, 0],
      starts: Math.max(1, Math.floor(positive(c.sessionStarts, 10))),
      passes: Math.max(1, Math.floor(positive(c.passes, 2))),
      silhouetteSample: Math.max(10, Math.floor(positive(c.silhouetteSample, 2000))),
    });
    report.sessions = s.metrics;
    report.model.sessions = s.model;
    report.level = 3;
    checks.push(...s.checks);
    run = s.run;
    if (affordable < 10) notes.push(`The bankroll of ${r.bankroll} stakes pays ${affordable} ${affordable === 1 ? 'round' : 'rounds'} of this mode: the session archetypes are not calculated. Set a larger bankroll to see them.`);
    else if (!s.metrics.archetypes) notes.push('The sessions are too few or too alike for archetypes.');
  }
  return { report, compare: { table, rows: belief.rows, raw: audit.raw, sessions: run } };
}

/**
 * Measure a loaded math artifact. Pass `LoadedArtifact` from `loadArtifact(url)` in a browser or
 * `loadArtifactDir(dir)` in Node. A long run blocks its thread: call it from a worker in a page.
 */
export async function analyzeMath(artifact: LoadedArtifact, options: AnalyzeOptions = {}): Promise<AnalysisReport> {
  const config = artifact.manifest.settings.config;
  const reader = options.reader ?? artubeBookReader(config, options);
  const r: Resolved = {
    seed: Number.isFinite(options.seed) ? Math.floor(options.seed!) : 1,
    k: Math.max(1, Math.floor(positive(options.k, 10))),
    sessions: options.sessions === undefined ? DEFAULT_SESSIONS : Math.max(0, Math.floor(options.sessions) || 0),
    bankroll: positive(options.bankroll, 100),
    minutes: positive(options.sessionMinutes, 30),
    timing: { ...DEFAULT_TIMING, ...Object.fromEntries(Object.entries(options.timing ?? {}).filter(([, v]) => typeof v === 'number' && Number.isFinite(v) && v >= 0)) },
    tiers: [...(options.tiers ?? DEFAULT_TIERS)].filter((t) => Number.isFinite(t) && t > 0).sort((a, b) => a - b),
    dudThreshold: positive(options.dudThreshold, 10),
    minGroupBooks: Math.max(1, Math.floor(positive(options.minGroupBooks, 20))),
    reader,
    winCap: winCapOf(config),
  };
  if (!r.tiers.length) r.tiers = [...DEFAULT_TIERS];

  // The order of the manifest: the loader fills its Map as the files arrive, which is not an order.
  const inManifest = artifact.manifest.modes.map((m) => m.name).filter((name) => artifact.modes.has(name));
  const all = [...inManifest, ...[...artifact.modes.keys()].filter((name) => !inManifest.includes(name))];
  const wanted = options.modes?.length ? options.modes : all;
  const unknown = wanted.filter((name) => !artifact.modes.has(name));
  if (unknown.length) throw new Error(`analyze: no mode "${unknown.join('", "')}" in this artifact (it has: ${all.join(', ')})`);

  const modes: ModeReport[] = [];
  for (const name of wanted) {
    const mode = artifact.modes.get(name)!;
    const { report, compare } = await analyzeMode(mode, artifact, options, r);
    const before = options.baseline?.modes?.find((m) => m.name === name);
    if (options.baseline) {
      if (before) report.comparison = compareMode(before, report, compare);
      else report.notes.push('The baseline has no mode with this name: nothing to compare.');
    }
    modes.push(report);
  }
  options.onProgress?.('findings');

  const title = typeof config === 'object' && config !== null && typeof (config as { title?: unknown }).title === 'string' ? ((config as { title: string }).title as string) : null;
  const settings = readerSettings(config, options);
  const targets = options.targets ?? {};
  const core = coreNumbers(modes, targets);
  const coverage = coverageOf({ modes, manifestModes: all, sessions: r.sessions, ...(options.contract ? { contract: options.contract } : {}) });
  // The findings about the whole game come first within their severity.
  const perMode = buildIssues(modes, targets, options.feel);
  const issues = (['error', 'warn', 'info'] as const).flatMap((s) => [...coverage.issues, ...perMode].filter((i) => i.severity === s));
  return {
    version: REPORT_VERSION,
    generator: '@artubeplate/core/analyze',
    title,
    betCredit: artifact.betCredit,
    settings: {
      seed: r.seed,
      k: r.k,
      sessions: r.sessions,
      bankroll: r.bankroll,
      sessionMinutes: r.minutes,
      timing: r.timing,
      reader: options.reader ? reader.name : `${reader.name} (scatter "${settings.scatter}", ${settings.trigger} start the feature)`,
      facts: [...reader.facts],
      tiers: r.tiers,
      dudThreshold: r.dudThreshold,
      minGroupBooks: r.minGroupBooks,
      feel: feelLimits(options.feel),
    },
    modes,
    issues,
    overview: buildOverview(modes, issues, core, coverage.items),
    manifestModes: all,
    limits: [...LIMITS],
  };
}
