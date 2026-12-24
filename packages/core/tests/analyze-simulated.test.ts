// The analyzer on a slot it can be checked against: 30,000 simulated rounds of a game whose odds
// are known by construction. Each reel shows a scatter with a chance of 15%; 3, 4 or 5 scatters
// start 8, 10 or 12 free spins; a free spin pays on its own, with no state between spins. So the
// short list of facts (scatters so far, free spins that remain) is all a player needs to value the
// rest of the round, and the laws must hold within the error of 30,000 rounds.
import { beforeAll, describe, expect, it } from 'vitest';
import { analyzeMath, createRng, type AnalysisReport, type ModeReport } from '../src/analyze';
import { BookLines, type LoadedArtifact } from '../src/math/artifact';

const SCATTER = 0.15;
const CONFIG = {
  schema: 'artubeplate/slot@1',
  title: 'Simulated',
  board: { reels: 5, rows: 3 },
  symbols: [{ id: 'A' }, { id: 'S', kind: 'scatter' }],
  scatter: { symbol: 'S', freeSpins: { 3: 8, 4: 10, 5: 12 } },
};

/** An artifact in memory: every book has weight 1, as a simulation writes them. */
function simulated(n: number, seed: number): LoadedArtifact {
  const rng = createRng(seed);
  const pick = (values: number[], chances: number[]): number => {
    let u = rng();
    for (let i = 0; i < values.length; i++) if ((u -= chances[i]!) < 0) return values[i]!;
    return values[values.length - 1]!;
  };
  const lines: string[] = [];
  const multipliers = new Float64Array(n);
  const cumulative = new Float64Array(n);
  let credits = 0;
  for (let i = 0; i < n; i++) {
    const scatters = [0, 1, 2, 3, 4].map(() => rng() < SCATTER);
    const count = scatters.filter(Boolean).length;
    const events: unknown[] = [{ type: 'reveal', gameType: 'base', board: scatters.map((s) => [s ? 'S' : 'A', 'A', 'A']) }];
    let total = rng() < 0.3 ? pick([0.2, 0.5, 1, 2, 5], [0.45, 0.3, 0.15, 0.07, 0.03]) : 0;
    if (total > 0) events.push({ type: 'winInfo', totalWin: total, wins: [] });
    if (count >= 3) {
      const spins = count === 3 ? 8 : count === 4 ? 10 : 12;
      events.push({ type: 'featureStart', totalSpins: spins });
      for (let j = 0; j < spins; j++) {
        events.push({ type: 'reveal', gameType: 'free', board: scatters.map(() => ['A', 'A', 'A']) });
        const win = rng() < 0.4 ? pick([1, 2, 5, 20], [0.5, 0.3, 0.15, 0.05]) : 0;
        if (win > 0) events.push({ type: 'winInfo', totalWin: win, wins: [] });
        total += win;
        events.push({ type: 'updateFreeSpin', current: j + 1, total: spins });
      }
      events.push({ type: 'freeSpinEnd' });
    }
    events.push({ type: 'finalWin', amount: total });
    multipliers[i] = Math.round(total * 100);
    cumulative[i] = i + 1;
    credits += multipliers[i]!;
    lines.push(JSON.stringify({ id: i, payoutMultiplier: multipliers[i], events }));
  }
  const rtp = Math.round((credits / n) * 100) / 100;
  return {
    manifest: { settings: { betCredit: 100, gameModes: [{ name: 'base', cost: 100, rtp, type: 'None' }], config: CONFIG }, modes: [{ name: 'base', events: 'books_base.jsonl.zst', weights: 'lookUpTable_base_0.csv.zst' }] },
    betCredit: 100,
    modes: new Map([['base', { name: 'base', type: 'None', cost: 100, rtp, priceMultiplier: 1, multipliers, cumulative, totalWeight: n, books: BookLines.of(lines) }]]),
    gameModes: [],
  } as unknown as LoadedArtifact;
}

describe('a simulated slot of 30,000 books', () => {
  let report: AnalysisReport;
  let m: ModeReport;
  beforeAll(async () => {
    report = await analyzeMath(simulated(30_000, 5), { sessions: 2000 });
    m = report.modes[0]!;
  }, 60_000);

  it('passes every test of the method', () => {
    expect(m.level).toBe(3);
    expect(m.checks.filter((c) => c.pass === false).map((c) => c.id)).toEqual([]);
    expect(m.checks.map((c) => c.id)).toEqual(['T1', 'L7', 'L8', 'T2', 'T3', 'T4', 'L13', 'L12', 'L33', 'T6', 'T7', 'L38', 'L39', 'T5', 'L32', 'L34']);
    const law2 = m.checks.find((c) => c.id === 'T3')!;
    expect(Math.abs(law2.residual!)).toBeLessThan(0.03);
    expect(m.belief!.smallGroupShare).toBeLessThan(0.05);
    for (const id of ['law-1', 'law-2', 'small-groups', 'small-set', 'feature-clusters', 'lloyd-gap']) expect(report.issues.find((i) => i.id === id), id).toBeUndefined();
    // The toy game returns what its odds give, not an RTP Artube allows: that finding is not about the method.
    expect(report.issues.filter((i) => i.severity === 'error' && i.id !== 'rtp-range')).toEqual([]);
  });

  it('finds the odds the game was built with', () => {
    const e = m.events!;
    const p = (k: number): number => 1 - (1 - SCATTER) ** k; // a scatter on at least one of k reels
    // At least 3 of 5 reels show a scatter.
    const trigger = 10 * SCATTER ** 3 * (1 - SCATTER) ** 2 + 5 * SCATTER ** 4 * (1 - SCATTER) + SCATTER ** 5;
    // A tease: 2 scatters or more on the first 4 reels.
    const tease = 1 - (1 - SCATTER) ** 4 - 4 * SCATTER * (1 - SCATTER) ** 3;
    expect(e.triggerRate).toBeCloseTo(trigger, 2);
    expect(e.teaseRate).toBeCloseTo(tease, 2);
    // One scatter for each reel: every feature start is first a tease, so the tease budget is an identity.
    expect(e.teaseProduct).toBeCloseTo(e.triggerRate, 12);
    expect(report.issues.find((i) => i.id === 'tease-budget')).toBeUndefined();
    // With 2 scatters on screen, the chance of the feature is the chance of one more on the reels to come.
    const chance = Object.fromEntries(e.teaseMoments.map((t) => [t.step, t.chance]));
    expect(chance['Reel 4']).toBeCloseTo(p(1), 1);
    expect(chance['Reel 3']).toBeCloseTo(p(2), 1);
    expect(chance['Reel 2']).toBeCloseTo(p(3), 1);
    expect(e.blankTeaseRate).toBeGreaterThan(0.05);
    expect(e.unexplainedBooks).toBe(0);
    expect(e.retriggerRate).toBe(0);
  });

  it('releases the variance where the game puts it', () => {
    const b = m.belief!;
    expect(b.byGroup.map((g) => g.group)).toEqual(['Reel 1', 'Reel 2', 'Reel 3', 'Reel 4', 'Reel 5', 'Result', 'Feature']);
    expect(b.byGroup.reduce((s, g) => s + g.share, 0)).toBeCloseTo(1, 9);
    // Each reel stop tells more than the one before it; the feature holds the largest part.
    const reels = b.byGroup.slice(0, 5).map((g) => g.variance);
    for (let r = 1; r < 5; r++) expect(reels[r]!).toBeGreaterThan(reels[r - 1]!);
    expect(b.featureVarianceShare).toBeGreaterThan(0.3);
    expect(b.goodNews).toBeCloseTo(b.badNews, 9);
    expect(b.tingle).toBeLessThan(1);
    expect(report.issues.find((i) => i.id === 'tingle')?.severity).toBe('warn');
  });

  it('gives the rare rounds clusters of their own, and names the dead time', () => {
    const a = m.audit!;
    expect(a.k).toBe(10);
    expect(m.checks.find((c) => c.id === 'T7')!.pass).toBe(true);
    // Feature rounds are 2.7% of the rounds: they still get centres of their own.
    const featureTypes = a.clusters.filter((c) => c.featureRounds > 0.99);
    expect(featureTypes.length).toBeGreaterThanOrEqual(1);
    expect(featureTypes.reduce((s, c) => s + c.rounds, 0)).toBeCloseTo(m.events!.triggerRate, 3);
    // So do the blank teases.
    expect(a.clusters.some((c) => c.teaseRounds > 0.9 && c.featureRounds < 0.1 && c.meanPayout < 1)).toBe(true);
    // The rounds where nothing happens take much of the time and give little of the news.
    const dead = report.issues.find((i) => i.id === 'dead-time')!;
    expect(dead.severity).toBe('info'); // a note: the headline numbers already say what to change
    expect(a.deadTime.time).toBeGreaterThan(2 * a.deadTime.news);
    expect(a.deadTime.clusters.some((name) => name.startsWith('Dead spin'))).toBe(true);
    expect(a.J).toBeLessThanOrEqual(1.1 * a.lloydJ!);
    expect(a.far.count).toBe(30);
    expect(a.far.books).toHaveLength(20);
    const blank = a.rules.find((r) => r.id === 'blank-tease')!;
    expect(blank.rounds).toBeCloseTo(m.events!.blankTeaseRate, 12);
    expect(blank.clusters.length).toBeGreaterThan(0);
  });
});
