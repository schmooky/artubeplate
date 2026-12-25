// The math analyzer on data where the right answer is known: a payout table you can work out by
// hand, a two-step game whose belief numbers fit on a napkin, a deliberately bad slot, and the
// showcase set (which is tiny: the analyzer must stay sober on it, never crash, never print NaN).
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  analyzeMath,
  artubeBookReader,
  defineBookReader,
  drySpell,
  hasIssueAtLeast,
  payoutMetrics,
  renderReportHtml,
  renderSummary,
  simulateSessions,
  tierEntropy,
  buildTable,
  beliefPass,
  CORE_IDS,
  COVERAGE_IDS,
  coverageComplete,
  DEFAULT_TIMING,
  overviewOf,
  type AnalysisReport,
  type ModeReport,
} from '../src/analyze';
import { runAnalyze } from '../src/cli/analyze';
import type { LoadedArtifact } from '../src/math/artifact';
import { loadArtifactDir, validateDir } from '../src/node';
import { artifact, loadBalancedMath as loadTemplateMath, onDisk, BALANCED_MATH as TEMPLATE_MATH, type ModeSpec } from './helpers';

const load = (modes: ModeSpec[], config?: unknown): Promise<LoadedArtifact> => loadArtifactDir(onDisk(artifact(modes, config === undefined ? {} : { config })));
const check = (m: ModeReport, id: string) => m.checks.find((c) => c.id === id)!;
const issue = (r: AnalysisReport, id: string, mode?: string) => r.issues.find((i) => i.id === id && (mode === undefined || i.mode === mode));

/** Every number in a report must be finite: JSON would turn a NaN into null and hide it. */
function badNumbers(value: unknown, path = 'report', out: string[] = []): string[] {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) out.push(path);
  } else if (value === undefined) out.push(`${path} (undefined)`);
  else if (Array.isArray(value)) value.forEach((v, i) => badNumbers(v, `${path}[${i}]`, out));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) badNumbers(v, `${path}.${k}`, out);
  return out;
}

/** Tags that open must close, in order. Returns the first problem, or null. */
function unbalanced(html: string): string | null {
  const stack: string[] = [];
  const voids = new Set(['meta', 'br', 'hr', 'img', 'input', 'link']);
  for (const m of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^<>]*?(\/?)>/g)) {
    const [, close, tag, self] = m as unknown as [string, string, string, string];
    if (self === '/' || voids.has(tag)) continue;
    if (close) {
      const open = stack.pop();
      if (open !== tag) return `</${tag}> closes <${open ?? 'nothing'}> at ${m.index}`;
    } else stack.push(tag);
  }
  return stack.length ? `unclosed <${stack.join('>, <')}>` : null;
}

// ── level 0 ─────────────────────────────────────────────────────────────────────────────

describe('level 0: the payout', () => {
  it('works out the 0× / 2× / 5× table with weights 7 / 2 / 1', () => {
    const p = payoutMetrics({ x: Float64Array.of(0, 2, 5), w: Float64Array.of(7, 2, 1), price: 1, declaredRtp: 0.9 });
    expect(p.rtp).toBeCloseTo(0.9, 12);
    expect(p.meanPayout).toBeCloseTo(0.9, 12);
    // E[X²] = (4 × 2 + 25 × 1) / 10 = 3.3; variance = 3.3 − 0.81.
    expect(p.variance).toBeCloseTo(2.49, 12);
    expect(p.volatility).toBeCloseTo(Math.sqrt(2.49), 12);
    expect(p.convergenceRounds).toBe(Math.ceil((1.96 * Math.sqrt(2.49) / 0.01) ** 2));
    expect(p.hitRate).toBeCloseTo(0.3, 12);
    expect(p.realWinRate).toBeCloseTo(0.3, 12);
    expect(p.ldwRate).toBe(0);
    expect(p.maxWin).toBe(5);
    expect(p.maxWinProbability).toBeCloseTo(0.1, 12);
    const tier = Object.fromEntries(p.tiers.map((t) => [t.label, t]));
    expect(tier['No win']!.rounds).toBeCloseTo(0.7, 12);
    expect(tier['2 to 5×']!.rounds).toBeCloseTo(0.2, 12);
    expect(tier['2 to 5×']!.rtp).toBeCloseTo(4 / 9, 12);
    expect(tier['5 to 20×']!.rtp).toBeCloseTo(5 / 9, 12);
    expect(p.tiers.reduce((s, t) => s + t.rounds, 0)).toBeCloseTo(1, 12);
    expect(p.tiers.reduce((s, t) => s + t.rtp, 0)).toBeCloseTo(1, 12);
    // Two paying tiers at 4/9 and 5/9.
    expect(p.tierEntropy).toBeCloseTo(-((4 / 9) * Math.log(4 / 9) + (5 / 9) * Math.log(5 / 9)) / Math.log(2), 12);
    // P(gap > k) = 0.7^(k+1): the median gap is 1 round, the 90th percentile 6.
    expect(p.drySpell).toMatchObject({ median: 1, p90: 6 });
  });

  it('measures real wins and disguised losses against the price of the round', () => {
    // A 2× round: 0, 1 (below the price), 2 (the price), 10.
    const p = payoutMetrics({ x: Float64Array.of(0, 1, 2, 10), w: Float64Array.of(5, 3, 1, 1), price: 2, declaredRtp: 0.75 });
    expect(p.rtp).toBeCloseTo(1.5 / 2, 12);
    expect(p.ldwRate).toBeCloseTo(0.3, 12);
    expect(p.ldwMoney).toBeCloseTo(3 / 15, 12);
    expect(p.realWinRate).toBeCloseTo(0.2, 12);
    expect(p.realWinRate + p.ldwRate).toBeCloseTo(p.hitRate, 12);
    expect(p.tail.find((t) => t.x === 10)!.share).toBe(0); // 10 stakes is 5× the price
  });

  it('gives the dry spell and the tier entropy of the series', () => {
    // Real-win rate 15%: 4 rounds for half of the gaps, 14 for 9 in 10.
    expect(drySpell(0.15)).toMatchObject({ median: 4, p90: 14 });
    expect(drySpell(0)).toEqual({ median: null, p90: null, p99: null, mean: null });
    expect(tierEntropy([0.5, 0.5])).toBeCloseTo(1, 12);
    expect(tierEntropy([0.9, 0.1])).toBeCloseTo(0.469, 3);
    expect(tierEntropy([1, 0, 0])).toBe(0);
    expect(tierEntropy([])).toBeNull();
  });

  it('reports the payout level alone when the books have no events, and says so', async () => {
    const art = await load([{ name: 'base', cost: 100, rows: [[0, 7, 0], [1, 2, 230], [2, 1, 500]] }]);
    const report = await analyzeMath(art, { sessions: 200 });
    const m = report.modes[0]!;
    expect(m.level).toBe(0);
    expect(m.payout.rtp).toBeCloseTo(0.96, 12);
    expect([m.events, m.belief, m.audit, m.sessions]).toEqual([null, null, null, null]);
    expect(m.notes.join(' ')).toMatch(/only the payout level/);
    // Without events most of the analysis is missing: a warning, and the coverage says what was skipped.
    expect(issue(report, 'no-events')?.severity).toBe('warn');
    const line = (id: string) => report.overview!.coverage.find((c) => c.id === id)!;
    expect(line('books').status).toBe('warn');
    expect(line('rtp').status).toBe('pass');
    expect(line('rtpRange')).toMatchObject({ status: 'pass', reason: 'base 96%: inside 95% to 98%, and within 0.1 points of the declared RTP.' });
    // The rows of the TRC that need the manifest and every book come from `math validate`: the library alone skips them.
    expect(line('featureBuy').status).toBe('skip');
    expect(line('rulesInputs').status).toBe('skip');
    // The headline numbers the payout cannot give say so instead of showing a guess.
    const core = Object.fromEntries(report.overview!.core.map((c) => [c.id, c.values[0]!]));
    expect(core['rtp']).toMatchObject({ text: '96%', status: 'pass' });
    expect(core['featureShare']!.status).toBe('skip');
    expect(core['triggerRate']!.status).toBe('skip');
    expect(check(m, 'T1').pass).toBe(true);
    expect(unbalanced(renderReportHtml(report))).toBeNull();
  });
});

// ── level 2 on a game small enough to do by hand ────────────────────────────────────────

// Step 1 shows a gate (A or B), step 2 pays.
//   A, pays 0, weight 3     A, pays 4, weight 1     B, pays 10, weight 1     B, pays 0, weight 1
// First belief 14/6. After the gate: A is worth 4/4 = 1, B is worth 10/2 = 5.
const GATE_ROWS: Array<[number, number, number]> = [[0, 3, 0], [1, 1, 400], [2, 1, 1000], [3, 1, 0]];
const GATE_BOOKS = ['A', 'A', 'B', 'B'].map((gate, id) => JSON.stringify({ id, gate }));
const gateReader = defineBookReader({
  name: 'gate game',
  facts: ['the gate'],
  steps: (book, info) => [
    { label: 'Gate', key: (book as { gate: string }).gate, paid: 0 },
    { label: 'Result', key: 'end', paid: info.payout },
  ],
  roundFacts: () => ({ feature: false }),
});

describe('level 2: belief', () => {
  let m: ModeReport;
  let art: LoadedArtifact;
  beforeAll(async () => {
    // A round costs 3 stakes, so the RTP is a legal 77.78%; belief is in stakes and does not see the price.
    art = await load([{ name: 'base', cost: 300, rows: GATE_ROWS, books: GATE_BOOKS }]);
    m = (await analyzeMath(art, { reader: gateReader, sessions: 0 })).modes[0]!;
  });

  it('gives travel, letdown and delight of the two-step game', () => {
    const b = m.belief!;
    expect(b.startValue).toBeCloseTo(14 / 6, 12);
    // Travel: 3 × (4/3 + 1), 4/3 + 3, 8/3 + 5, 8/3 + 5, over a weight of 6.
    expect(b.travel).toBeCloseTo((3 * (7 / 3) + 13 / 3 + 23 / 3 + 23 / 3) / 6, 12);
    // Letdown: the three A-losers fall from 14/6 to 0, the B-loser from 5 to 0.
    expect(b.letdown).toBeCloseTo((3 * (14 / 6) + 5) / 6, 12);
    // Delight: 4 − 14/6 (the start value is the highest belief before the end), and 10 − 5.
    expect(b.delight).toBeCloseTo((4 - 14 / 6 + 5) / 6, 12);
    expect(b.goodNews).toBeCloseTo(b.travel / 2, 12);
    expect(b.badNews).toBeCloseTo(b.travel / 2, 12);
    expect(b.groups).toBe(3); // A, B and the end
    expect(b.oneStepRounds).toBe(0);
    expect(b.tingle).toBeNull(); // no tease in this game
  });

  it('releases the variance of the payout step by step (Law 2)', () => {
    const b = m.belief!;
    expect(m.payout.variance).toBeCloseTo(116 / 6 - (14 / 6) ** 2, 12);
    expect(b.released).toBeCloseTo(m.payout.variance, 10);
    const gate = b.steps.find((s) => s.step === 'Gate')!;
    const result = b.steps.find((s) => s.step === 'Result')!;
    // The gate: 4 rounds move by −4/3, 2 rounds by +8/3.
    expect(gate.variance).toBeCloseTo((4 * (4 / 3) ** 2 + 2 * (8 / 3) ** 2) / 6, 12);
    expect(gate.meanNews).toBeCloseTo(0, 12);
    expect(result.meanNews).toBeCloseTo(0, 12);
    expect(gate.share + result.share).toBeCloseTo(1, 12);
  });

  it('prints each law as a test with its residual', () => {
    for (const id of ['T2', 'T3', 'T4', 'L13', 'L7', 'L8', 'L12']) expect(check(m, id).pass, id).toBe(true);
    expect(Math.abs(check(m, 'T2').residual!)).toBeLessThan(1e-12);
    expect(Math.abs(check(m, 'T3').residual!)).toBeLessThan(1e-10);
    expect(check(m, 'T3').failureMeans).toMatch(/group of books is too small/);
  });

  it('fails Law 2 when a later key forgets a fact', async () => {
    // The same game with a pause between the gate and the result. A key for the pause that
    // forgets the gate pools the A-rounds with the B-rounds: belief goes from 14/6 to V(gate), back
    // to 14/6, then to the payout, and the round releases more than its variance.
    const read = (remembers: boolean) =>
      defineBookReader({
        steps: (book, info) => {
          const gate = (book as { gate: string }).gate;
          return [
            { label: 'Gate', key: gate, paid: 0 },
            { label: 'Pause', key: remembers ? `pause|${gate}` : 'pause', paid: 0 },
            { label: 'Result', key: 'end', paid: info.payout },
          ];
        },
        roundFacts: () => ({ feature: false }),
      });
    const good = (await analyzeMath(art, { reader: read(true), sessions: 0 })).modes[0]!;
    const bad = await analyzeMath(art, { reader: read(false), sessions: 0 });
    const m2 = bad.modes[0]!;
    expect(check(good, 'T3').pass).toBe(true);
    expect(good.belief!.travel).toBeCloseTo(m.belief!.travel, 12); // a step with no news adds no travel
    expect(good.belief!.steps.find((s) => s.step === 'Pause')!.variance).toBeCloseTo(0, 12);
    // The gate's variance is released, taken back at the pause, and released again at the end.
    const gateVariance = (4 * (4 / 3) ** 2 + 2 * (8 / 3) ** 2) / 6;
    expect(m2.belief!.released).toBeCloseTo(m2.payout.variance + 2 * gateVariance, 10);
    expect(check(m2, 'T3').pass).toBe(false);
    expect(issue(bad, 'law-2')).toMatchObject({ severity: 'warn' });
    expect(issue(bad, 'law-2')!.knob).toMatch(/missing fact/);
    // One thing to fix, whatever the number of laws that fail, and the coverage line of trust warns.
    expect(bad.overview!.fixes.filter((f) => f.id === 'thin-data')).toHaveLength(1);
    expect(bad.overview!.coverage.find((c) => c.id === 'trust')!.status).toBe('warn');
    // Law 3 and "good news = bad news" are identities of the record: they hold for any key.
    expect(check(m2, 'T4').pass).toBe(true);
    expect(check(m2, 'L13').pass).toBe(true);
  });

  it('keeps one row of numbers for each book and no parsed book', async () => {
    const mode = art.modes.get('base')!;
    await mode.books.load();
    const t = await buildTable(mode, art.betCredit, gateReader, { timing: DEFAULT_TIMING });
    expect([t.n, t.readable, t.states, t.labels]).toEqual([4, 4, 3, ['Gate', 'Result']]);
    expect(Array.from(t.stepStart)).toEqual([0, 2, 4, 6, 8]);
    const { rows } = beliefPass(t, { minGroupBooks: 1, newsEpsilon: 1e-9, law1: 0.02, law2: 0.05, variance: 0, rtp: 1, effectiveBooks: 4 });
    expect(Array.from(rows.travel)).toEqual([7 / 3, 13 / 3, 23 / 3, 23 / 3].map((v) => expect.closeTo(v, 12)));
    expect(Array.from(rows.newsSteps)).toEqual([2, 2, 2, 2]);
    // Largest fall from the highest belief: A-loser 14/6 to 0, A-winner 14/6 to 1, B-loser 5 to 0.
    expect(Array.from(rows.maxFall)).toEqual([14 / 6, 14 / 6 - 1, 0, 5].map((v) => expect.closeTo(v, 12)));
  });
});

// ── a deliberately bad slot, in the artubeplate event contract ──────────────────────────

const SLOT_CONFIG = {
  schema: 'artubeplate/slot@1',
  title: 'Bad Luck Slot',
  board: { reels: 5, rows: 3 },
  symbols: [{ id: 'A' }, { id: 'S', kind: 'scatter' }],
  scatter: { symbol: 'S', freeSpins: { 3: 5 } },
  maxWin: 50,
};
const board = (scatters: number[], id = 'S'): string[][] => Array.from({ length: 5 }, (_v, r) => ['A', 'A', scatters.includes(r) ? id : 'A']);
const spin = (id: number, x: number, scatters: number[], scatterId = 'S'): string =>
  JSON.stringify({
    id,
    payoutMultiplier: Math.round(x * 100),
    events: [{ type: 'reveal', board: board(scatters, scatterId), gameType: 'base' }, ...(x > 0 ? [{ type: 'winInfo', totalWin: x, wins: [] }] : []), { type: 'finalWin', amount: x }],
  });
const feature = (id: number, wins: number[], start = 'featureStart'): string =>
  JSON.stringify({
    id,
    payoutMultiplier: Math.round(wins.reduce((s, v) => s + v, 0) * 100),
    events: [
      { type: 'reveal', board: board([0, 1, 4]), gameType: 'base' },
      { type: start, totalSpins: wins.length },
      ...wins.flatMap((win, i) => [{ type: 'reveal', board: board([]), gameType: 'free' }, ...(win > 0 ? [{ type: 'winInfo', totalWin: win, wins: [] }] : []), { type: 'updateFreeSpin', current: i + 1, total: wins.length }]),
      { type: 'freeSpinEnd' },
      { type: 'finalWin', amount: wins.reduce((s, v) => s + v, 0) },
    ],
  });

// id, weight, credits: a dead spin, a win below the stake, a blank tease, a tease that pays half a
// stake, a feature of 30×, and a feature of 80× (the config caps a round at 50×).
const BAD_ROWS: Array<[number, number, number]> = [[0, 500, 0], [1, 300, 20], [2, 150, 0], [3, 30, 50], [4, 15, 3000], [5, 5, 8000]];
const BAD_BOOKS = [spin(0, 0, []), spin(1, 0.2, []), spin(2, 0, [0, 1]), spin(3, 0.5, [0, 1]), feature(4, [0, 5, 0, 10, 15]), feature(5, [0, 0, 20, 0, 60])];

describe('findings on a bad table', () => {
  let report: AnalysisReport;
  let m: ModeReport;
  beforeAll(async () => {
    report = await analyzeMath(await load([{ name: 'base', cost: 100, rtp: 96, rows: BAD_ROWS, books: BAD_BOOKS }], SLOT_CONFIG), { sessions: 400 });
    m = report.modes[0]!;
  });

  it('reads the events: trigger, teases and the feature', () => {
    const e = m.events!;
    expect(m.level).toBe(3);
    expect(e.unreadableBooks).toBe(0);
    expect(e.unexplainedBooks).toBe(0);
    expect(e.triggerRate).toBeCloseTo(0.02, 12);
    expect(e.meanFeatureWin).toBeCloseTo((30 * 15 + 80 * 5) / 20, 12);
    expect(e.featureShare).toBeCloseTo(0.85 / 0.925, 12);
    expect(e.baseRtp + e.triggerRate * e.meanFeatureWin!).toBeCloseTo(m.payout.rtp, 12);
    // Two scatters on reels 1 and 2 of 5: the tease is on while reels 3, 4 and 5 are still to stop.
    expect(e.teaseRate).toBeCloseTo(0.2, 12);
    expect(e.conversion).toBeCloseTo(0.1, 12);
    expect(e.blankTeaseRate).toBeCloseTo(0.18, 12);
    expect(e.teaseProduct).toBeCloseTo(e.triggerRate, 12);
    expect(e.meanTeaseReels).toBeCloseTo(3, 12);
    expect(e.teaseMoments.map((t) => t.step)).toEqual(['Reel 2', 'Reel 3', 'Reel 4']);
    expect(e.teaseMoments[2]!.chance).toBeCloseTo(0.1, 12);
    expect(e.teaseMoments[2]!.uncertainty).toBeCloseTo(4 * 0.1 * 0.9, 12);
    expect(e.meanFreeSpins).toBe(5);
    // The money of the 30× feature comes at free spins 2, 4 and 5 of 5.
    expect(e.payoutCentroid).toBeGreaterThan(0.8);
    // A round: 2.5 s; a feature adds 6 s and 2.5 s for each free spin.
    expect(e.meanSeconds).toBeCloseTo(2.5 + 0.02 * (6 + 5 * 2.5), 12);
  });

  it('flags what is wrong, each finding with its knob', () => {
    expect(issue(report, 'rtp-declared')).toMatchObject({ severity: 'error', mode: 'base', metric: 'rtp' });
    expect(issue(report, 'rtp-declared')!.value).toBeCloseTo(0.925, 12);
    expect(issue(report, 'payout-above-cap')).toMatchObject({ severity: 'error', value: 80 });
    // A headline number outside its range is a finding: 33% of the rounds win below the price, 2% win it back.
    expect(issue(report, 'real-wins-rare')).toMatchObject({ severity: 'warn', metric: 'realWinRate' });
    expect(issue(report, 'real-wins-rare')!.value).toBeCloseTo(0.02, 12);
    expect(issue(report, 'real-wins-rare')!.message).toMatch(/^Real win rate is 2%\. Below 10%\. 33% of the /);
    expect(m.payout.ldwRate).toBeCloseTo(0.33, 12);
    expect(m.events!.blankTeaseRate).toBeCloseTo(0.18, 12);
    expect(issue(report, 'feature-heavy')).toMatchObject({ severity: 'warn', metric: 'featureShare' });
    // A number nobody acts on is measured and shown in the details, and is no finding.
    for (const gone of ['ldw', 'blank-teases', 'dry-spell', 'tease-budget', 'tail-share', 'refund']) expect(issue(report, gone), gone).toBeUndefined();
    // Tingle below 1 together with blank teases: the series' "teases annoy the player".
    expect(issue(report, 'tingle')).toMatchObject({ severity: 'warn' });
    expect(m.belief!.tingle).toBeLessThan(1);
    expect(issue(report, 'small-set')).toBeDefined();
    for (const i of report.issues) {
      expect(i.knob.length, i.id).toBeGreaterThan(10);
      expect(i.message.length, i.id).toBeGreaterThan(10);
      expect(['error', 'warn', 'info']).toContain(i.severity);
    }
    // Errors come first.
    expect(report.issues[0]!.severity).toBe('error');
    expect(hasIssueAtLeast(report, 'error')).toBe(true);
    expect(check(m, 'T1').pass).toBe(false);
  });

  it('gives the verdict, the fixes in the order to work in, and the coverage', () => {
    const o = report.overview!;
    expect(o.verdict).toMatchObject({ status: 'fail', title: 'Not sound' });
    expect(o.verdict.summary).toMatch(/^The math or the data is wrong: 3 errors to correct before anything else\./);
    expect(o.verdict.profile).toHaveLength(1);
    // Errors first, then the data that cannot be trusted, then the headline numbers in their order.
    // The weights pay 92.5%: outside Artube's 95% to 98% (TRC row 68), and not what the manifest declares.
    expect(o.fixes.map((f) => f.id).slice(0, 5)).toEqual(['rtp-range', 'rtp-declared', 'payout-above-cap', 'thin-data', 'feature-thin']);
    expect(o.fixes[0]).toMatchObject({ severity: 'error', modes: ['base'] });
    expect(o.fixes[0]!.wrong).toMatch(/The weights pay 92\.5%, below Artube's 95% to 98% \(declared: 96%\)/);
    const order = o.fixes.map((f) => f.id);
    expect(order.indexOf('feature-heavy')).toBeLessThan(order.indexOf('real-wins-rare'));
    expect(order.indexOf('real-wins-rare')).toBeLessThan(order.indexOf('tingle'));
    for (const f of o.fixes) {
      expect(f.wrong.length, f.id).toBeGreaterThan(10);
      expect(f.change.length, f.id).toBeGreaterThan(10);
    }
    const line = Object.fromEntries(o.coverage.map((c) => [c.id, c]));
    expect(Object.keys(line)).toEqual([...COVERAGE_IDS]);
    expect(line['rtp']).toMatchObject({ status: 'fail' });
    expect(line['rtp']!.reason).toMatch(/92\.5000%.*declares 96%/);
    expect(line['rtpRange']).toMatchObject({ status: 'fail' });
    expect(line['rtpRange']!.reason).toMatch(/^base: The weights pay 92\.5%, below Artube's 95% to 98%/);
    expect(line['maxWin']).toMatchObject({ status: 'fail' });
    expect(line['maxWin']!.reason).toMatch(/1 book of "base" pays more than the cap of 50×/);
    expect(line['books']!.status).toBe('pass');
    expect(line['features']!.status).toBe('warn'); // the feature is in 2 books
    expect(line['trust']!.status).toBe('warn');
    expect(line['price']!.status).toBe('skip'); // one mode: no price to compare
    expect(line['contract']!.status).toBe('skip'); // the library does not validate: the command does
    expect(coverageComplete(o.coverage)).toBe(false);
    // The headline numbers that are off name the finding they raise.
    const core = Object.fromEntries(o.core.map((c) => [c.id, c.values[0]!]));
    expect(core['rtp']).toMatchObject({ status: 'fail', finding: 'rtp-range', text: '92.5%' });
    expect(core['maxWin']).toMatchObject({ status: 'fail', finding: 'payout-above-cap' });
    expect(core['hitRate']).toMatchObject({ status: 'pass', text: '35%' });
    expect(core['triggerRate']).toMatchObject({ status: 'warn', text: '1 in 50' });
  });

  it('audits the rounds: shares add up, rules name their clusters, the far book is listed', () => {
    const a = m.audit!;
    // 6 books: at most one cluster for each 5 books.
    expect(a.requestedK).toBe(10);
    expect(a.k).toBe(1);
    expect(m.notes.join(' ')).toMatch(/limited to 1/);
    for (const share of ['rounds', 'time', 'money', 'news'] as const) expect(a.clusters.reduce((s, c) => s + c[share], 0)).toBeCloseTo(1, 12);
    const rule = Object.fromEntries(a.rules.map((r) => [r.id, r]));
    expect(rule['ldw']!.books).toBe(2);
    expect(rule['ldw']!.rounds).toBeCloseTo(0.33, 12);
    expect(rule['blank-tease']!.books).toBe(2);
    expect(rule['above-cap']!.books).toBe(1);
    expect(rule['dud-feature']!.books).toBe(0);
    expect(rule['unexplained-payout']!.books).toBe(0);
    expect(rule['ldw']!.clusters[0]!.share).toBeCloseTo(1, 12);
    expect(a.far.count).toBe(1);
    expect(a.far.books[0]!.rules).toContain('above-cap');
    expect(check(m, 'T6').pass).toBe(true);
  });

  it('takes a target as a limit, for all modes or for one', async () => {
    const art = await load([{ name: 'base', cost: 100, rtp: 96, rows: BAD_ROWS, books: BAD_BOOKS }], SLOT_CONFIG);
    const r = await analyzeMath(art, { sessions: 0, targets: { ldwRate: { max: 0.2 }, 'base.triggerRate': { min: 0.05 }, 'other.rtp': { min: 2 }, hitRate: { min: 0.1 } } });
    expect(issue(r, 'target-ldwRate')).toMatchObject({ severity: 'warn', metric: 'ldwRate' });
    expect(issue(r, 'target-triggerRate')?.message).toMatch(/below your target/);
    expect(issue(r, 'target-rtp')).toBeUndefined();
    expect(issue(r, 'target-hitRate')).toBeUndefined();
  });

  it('says when events do not add up, and counts an unreadable book as a round with one step', async () => {
    const books = [...BAD_BOOKS];
    books[1] = spin(1, 0.7, []).replace('"payoutMultiplier":70', '"payoutMultiplier":20'); // events say 0.7, the row pays 0.2
    books[0] = JSON.stringify({ id: 0, payoutMultiplier: 0, events: [{ type: 'somethingElse' }] });
    const r = await analyzeMath(await load([{ name: 'base', cost: 100, rtp: 92.5, rows: BAD_ROWS, books }], SLOT_CONFIG), { sessions: 0 });
    expect(issue(r, 'unexplained-payout')).toMatchObject({ severity: 'warn', value: 1 });
    expect(issue(r, 'unreadable-books')).toMatchObject({ severity: 'warn', value: 1 });
    expect(r.modes[0]!.audit!.rules.find((x) => x.id === 'unexplained-payout')!.books).toBe(1);
    expect(issue(r, 'rtp-declared')).toBeUndefined();
  });
});

// ── the reader seam ─────────────────────────────────────────────────────────────────────

describe('the book reader', () => {
  const info = { mode: 'base', row: 0, payout: 0, price: 1 };

  it('makes reel stops from the board and marks the tease', () => {
    const r = artubeBookReader(SLOT_CONFIG).read(JSON.parse(spin(0, 0, [1, 2])), info)!;
    expect(r.steps.map((s) => s.label)).toEqual(['Reel 1', 'Reel 2', 'Reel 3', 'Reel 4', 'Reel 5', 'Result']);
    expect(r.steps.map((s) => s.key)).toEqual(['R1|0', 'R2|1', 'R3|2', 'R4|2', 'R5|2', 'B|end']);
    expect(r.steps.map((s) => !!s.tease)).toEqual([false, false, true, true, false, false]);
    expect(r.facts.feature).toBe(false);
  });

  it('follows the feature: spins that remain, the money so far outside the key', () => {
    const r = artubeBookReader(SLOT_CONFIG).read(JSON.parse(feature(4, [0, 5, 0, 10, 15])), { ...info, payout: 30 })!;
    expect(r.steps.slice(5).map((s) => [s.label, s.key, s.paid])).toEqual([
      ['Result', 'F|5|start', 0],
      ['Free spin 1', 'F|4|', 0],
      ['Free spin 2', 'F|3|', 5],
      ['Free spin 3', 'F|2|', 5],
      ['Free spin 4', 'F|1|', 15],
      ['Free spin 5', 'F|0|', 30],
    ]);
    expect(r.facts).toMatchObject({ feature: true, featureWin: 30, freeSpins: 5, awardedSpins: 5, retriggers: 0 });
  });

  it('takes the scatter id and the start event of another game', () => {
    const other = JSON.parse(spin(0, 0, [0, 1], 'BONUS'));
    expect(artubeBookReader(SLOT_CONFIG).read(other, info)!.steps.some((s) => s.tease)).toBe(false);
    expect(artubeBookReader(SLOT_CONFIG, { scatter: 'BONUS' }).read(other, info)!.steps.some((s) => s.tease)).toBe(true);
    // Only two reels can show the scatter: with both stopped, nothing is left to wait for.
    expect(artubeBookReader(SLOT_CONFIG, { scatter: 'BONUS', scatterReels: [0, 1] }).read(other, info)!.steps.some((s) => s.tease)).toBe(false);
    const started = artubeBookReader(SLOT_CONFIG, { featureEvent: 'bonusBegins' }).read(JSON.parse(feature(4, [1, 2], 'bonusBegins')), { ...info, payout: 3 })!;
    expect(started.facts).toMatchObject({ feature: true, awardedSpins: 2, featureWin: 3 });
    expect(started.steps[5]!.key).toBe('F|2|start');
  });

  it('returns null for a book with no reveal', () => {
    expect(artubeBookReader().read({ id: 1, events: [] }, info)).toBeNull();
    expect(artubeBookReader().read({ id: 1 }, info)).toBeNull();
  });
});

// ── sessions ────────────────────────────────────────────────────────────────────────────

describe('sessions', () => {
  it('are the same for a seed and differ for another', async () => {
    const art = await load([{ name: 'base', cost: 100, rtp: 92.5, rows: BAD_ROWS, books: BAD_BOOKS }], SLOT_CONFIG);
    const a = await analyzeMath(art, { sessions: 500, seed: 7 });
    const b = await analyzeMath(art, { sessions: 500, seed: 7 });
    const c = await analyzeMath(art, { sessions: 500, seed: 8 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a.modes[0]!.sessions)).not.toBe(JSON.stringify(c.modes[0]!.sessions));
    // The payout, the events and belief are exact for the table: no seed touches them.
    expect(c.modes[0]!.payout).toEqual(a.modes[0]!.payout);
    expect(c.modes[0]!.belief).toEqual(a.modes[0]!.belief);
  });

  it('follow the five rules of the model', async () => {
    const art = await load([{ name: 'base', cost: 100, rtp: 92.5, rows: BAD_ROWS, books: BAD_BOOKS }], SLOT_CONFIG);
    const mode = art.modes.get('base')!;
    await mode.books.load();
    const t = await buildTable(mode, art.betCredit, artubeBookReader(SLOT_CONFIG), { timing: DEFAULT_TIMING });
    const { rows } = beliefPass(t, { minGroupBooks: 1, newsEpsilon: 1e-9, law1: 0.02, law2: 0.05, variance: 0, rtp: 0.925, effectiveBooks: 6 });
    const run = simulateSessions(t, rows, { sessions: 300, seed: 3, bankroll: 20, minutes: 10 });
    for (let s = 0; s < run.n; s++) {
      // Stops when the bankroll cannot pay a round, or after the clock (plus the round in play).
      expect(run.seconds[s]!).toBeLessThanOrEqual(600 + run.longestRound);
      if (run.bust[s]) expect(20 + run.net[s]!).toBeLessThan(1);
      else expect(run.seconds[s]!).toBeGreaterThanOrEqual(600);
      expect(run.rounds[s]!).toBeGreaterThanOrEqual(20); // 20 stakes pay at least 20 rounds
      expect(run.feel[s * 12]!).toBeCloseTo(run.seconds[s]! / 60, 12);
      expect(run.feel[s * 12 + 1]!).toBeCloseTo(run.net[s]!, 12);
    }
  });

  it('pay the price of a session (Wald), within the error they print', async () => {
    const art = await load([{ name: 'base', cost: 100, rtp: 92.5, rows: BAD_ROWS, books: BAD_BOOKS }], SLOT_CONFIG);
    const m = (await analyzeMath(art, { sessions: 4000, seed: 2 })).modes[0]!;
    const t5 = check(m, 'T5');
    expect(t5.pass).toBe(true);
    expect(t5.error).toBeGreaterThan(0);
    expect(Math.abs(t5.residual!)).toBeLessThanOrEqual(3 * t5.error! + 1e-9);
    expect(check(m, 'L32').pass).toBe(true);
    expect(check(m, 'L34').pass).toBe(true);
    const s = m.sessions!;
    expect(s.survival[0]).toBe(1);
    expect(s.survival.length).toBe(31);
    for (let i = 1; i < s.survival.length; i++) expect(s.survival[i]!).toBeLessThanOrEqual(s.survival[i - 1]!);
    expect(s.survival[30]).toBeCloseTo(s.lasting, 12);
    expect(s.feel.map((f) => f.name)).toHaveLength(12);
    if (s.archetypes) {
      expect(s.archetypes.list.reduce((sum, a) => sum + a.share, 0)).toBeCloseTo(1, 12);
      expect(s.archetypes.k).toBeGreaterThanOrEqual(2);
      // The rule of the series: the largest k within 0.01 of the best silhouette.
      const best = Math.max(...s.archetypes.byK.map((r) => r.silhouette ?? -1));
      const allowed = s.archetypes.byK.filter((r) => (r.silhouette ?? -1) >= best - 0.01).map((r) => r.k);
      expect(s.archetypes.k).toBe(Math.max(...allowed));
    }
  });
});

// ── the report, the showcase, a baseline ────────────────────────────────────────────────

describe('the report', () => {
  let showcase: LoadedArtifact;
  let report: AnalysisReport;
  beforeAll(async () => {
    showcase = await loadTemplateMath();
    report = await analyzeMath(showcase, { sessions: 3000 });
  }, 60_000);

  it('analyzes the showcase set without a NaN anywhere', () => {
    expect(report.version).toBe(3);
    expect(report.title).toBe('Whisker Pharaoh');
    expect(report.modes.map((m) => m.name).sort()).toEqual(['base', 'buyfs', 'luckybet']);
    expect(badNumbers(report)).toEqual([]);
    expect(JSON.parse(JSON.stringify(report))).toEqual(report); // plain JSON data
    for (const m of report.modes) {
      expect(m.level, m.name).toBe(3);
      expect(m.payout.rtp, m.name).toBeCloseTo(0.962, 4);
      expect(check(m, 'T1').pass, m.name).toBe(true);
      expect(m.events!.unexplainedBooks, m.name).toBe(0);
      for (const id of ['T4', 'T6', 'L7', 'L8', 'L12', 'L13', 'L38', 'L39']) expect(check(m, id).pass, `${m.name} ${id}`).toBe(true);
      const a = m.audit!;
      expect(a.k, m.name).toBeGreaterThan(1);
      expect(a.k, m.name).toBeLessThanOrEqual(10);
      for (const share of ['rounds', 'time', 'money', 'news'] as const) expect(a.clusters.reduce((s, c) => s + c[share], 0)).toBeCloseTo(1, 9);
      expect(new Set(a.clusters.map((c) => c.name)).size, m.name).toBe(a.clusters.length);
      // Lloyd does not reach a much smaller J.
      expect(a.J).toBeLessThanOrEqual(1.1 * a.lloydJ!);
    }
    const base = report.modes.find((m) => m.name === 'base')!;
    expect(base.events!.triggerRate).toBeGreaterThan(0.003);
    expect(base.events!.triggerRate).toBeLessThan(0.02);
    // The rare rounds keep centres of their own.
    expect(check(base, 'T7').pass).toBe(true);
    expect(base.audit!.clusters.some((c) => c.featureRounds > 0.5)).toBe(true);
    expect(base.sessions!.archetypes).not.toBeNull();
    // A small set: the analyzer says so instead of trusting its belief groups.
    expect(issue(report, 'small-set', 'base')).toBeDefined();
    // A bought feature is no tease, and 100 stakes buy one round of it: no archetypes there.
    const buy = report.modes.find((m) => m.name === 'buyfs')!;
    expect(buy.events!.teaseRate).toBe(0);
    expect(buy.sessions!.archetypes).toBeNull();
    expect(buy.notes.join(' ')).toMatch(/archetypes are not calculated/);
  });

  it('renders one self-contained HTML page', () => {
    const html = renderReportHtml(report);
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(unbalanced(html)).toBeNull();
    expect(html).not.toMatch(/NaN|undefined|Infinity|\[object|>null</);
    // No request leaves the page: no link, no image, no font, no url(). One inline script, no src.
    expect(html).not.toMatch(/<link|<img|<iframe|@import|url\(|https?:\/\//i);
    expect(html.match(/<script\b[^>]*>/gi)).toEqual(['<script>']);
    expect(html).toContain('name="viewport"');
    expect(html).toContain('<svg');
    for (const heading of ['Verdict', 'What to fix', 'Headline numbers', 'Coverage', 'Details', 'Where does the RTP come from?', 'Which win sizes pay the RTP?', 'How long does the bankroll last?', 'What these numbers do not measure']) expect(html, heading).toContain(heading);
    // Text from the data is escaped.
    const hostile = structuredClone(report);
    hostile.title = '<script>alert(1)</script>';
    hostile.modes[0]!.name = 'a"b<c';
    const out = renderReportHtml(hostile);
    expect(out).not.toContain('<script>alert(1)</script>');
    expect(out).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(unbalanced(out)).toBeNull();
  });

  // What a newcomer gets from one command on the showcase math: every headline number with its
  // explanation, and a coverage checklist with every line filled in.
  it('shows every headline number with its explanation, and a complete coverage checklist', async () => {
    // The command itself, as a newcomer runs it: it validates the folder, then analyses it.
    const out = mkdtempSync(join(tmpdir(), 'artubeplate-analysis-'));
    const same = (x: string): string => x;
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    let text = '';
    try {
      expect(await runAnalyze({ dir: TEMPLATE_MATH, out, sessions: '3000', paint: { bold: same, dim: same, red: same, yellow: same, green: same, cyan: same } })).toBe(0);
      text = String(log.mock.calls[0]![0]);
    } finally {
      log.mockRestore();
    }
    const full = JSON.parse(readFileSync(join(out, 'report.json'), 'utf8')) as AnalysisReport;
    const html = readFileSync(join(out, 'report.html'), 'utf8');
    expect((await validateDir(TEMPLATE_MATH)).ok).toBe(true);
    const o = full.overview!;
    const modes = full.modes.map((m) => m.name);

    // The headline numbers: the whole set, in order, a value for every mode.
    expect(o.core.map((c) => c.id)).toEqual([...CORE_IDS]);
    expect(o.core.length).toBeGreaterThanOrEqual(6);
    expect(o.core.length).toBeLessThanOrEqual(10);
    for (const n of o.core) {
      expect(n.values.map((v) => v.mode), n.id).toEqual(modes);
      for (const v of n.values) {
        expect(v.text.length, `${n.id} ${v.mode}`).toBeGreaterThan(0);
        expect(['pass', 'warn', 'fail', 'skip'], `${n.id} ${v.mode}`).toContain(v.status);
        // A value that is off, or not judged, says why in its own line.
        if (v.status !== 'pass') expect(v.note.length, `${n.id} ${v.mode}`).toBeGreaterThan(10);
      }
      // The explanation: the question, what it means, what is healthy and why, what the player
      // feels when it is off, the lever that moves it. Each is a sentence, not a word.
      expect(n.question, n.id).toMatch(/\?$/);
      for (const part of [n.means, n.healthy, n.feels, n.lever]) {
        expect(part.length, n.id).toBeGreaterThan(40);
        expect(part, n.id).toMatch(/\.$/);
        expect(part, n.id).not.toMatch(/[—–\u00b7\u2022]/);
      }
      expect(n.range.length, n.id).toBeGreaterThan(3);
    }
    // The showcase is in the base game what the numbers say: 96.2% and a feature 1 in 113 rounds.
    const value = (id: string, mode: string) => o.core.find((c) => c.id === id)!.values.find((v) => v.mode === mode)!;
    expect(value('rtp', 'base')).toMatchObject({ text: '96.2%', status: 'pass' });
    expect(value('triggerRate', 'base')).toMatchObject({ text: '1 in 113', status: 'pass' });
    expect(value('volatility', 'base')).toMatchObject({ text: '10.2 (High)', status: 'pass' });
    // The ante starts the feature more often than the base game, and a book pays the max win.
    expect(value('triggerRate', 'luckybet')).toMatchObject({ text: '1 in 83.7', status: 'pass' });
    expect(value('maxWin', 'buyfs').text).toMatch(/^5,000× at 1 in 222k$/);
    expect(value('triggerRate', 'buyfs').text).toBe('every round');

    // The coverage: every line is there and filled in, none skipped, each with its reason.
    expect(o.coverage.map((c) => c.id)).toEqual([...COVERAGE_IDS]);
    for (const c of o.coverage) {
      expect(['pass', 'warn', 'fail'], c.id).toContain(c.status);
      expect(c.label.length, c.id).toBeGreaterThan(8);
      expect(c.reason.length, c.id).toBeGreaterThan(20);
    }
    const line = Object.fromEntries(o.coverage.map((c) => [c.id, c]));
    expect(line['modes']).toMatchObject({ status: 'pass' });
    expect(line['modes']!.reason).toMatch(/All 3 modes of the manifest/);
    expect(line['rtp']!.status).toBe('pass');
    expect(line['books']!.status).toBe('pass');
    expect(line['features']!.status).toBe('pass');
    expect(line['sessions']!.status).toBe('pass');
    expect(line['selfCheck']!.status).toBe('pass');
    // The showcase passes the Hub's checks with no warning, a book pays the cap, and the ante is worth its price.
    expect(line['contract']!.status).toBe('pass');
    expect(line['maxWin']).toMatchObject({ status: 'pass' });
    expect(line['maxWin']!.reason).toMatch(/The cap of 5,000× is paid by 1 book of buyfs \(1 in 222,414 rounds\)\. No book pays more\./);
    expect(line['price']).toMatchObject({ status: 'pass' });
    expect(line['price']!.reason).toMatch(/one feature costs 104\.6 bets in luckybet against 112\.7 in base/);
    // What it does not pass, it says: 7,966 books are a sketch of the step by step numbers. Every other line passes.
    expect(line['trust']!.status).toBe('warn');
    expect(line['trust']!.reason).toMatch(/base has 3,479 books, buyfs has 987 books, luckybet has 3,500 books/);
    expect(o.coverage.filter((c) => c.status !== 'pass').map((c) => c.id)).toEqual(['trust']);
    expect(coverageComplete(o.coverage)).toBe(false);
    expect(o.verdict).toMatchObject({ status: 'warn', title: 'Valid, needs work' });
    expect(o.verdict.profile.map((p) => p.mode)).toEqual(modes);

    // The page shows all of it: each number with its four lines, each coverage line with its reason.
    for (const n of o.core) {
      const card = new RegExp(`<article class="num [a-z]+" id="n-${n.id}"[^>]*>([\\s\\S]*?)</article>`).exec(html)?.[1] ?? '';
      expect(card, n.id).toContain(`<h3>${n.label}</h3>`);
      for (const v of n.values) expect(card, `${n.id} ${v.mode}`).toContain(`${v.text}`);
      for (const [name, text] of [['Means', n.means], ['Healthy', n.healthy], ['When off', n.feels], ['Lever', n.lever]] as const) expect(card, `${n.id} ${name}`).toContain(`<dt>${name}</dt><dd>${text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</dd>`);
    }
    for (const c of o.coverage) expect(html, c.id).toContain(`data-coverage="${c.id}" data-status="${c.status}"`);
    // And so does the terminal: one row for each number, the coverage lines that do not pass.
    for (const n of o.core) expect(text, n.id).toContain(`  ${n.label} `);
    for (const c of o.coverage) expect(text.includes(c.label), c.id).toBe(c.status !== 'pass');
  }, 60_000);

  it('prints a summary that fits one screen: verdict, fixes, headline numbers, coverage', () => {
    const text = renderSummary(report);
    expect(text).toMatch(/^Math analysis: Whisker Pharaoh \(3 modes, 7,966 books, seed 1, 3,000 sessions\)/);
    expect(text).not.toMatch(/NaN|undefined|null|Infinity/);
    expect(text).not.toMatch(/[—–\u00b7\u2022]/);
    const lines = text.split('\n');
    expect(lines.length).toBeLessThanOrEqual(60);
    expect(lines.find((l) => l.includes('Valid, needs work'))).toMatch(/The RTP is 96\.2% in all 3 modes and the sums add up\./);
    // The sections come in the order of the report.
    const at = ['What to fix', 'Headline numbers', 'Coverage', 'Also noted'].map((h) => lines.findIndex((l) => l.startsWith(h)));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // A fix: what is wrong, what the player feels, what to change.
    const first = lines.findIndex((l) => /^ {2}1 [▲✕] /.test(l));
    expect(first).toBeGreaterThan(at[0]!);
    expect(lines[first + 1]).toMatch(/^ {6}feels: \S/);
    expect(lines[first + 2]).toMatch(/^ {6}change: \S/);
    // A row for each headline number: one column for each mode, then the healthy range.
    expect(lines.find((l) => l.startsWith('  RTP '))).toMatch(/96\.2% ✓ +96\.2% ✓ +96\.2% ✓ +95% to 98%, as declared/);
    expect(lines.find((l) => l.startsWith('  Feature frequency '))).toMatch(/1 in 113 ✓ +every round +1 in 83\.7 ✓/);
    // The notes are a count, and a list on request.
    const infos = report.issues.filter((i) => i.severity === 'info').length;
    expect(infos).toBeGreaterThan(0);
    expect(text).toContain(`Also noted: ${infos} smaller finding`);
    const verbose = renderSummary(report, undefined, { verbose: true });
    expect(verbose).toContain(`Also noted (${infos})`);
    expect(verbose).toContain(`What to fix (${overviewOf(report).fixes.length})`);
    expect(verbose.split('\n').filter((l) => /^ {4}lever: /.test(l))).toHaveLength(CORE_IDS.length);
  });

  it('keeps the centres of a baseline and reports how the shares moved', async () => {
    const same = await analyzeMath(showcase, { sessions: 3000, modes: ['base'], baseline: report });
    const c = same.modes[0]!.comparison!;
    // The same books on the same centres: nothing moves.
    expect(c.rounds).toHaveLength(report.modes.find((m) => m.name === 'base')!.audit!.k);
    for (const row of c.rounds!) for (const share of [row.rounds, row.time, row.money, row.news]) expect(share[1]).toBeCloseTo(share[0], 9);
    for (const row of c.archetypes!) expect(row.share[1]).toBeCloseTo(row.share[0], 9);
    for (const row of c.metrics) expect(row.after).toBeCloseTo(row.before!, 9);
    expect(c.notes).toEqual([]);

    // A version with more dead spins: the baseline's first type grows, and the report says the RTP moved.
    const before = await analyzeMath(await load([{ name: 'base', cost: 100, rtp: 92.5, rows: BAD_ROWS, books: BAD_BOOKS }], SLOT_CONFIG), { sessions: 300, k: 2, cluster: { starts: 3 } });
    const rows = BAD_ROWS.map((r) => [...r] as [number, number, number]);
    rows[0]![1] = 2000;
    const after = await analyzeMath(await load([{ name: 'base', cost: 100, rows, books: BAD_BOOKS }], SLOT_CONFIG), { sessions: 300, baseline: before });
    const moved = after.modes[0]!.comparison!;
    expect(moved.rounds).not.toBeNull();
    expect(moved.rounds!.reduce((s, r) => s + r.rounds[1], 0)).toBeCloseTo(1, 12);
    expect(moved.metrics.find((x) => x.id === 'rtp')!.after).toBeLessThan(moved.metrics.find((x) => x.id === 'rtp')!.before!);
    expect(moved.notes.join(' ')).toMatch(/RTP of the two versions differs/);
    expect(unbalanced(renderReportHtml(after))).toBeNull();
    expect(renderReportHtml(after)).toContain('What moved since the baseline?');
  });

  it('rejects a mode the artifact does not have', async () => {
    await expect(analyzeMath(showcase, { modes: ['nope'] })).rejects.toThrow(/no mode "nope"/);
  });
});

// ── the command ─────────────────────────────────────────────────────────────────────────

describe('artubeplate math analyze', () => {
  const same = (s: string): string => s;
  const paint = { bold: same, dim: same, red: same, yellow: same, green: same, cyan: same };

  it('writes report.html and report.json and fails only when asked to', async () => {
    const out = mkdtempSync(join(tmpdir(), 'artubeplate-analysis-'));
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const code = await runAnalyze({ dir: TEMPLATE_MATH, out, sessions: '500', modes: ['base'], paint });
      expect(code).toBe(0); // findings never fail the command by default
      const saved = JSON.parse(readFileSync(join(out, 'report.json'), 'utf8')) as AnalysisReport;
      expect(saved.version).toBe(3);
      expect(saved.modes.map((m) => m.name)).toEqual(['base']);
      expect(readFileSync(join(out, 'report.html'), 'utf8')).toContain('<!doctype html>');
      const printed = log.mock.calls.map((c) => String(c[0])).join('\n');
      expect(printed).toMatch(/Math analysis/);
      expect(printed).toContain(join(out, 'report.html'));

      // The showcase has warnings and no errors.
      expect(await runAnalyze({ dir: TEMPLATE_MATH, out, sessions: '500', modes: ['base'], failOn: 'error', paint })).toBe(0);
      expect(await runAnalyze({ dir: TEMPLATE_MATH, out, sessions: '500', modes: ['base'], failOn: 'warn', paint })).toBe(1);

      // --json prints the report; --no-html writes no page; a saved report is a baseline.
      const jsonOut = mkdtempSync(join(tmpdir(), 'artubeplate-analysis-'));
      log.mockClear();
      await runAnalyze({ dir: TEMPLATE_MATH, out: jsonOut, sessions: '500', modes: ['base'], json: true, noHtml: true, baseline: join(out, 'report.json'), paint });
      const printedReport = JSON.parse(String(log.mock.calls[0]![0])) as AnalysisReport;
      expect(printedReport.modes[0]!.comparison).not.toBeNull();
      expect(existsSync(join(jsonOut, 'report.html'))).toBe(false);
      expect(existsSync(join(jsonOut, 'report.json'))).toBe(true);
    } finally {
      log.mockRestore();
    }
  }, 60_000);

  it('writes next to the math folder by default, and never into it', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      // `<tmp>/math/` writes to `<tmp>/math-analysis/`: a math folder holds only the set.
      const dir = onDisk(artifact([{ name: 'base', cost: 100, rows: BAD_ROWS, books: BAD_BOOKS }], { config: SLOT_CONFIG }), 'math');
      expect(await runAnalyze({ dir: `${dir}/`, sessions: '100', paint })).toBe(0);
      expect(existsSync(join(`${dir}-analysis`, 'report.json'))).toBe(true);
      expect(existsSync(join(`${dir}-analysis`, 'report.html'))).toBe(true);
      expect(readdirSync(dir).sort()).toEqual(['books_base.jsonl.zst', 'index.json', 'lookUpTable_base_0.csv.zst']);
      await expect(runAnalyze({ dir, out: join(dir, 'analysis'), paint })).rejects.toThrow(/inside the math folder/);
      await expect(runAnalyze({ dir, out: dir, paint })).rejects.toThrow(/inside the math folder/);
      expect(readdirSync(dir)).toHaveLength(3);

      // --targets: your own limits become warnings, and --fail-on sees them.
      const targets = join(mkdtempSync(join(tmpdir(), 'artubeplate-targets-')), 'targets.json');
      writeFileSync(targets, JSON.stringify({ ldwRate: { max: 0.2 }, 'base.lasting': { min: 0 } }));
      log.mockClear();
      await runAnalyze({ dir, sessions: '100', targets, json: true, paint });
      const report = JSON.parse(String(log.mock.calls[0]![0])) as AnalysisReport;
      expect(issue(report, 'target-ldwRate')).toMatchObject({ severity: 'warn', mode: 'base' });
      expect(issue(report, 'target-lasting')).toBeUndefined();
      writeFileSync(targets, JSON.stringify({ notAMetric: { max: 1 } }));
      await expect(runAnalyze({ dir, targets, paint })).rejects.toThrow(/names no metric/);
      writeFileSync(targets, JSON.stringify({ rtp: { max: 'high' } }));
      await expect(runAnalyze({ dir, targets, paint })).rejects.toThrow(/must be \{ "min"/);
    } finally {
      log.mockRestore();
    }
  }, 60_000);

  it('refuses bad options and unreadable input', async () => {
    const out = mkdtempSync(join(tmpdir(), 'artubeplate-analysis-'));
    await expect(runAnalyze({ dir: TEMPLATE_MATH, out, failOn: 'never', paint })).rejects.toThrow(/--fail-on must be error or warn/);
    await expect(runAnalyze({ dir: TEMPLATE_MATH, out, k: '0', paint })).rejects.toThrow(/--k expects a whole number/);
    await expect(runAnalyze({ dir: TEMPLATE_MATH, out, baseline: join(out, 'nothing-here'), paint })).rejects.toThrow(/--baseline: no such file or folder/);
    await expect(runAnalyze({ dir: join(tmpdir(), 'artubeplate-no-such-folder'), out, paint })).rejects.toThrow(/no such math folder/);
    expect(readdirSync(out)).toEqual([]);
  });
});
