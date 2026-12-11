// The prospect on games small enough to work out by hand: what a stage has banked and what it
// still hopes for, chains link by link, mechanics as channels, pairs of mechanics, the reveal
// curve, and the feel findings each game was built to show. A scripted reader takes the steps
// from the book line itself; the last part reads a cascade game through the default reader.
import { describe, expect, it } from 'vitest';
import { analyzeMath, buildTable, chainLink, DEFAULT_TIMING, headline, type AnalysisReport, type AnalyzeOptions, type ModeReport, type ProspectMetrics, type StageProspect } from '../src/analyze';
import { scriptedGame, scriptedReader, type ScriptRound, type ScriptStep } from './helpers';

const run = (rounds: ScriptRound[], price: number, options: AnalyzeOptions = {}): Promise<AnalysisReport> => analyzeMath(scriptedGame(rounds, price), { reader: scriptedReader, sessions: 0, ...options });
const prospect = (r: AnalysisReport): ProspectMetrics => r.modes[0]!.prospect!;
const stage = (r: AnalysisReport, name: string): StageProspect => prospect(r).stages.find((s) => s.stage === name)!;
const found = (r: AnalysisReport, id: string) => r.issues.find((i) => i.id === id);
const sum = (values: number[]): number => values.reduce((s, v) => s + v, 0);
const copies = (round: ScriptRound, k: number): ScriptRound[] => Array.from({ length: k }, () => ({ ...round, w: 1 }));

/** Every stage of a game where each label is played at most once a round: banked + hope is the mean payout of the rounds that reach it. */
function bankedPlusHope(rounds: ScriptRound[], m: ModeReport): void {
  for (const s of m.prospect!.stages) {
    const reach = rounds.filter((r) => r.steps.some((st) => st[0] === s.stage));
    const mean = sum(reach.map((r) => r.w * r.steps[r.steps.length - 1]![2])) / sum(reach.map((r) => r.w));
    expect(s.banked + s.hope, s.stage).toBeCloseTo(mean, 9);
  }
}

/** The shares of the channels and of a reveal curve add up to 1. */
function sharesAddUp(m: ModeReport): void {
  const p = m.prospect!;
  for (const key of ['time', 'money', 'news'] as const) expect(sum(p.channels.map((c) => c[key])), key).toBeCloseTo(1, 9);
  for (const curve of p.reveal) {
    expect(sum(curve.points.map((x) => x.share)), curve.rounds).toBeCloseTo(1, 9);
    expect(curve.points[curve.points.length - 1]!.released).toBe(1);
    for (let i = 1; i < curve.points.length; i++) expect(curve.points[i]!.released).toBeGreaterThanOrEqual(curve.points[i - 1]!.released);
  }
}

describe('chainLink', () => {
  it('reads a stage with a number at its end as a link of a chain', () => {
    expect(chainLink('Free spin 3')).toEqual({ stem: 'Free spin', link: 3 });
    expect(chainLink('Free cascade 12')).toEqual({ stem: 'Free cascade', link: 12 });
    expect(chainLink('Reel 5')).toEqual({ stem: 'Reel', link: 5 });
    expect(chainLink('Result')).toBeNull();
    expect(chainLink('3')).toBeNull();
  });
});

// ── a two-reel game whose second reel decides the feature ───────────────────────────────

// Reel 1 shows nothing. Reel 2 shows the bonus or not. 8 rounds in 10 pay 0, 1 pays 2 and the
// bonus pays 50. The price is 10, so the start value is 5.2 stakes and the variance 223.36.
const reels = (second: string, x: number): ScriptStep[] => [['Reel 1', 'r1', 0, 'reels'], ['Reel 2', second, 0, 'reels'], ['Result', 'end', x, 'base']];
const JUMP: ScriptRound[] = [
  { w: 8, steps: reels('none', 0) },
  { w: 1, steps: reels('none', 2) },
  { w: 1, feature: 50, steps: reels('bonus', 50) },
];

describe('a two-reel game whose second reel decides the feature', () => {
  it('gives each stage what is banked, what is hoped for and who gets it', async () => {
    const r = await run(JUMP, 10);
    const m = r.modes[0]!;
    const variance = 250.4 - 5.2 ** 2;
    expect(m.payout.variance).toBeCloseTo(variance, 9);
    expect(prospect(r).stages.map((s) => s.stage)).toEqual(['Reel 1', 'Reel 2', 'Result']);

    const one = stage(r, 'Reel 1');
    expect(one).toMatchObject({ chain: 'Reel', link: 1, mechanic: 'reels', reach: 1, next: 1, banked: 0, open: 1, news: 0, feel: 'explosive' });
    expect(one.hope).toBeCloseTo(5.2, 12);
    expect(one.blank).toBeCloseTo(0.8, 12);
    // Half of the hope is 2.6: only the bonus pays that much.
    expect(one.delivers).toBeCloseTo(0.1, 12);
    expect(one.topShare).toBeCloseTo(50 / 52, 12);
    expect(one.dream).toBeCloseTo(50, 9);
    expect(one.ceiling).toBeCloseTo(5, 12); // 50 stakes at a price of 10
    expect(one.foresight).toBeCloseTo(0, 12);
    expect(one.spread).toBeCloseTo(Math.sqrt(variance) / 5.2, 9);
    expect(one.remaining).toBeCloseTo(2 / 3, 12);

    // After reel 2 the screen explains all but the 0 or 2 of the quiet rounds.
    const two = stage(r, 'Reel 2');
    const left = 0.9 * (4 / 9 - (2 / 9) ** 2);
    expect(two).toMatchObject({ chain: 'Reel', link: 2, next: null, open: 1 });
    expect(two.foresight).toBeCloseTo(1 - left / variance, 12);
    expect(two.spread).toBeCloseTo(Math.sqrt(left) / 5.2, 12);
    // 9 rounds fall from 5.2 to 2/9, the bonus climbs to 50: the same distance both ways.
    expect(two.news).toBeCloseTo((9 * (5.2 - 2 / 9) + (50 - 5.2)) / 10, 12);

    const result = stage(r, 'Result');
    expect(result).toMatchObject({ chain: null, link: null, mechanic: 'base', hope: 0, open: 0, feel: 'decided', topShare: null, spread: null, foresight: null });
    expect(result.banked).toBeCloseTo(5.2, 12);
    expect(result.news).toBeCloseTo((8 * (2 / 9) + (2 - 2 / 9)) / 10, 12);
    bankedPlusHope(JUMP, m);
  });

  it('releases the variance of the feature rounds in one step, and says so', async () => {
    const r = await run(JUMP, 10);
    const m = r.modes[0]!;
    const p = prospect(r);
    sharesAddUp(m);
    const [all, feature] = p.reveal;
    expect(all!.rounds).toBe('All rounds');
    // Law 2: the squared news of the steps is the variance of the payout.
    expect(all!.points.map((x) => x.share)).toEqual([0, expect.closeTo(1 - 32 / 9 / (10 * m.payout.variance), 12), expect.closeTo(32 / 9 / (10 * m.payout.variance), 12)]);
    expect(feature).toMatchObject({ rounds: 'Feature rounds', effectiveSteps: 1, evenness: 1 });
    expect(feature!.points.map((x) => x.share)).toEqual([0, 1, 0]);

    const jump = found(r, 'one-jump')!;
    expect(jump).toMatchObject({ severity: 'warn', metric: 'revealShare', value: 1, where: { kind: 'stage', name: 'Reel 2' } });
    expect(jump.message).toBe('The step "Reel 2" releases 100% of the variance of the feature rounds.');
    expect(found(r, 'uneven-reveal')).toBeUndefined();
    // The reel stops are a chain too: its last link holds all its news.
    expect(found(r, 'cliff-end')).toMatchObject({ value: 1, where: { kind: 'chain', name: 'Reel' } });
    expect(headline(m).evenness).toBe(1);
  });

  it('sorts the mechanics into roles, and the bonus into a feature with no ceiling', async () => {
    const r = await run(JUMP, 10);
    const p = prospect(r);
    const reelsChannel = p.channels.find((c) => c.mechanic === 'reels')!;
    const base = p.channels.find((c) => c.mechanic === 'base')!;
    expect(reelsChannel).toMatchObject({ role: 'pace', money: 0, rounds: 1, meanPays: 0, feel: 'decided' });
    expect(reelsChannel.time).toBeCloseTo(2 / 3, 12);
    expect(base).toMatchObject({ role: 'floor', money: 1, meanPays: 5.2, feel: 'explosive' });
    expect(base.blank).toBeCloseTo(0.8, 12);
    // The reels pay nothing: no pair to compare.
    expect(p.pairs).toEqual([]);
    // One bonus of 50: the best 10% of the features take 10% of the money.
    expect(p.feature).toMatchObject({ p10: 50, median: 50, p90: 50, delivers: 1, feel: 'decided' });
    expect(p.feature!.topShare).toBeCloseTo(0.1, 12);
    expect(found(r, 'no-ceiling')!.message).toBe('The best 10% of the features take 10.0% of the feature money, and 9 features in 10 pay 50× or less (the median is 50×).');
    expect(found(r, 'no-floor')).toBeUndefined();
    // 100 times the price is 1,000 stakes: out of reach from the start.
    expect([p.dreamTime, p.dreamCloses]).toEqual([0, null]);
  });

  it('trusts a decided state only when it holds enough books', async () => {
    // The bonus state holds one book. By default it is never decided: the round is open, and
    // the bonus visit at reel 2 is time spent hoping (belief 50 against a start of 5.2).
    const thin = prospect(await run(JUMP, 10));
    expect(thin.deadSteps).toBe(0);
    expect(thin.hopeTime).toBeCloseTo(1 / 30, 12);
    // With one book enough, the bonus is decided at reel 2: the result step after it is dead,
    // and no step is open with a raised belief any more.
    const r = await run(JUMP, 10, { minGroupBooks: 1 });
    const p = prospect(r);
    expect(stage(r, 'Reel 2').open).toBeCloseTo(0.9, 12);
    expect(p.deadSteps).toBeCloseTo(1 / 30, 12);
    expect(p.hopeTime).toBe(0);
    expect(found(r, 'dead-steps')).toBeUndefined(); // 3.3% is below the limit of 15%
    expect(found(r, 'little-hope-time')).toMatchObject({ severity: 'info', metric: 'hopeTime', value: 0 });
  });

  it('stays quiet when each reel tells half', async () => {
    // Two coins of 10, one on each reel, shown as they land: the result adds nothing.
    const coins: ScriptRound[] = [];
    for (const a of [0, 1]) for (const b of [0, 1]) coins.push({ w: 1, steps: [['Reel 1', `a${a}`, 0, 'reels'], ['Reel 2', `a${a}b${b}`, 0, 'reels'], ['Result', 'end', 10 * (a + b), 'base']] });
    const r = await run(coins, 20);
    const curve = prospect(r).reveal[0]!;
    expect(prospect(r).reveal).toHaveLength(1);
    expect(curve.points.map((x) => x.share)).toEqual([expect.closeTo(0.5, 12), expect.closeTo(0.5, 12), 0]);
    expect(curve.effectiveSteps).toBeCloseTo(2, 12);
    expect(curve.evenness).toBeCloseTo(1, 12);
    for (const id of ['one-jump', 'uneven-reveal', 'cliff-end', 'dead-steps']) expect(found(r, id), id).toBeUndefined();
    bankedPlusHope(coins, r.modes[0]!);
  });
});

// ── chains ──────────────────────────────────────────────────────────────────────────────

// Three picks worth 1, 2 and 3, each a coin flip, each shown and paid as it lands.
const PICKS: ScriptRound[] = [];
for (const a of [0, 1]) for (const b of [0, 1]) for (const c of [0, 1]) PICKS.push({ w: 1, steps: [['Pick 1', 'p1', a, 'pick'], ['Pick 2', 'p2', a + 2 * b, 'pick'], ['Pick 3', 'p3', a + 2 * b + 3 * c, 'pick']] });
// The same picks, with nothing shown before the last.
const CLIFF: ScriptRound[] = PICKS.map((r) => ({ w: 1, steps: [['Pick 1', 'p1', 0, 'pick'], ['Pick 2', 'p2', 0, 'pick'], r.steps[2]!] }));

/** A spin that shows nothing, then cascades: cascade k pays k when another follows. The key says whether one follows. */
function cascades(links: number, w: number): ScriptRound {
  const steps: ScriptStep[] = [['Spin', 'spin', 0, 'base']];
  let paid = 0;
  for (let k = 1; k <= links; k++) {
    if (k < links) paid += k;
    steps.push([`Cascade ${k}`, `c${k}|${k < links ? 'win' : 'end'}`, paid, 'cascade']);
  }
  return { w, steps };
}

describe('chains', () => {
  it('follows a chain link by link: hope, pay, news, lift, centres', async () => {
    const r = await run(PICKS, 4);
    const m = r.modes[0]!;
    const chain = prospect(r).chains.find((c) => c.name === 'Pick')!;
    expect(chain).toMatchObject({ mechanic: 'pick', rounds: 1, meanLinks: 3, medianLinks: 3, p90Links: 3, trend: 'rising', feel: 'reliable' });
    expect(chain.links.map((l) => [l.link, l.reach, l.next])).toEqual([[1, 1, 1], [2, 1, 1], [3, 1, null]]);
    expect(chain.links.map((l) => l.hope)).toEqual([2.5, 1.5, 0].map((v) => expect.closeTo(v, 12)));
    expect(chain.links.map((l) => l.pays)).toEqual([0.5, 1, 1.5].map((v) => expect.closeTo(v, 12)));
    expect(chain.links.map((l) => l.news)).toEqual([0.5, 1, 1.5].map((v) => expect.closeTo(v, 12)));
    // Belief is fair: on average it neither rises nor falls from one link to the next.
    expect(chain.links.map((l) => l.lift)).toEqual([expect.closeTo(1, 12), expect.closeTo(1, 12), null]);
    // News 0.5, 1, 1.5 at places 0, 0.5, 1; the money sits the same way.
    expect(chain.newsCentre).toBeCloseTo(2 / 3, 12);
    expect(chain.moneyCentre).toBeCloseTo(2 / 3, 12);
    expect(chain.lastLinkNews).toBeCloseTo(0.5, 12);
    expect(prospect(r).reveal[0]!.points.map((x) => x.share)).toEqual([0.25, 1, 2.25].map((v) => expect.closeTo(v / 3.5, 12)));
    sharesAddUp(m);
    bankedPlusHope(PICKS, m);
    expect(found(r, 'cliff-end')).toBeUndefined();
    expect(found(r, 'anticlimax')).toBeUndefined();
    // Three picks, always three: a countdown on screen, so its length is no chance and no finding.
    expect(found(r, 'chain-always-continues')).toBeUndefined();
    // Each pick is a fresh coin: nothing on screen says what the next one pays.
    expect(found(r, 'blind-round')).toMatchObject({ severity: 'info', value: 0 });
  });

  it('finds a chain whose last link carries the news', async () => {
    const r = await run(CLIFF, 4);
    const chain = prospect(r).chains[0]!;
    expect(chain.links.map((l) => l.news)).toEqual([0, 0, expect.closeTo(1.5, 12)]);
    expect(chain.lastLinkNews).toBe(1);
    expect(chain.newsCentre).toBe(1);
    expect(found(r, 'cliff-end')).toMatchObject({ severity: 'warn', metric: 'lastLinkNews', value: 1, where: { kind: 'chain', name: 'Pick' } });
    expect(found(r, 'cliff-end')!.message).toBe('The last link of the chain "Pick" brings 100% of the news of the chain.');
    expect(found(r, 'one-jump')).toMatchObject({ where: { kind: 'stage', name: 'Pick 3' } });
  });

  it('finds a chain whose news fades', async () => {
    // The first pick tells everything, the next two repeat it.
    const fade = PICKS.map((r) => {
      const x = r.steps[2]![2];
      return { w: 1, steps: [['Pick 1', `x${x}`, 0, 'pick'], ['Pick 2', `x${x}`, 0, 'pick'], ['Pick 3', 'end', x, 'pick']] as ScriptStep[] };
    });
    const r = await run(fade, 4);
    const chain = prospect(r).chains[0]!;
    expect(chain.trend).toBe('falling');
    expect(chain.newsCentre).toBe(0);
    expect(found(r, 'anticlimax')).toMatchObject({ severity: 'warn', metric: 'newsCentre', value: 0, where: { kind: 'chain', name: 'Pick' } });
    expect(found(r, 'spoiler')).toMatchObject({ where: { kind: 'stage', name: 'Pick 1' } });
  });

  it('measures a chain that ends by chance, and one that rarely gets going', async () => {
    // 1 cascade (weight 4), 2 (weight 2), 3 (weight 2): each link goes on in half of the cases.
    const rounds = [cascades(1, 4), cascades(2, 2), cascades(3, 2)];
    const r = await run(rounds, 2);
    const chain = prospect(r).chains.find((c) => c.name === 'Cascade')!;
    expect(chain).toMatchObject({ mechanic: 'cascade', rounds: 1, meanLinks: 1.75, medianLinks: 1, p90Links: 3, trend: 'falling', feel: 'swingy' });
    expect(chain.links.map((l) => [l.link, l.reach, l.next])).toEqual([[1, 1, 0.5], [2, 0.5, 0.5], [3, 0.25, null]]);
    expect(chain.links.map((l) => l.pays)).toEqual([0.5, 1, 0]);
    // A win at cascade 1 doubles belief (1 to 2), at cascade 2 it climbs from 2 to 3.
    expect(chain.links.map((l) => l.lift)).toEqual([2, 1.5, null]);
    expect(chain.newsCentre).toBeCloseTo(3 / 8, 12);
    expect(chain.lastLinkNews).toBeCloseTo(1 / 4, 12);
    expect(stage(r, 'Cascade 2')).toMatchObject({ chain: 'Cascade', link: 2, next: 0.5, reach: 0.5 });
    bankedPlusHope(rounds, r.modes[0]!);
    for (const id of ['chain-rarely-continues', 'chain-always-continues', 'anticlimax', 'cliff-end']) expect(found(r, id), id).toBeUndefined();

    const rare = await run([cascades(1, 95), cascades(2, 5)], 2);
    expect(found(rare, 'chain-rarely-continues')).toMatchObject({ severity: 'info', metric: 'next', value: 0.05, where: { kind: 'chain', name: 'Cascade' } });
    expect(found(rare, 'chain-rarely-continues')!.message).toBe('The chain "Cascade" goes on after its first link in 5.00% of the cases.');
  });
});

// ── mechanics ───────────────────────────────────────────────────────────────────────────

/** Wilds pay `a`, then coins pay `b`. The wilds step shows whether the wilds paid. */
const pair = (a: number, b: number): ScriptRound => ({ w: 1, steps: [['Wilds', `w${a > 0 ? 1 : 0}`, a, 'wilds'], ['Coins', 'end', a + b, 'coins']] });

describe('mechanics as channels', () => {
  it('finds two mechanics that pay in the same rounds', async () => {
    const r = await run([...copies(pair(0, 0), 15), ...copies(pair(10, 10), 15)], 20);
    const p = prospect(r);
    sharesAddUp(r.modes[0]!);
    // Var(X) = 100, Cov = 25: the pair adds half of the variance.
    expect(p.pairs).toEqual([{ a: 'wilds', b: 'coins', together: 1, correlation: 1, varianceShare: expect.closeTo(0.5, 12), verdict: 'stack' }]);
    expect(p.channels.map((c) => [c.mechanic, c.money, c.role])).toEqual([['wilds', 0.5, 'ceiling'], ['coins', 0.5, 'floor']]);
    const stack = found(r, 'mechanics-stack')!;
    expect(stack).toMatchObject({ severity: 'info', metric: 'pairVariance', value: expect.closeTo(0.5, 12), where: { kind: 'pair', name: 'wilds + coins' } });
    expect(stack.message).toBe('"wilds" and "coins" pay in the same rounds (correlation 1), which adds 50.0% of the variance of the payout.');
    // The wilds tell what the coins will pay, with half of the round still to come.
    expect(found(r, 'spoiler')).toMatchObject({ value: 1, where: { kind: 'stage', name: 'Wilds' } });
  });

  it('finds two mechanics that pay in opposite rounds', async () => {
    // 12 rounds pay 10 from the wilds, 12 pay 10 from the coins, 6 pay nothing.
    const r = await run([...copies(pair(10, 0), 12), ...copies(pair(0, 10), 12), ...copies(pair(0, 0), 6)], 20);
    const [p] = prospect(r).pairs;
    expect(r.modes[0]!.payout.variance).toBeCloseTo(16, 12);
    // Var(a) = Var(b) = 24 and Cov = -16: without the trade the variance would be 48.
    expect(p!.correlation).toBeCloseTo(-2 / 3, 12);
    expect(p!.varianceShare).toBeCloseTo(-2, 12);
    expect(p!.verdict).toBe('trade');
    const trade = found(r, 'mechanics-trade')!;
    expect(trade).toMatchObject({ severity: 'info', where: { kind: 'pair', name: 'wilds + coins' } });
    expect(trade.message).toBe('"wilds" pays when "coins" does not (correlation -0.667), which takes away variance equal to 200% of the variance of the payout.');
    expect(found(r, 'mechanics-stack')).toBeUndefined();
  });

  it('calls independent mechanics an add, and prints no correlation for too few rounds', async () => {
    const add = await run([...copies(pair(0, 0), 8), ...copies(pair(10, 0), 8), ...copies(pair(0, 10), 8), ...copies(pair(10, 10), 8)], 20);
    expect(prospect(add).pairs[0]).toMatchObject({ correlation: 0, varianceShare: 0, verdict: 'add' });
    expect(prospect(add).channels.map((c) => c.role)).toEqual(['both', 'both']);
    for (const id of ['mechanics-stack', 'mechanics-trade']) expect(found(add, id), id).toBeUndefined();
    // 25 rounds: fewer than 30, so the trade is not called.
    const few = await run([...copies(pair(10, 0), 10), ...copies(pair(0, 10), 10), ...copies(pair(0, 0), 5)], 20);
    expect(prospect(few).pairs[0]).toMatchObject({ correlation: null, verdict: 'add' });
    expect(found(few, 'mechanics-trade')).toBeUndefined();
  });

  it('finds a mechanic that takes time and brings nothing', async () => {
    // The spin before the cascades shows nothing and pays nothing.
    const rounds = [cascades(1, 4), cascades(2, 2), cascades(3, 2)];
    const r = await run(rounds, 2);
    const base = prospect(r).channels.find((c) => c.mechanic === 'base')!;
    expect(base).toMatchObject({ role: 'dead', money: 0, news: 0, rounds: 1 });
    expect(base.time).toBeCloseTo(8 / 22, 12);
    const dead = found(r, 'dead-mechanic')!;
    expect(dead).toMatchObject({ severity: 'warn', metric: 'channelTime', where: { kind: 'mechanic', name: 'base' } });
    expect(dead.message).toBe('The mechanic "base" takes 36.4% of the steps and brings 0% of the money and 0% of the news.');

    // The same spin with a key that says whether a cascade follows: news, no money.
    const told = rounds.map((round) => ({ ...round, steps: round.steps.map((s): ScriptStep => (s[0] === 'Spin' ? ['Spin', `spin|${round.steps.length > 2 ? 'win' : 'none'}`, 0, 'base'] : s)) }));
    const r2 = await run(told, 2);
    expect(prospect(r2).channels.find((c) => c.mechanic === 'base')!.role).toBe('pace');
    expect(found(r2, 'dead-mechanic')).toBeUndefined();
  });

  it('calls a mechanic with no money and no news dead, and reports it only from 10% of the steps', async () => {
    // An intro step that tells nothing, then 11 coin steps: the intro is 1 step in 12.
    const rounds: ScriptRound[] = [0, 1, 2, 3].map((k) => {
      const steps: ScriptStep[] = [['Intro', 'intro', 0, 'intro']];
      for (let j = 1; j <= 11; j++) steps.push([`Coin ${j}`, `c${j}|${j === 1 ? k % 2 : 0}`, j === 11 ? k : 0, 'coins']);
      return { w: 1, steps };
    });
    const r = await run(rounds, 2);
    const intro = prospect(r).channels.find((c) => c.mechanic === 'intro')!;
    expect(intro).toMatchObject({ role: 'dead', money: 0, news: 0 });
    expect(intro.time).toBeCloseTo(1 / 12, 12);
    expect(found(r, 'dead-mechanic')).toBeUndefined();
  });

  it('gives a mechanic with a trace of money and of news no role of its own', async () => {
    // 50 rounds pay 0, 50 pay 2. One of them shows a tip of 0.1 first: 1 step in 201, 0.1% of
    // the money, about 1% of the news. Two traces: dead, not a ceiling from their ratio.
    const rounds: ScriptRound[] = Array.from({ length: 100 }, (_v, k) => {
      const x = k < 50 ? 0 : 2;
      const steps: ScriptStep[] = [['Spin', 'spin', 0, 'base']];
      if (k === 99) steps.push(['Tip', 'tip', 0.1, 'tip']);
      steps.push(['Result', 'end', k === 99 ? x + 0.1 : x, 'base']);
      return { w: 1, steps };
    });
    const r = await run(rounds, 2);
    const tip = prospect(r).channels.find((c) => c.mechanic === 'tip')!;
    expect(tip.time).toBeCloseTo(1 / 201, 12);
    expect(tip.money).toBeLessThan(0.02);
    expect(tip.news).toBeLessThan(0.02);
    expect(tip.news).toBeGreaterThan(tip.time);
    expect(tip.role).toBe('dead');
    // Under 10% of the steps: no finding names it.
    expect(found(r, 'dead-mechanic')).toBeUndefined();
    // The base game holds nearly all the money and all the news alike.
    expect(prospect(r).channels.find((c) => c.mechanic === 'base')!.role).toBe('both');
  });
});

// ── dead steps ──────────────────────────────────────────────────────────────────────────

// Reel 1 shows the payout (0 or 4); two more reels and the result follow.
const decided = (x: number): ScriptRound => ({ w: 1, steps: [['Reel 1', `r1|x${x}`, 0, 'reels'], ['Reel 2', `r2|x${x}`, 0, 'reels'], ['Reel 3', `r3|x${x}`, 0, 'reels'], ['Result', 'end', x, 'base']] });

describe('dead steps', () => {
  it('counts the steps played after the result is decided', async () => {
    // 20 books for each payout: the groups are large enough to be trusted.
    const r = await run([...copies(decided(0), 20), ...copies(decided(4), 20)], 4);
    const p = prospect(r);
    expect(p.deadSteps).toBeCloseTo(0.75, 12);
    expect(p.stages.map((s) => [s.stage, s.open, s.feel])).toEqual([['Reel 1', 0, 'decided'], ['Reel 2', 0, 'decided'], ['Reel 3', 0, 'decided'], ['Result', 0, 'decided']]);
    expect(stage(r, 'Reel 1').foresight).toBe(1);
    const dead = found(r, 'dead-steps')!;
    expect(dead).toMatchObject({ severity: 'warn', metric: 'deadSteps', value: 0.75, expected: 'at most 15.0%' });
    expect(dead.message).toBe('75.0% of the steps are played after the result of the round is decided.');
    expect(dead.where).toBeUndefined();
    expect(headline(r.modes[0]!).deadSteps).toBeCloseTo(0.75, 12);
  });

  it('does not call a group of one book decided', async () => {
    const thin = await run([decided(0), decided(4)], 4);
    expect(prospect(thin).deadSteps).toBe(0);
    expect(found(thin, 'dead-steps')).toBeUndefined();
    const trusted = await run([decided(0), decided(4)], 4, { minGroupBooks: 1 });
    expect(prospect(trusted).deadSteps).toBeCloseTo(0.75, 12);
  });

  it('has none when the result comes at the last step', async () => {
    const late = (x: number): ScriptRound => ({ w: 1, steps: [['Reel 1', 'r', 0, 'reels'], ['Reel 2', 'r', 0, 'reels'], ['Reel 3', 'r', 0, 'reels'], ['Result', 'end', x, 'base']] });
    const r = await run([...copies(late(0), 20), ...copies(late(4), 20)], 4);
    expect(prospect(r).deadSteps).toBe(0);
    expect(found(r, 'dead-steps')).toBeUndefined();
  });
});

// ── the feature ─────────────────────────────────────────────────────────────────────────

const feature = (win: number, w: number): ScriptRound => ({ w, feature: win, steps: [['Reel 1', 'r', 0, 'reels'], ['Free spin 1', 'f', win, 'freeSpins']] });

describe('the feature', () => {
  it('finds a feature with no floor', async () => {
    // 9 features in 10 pay 1, one pays 200: the mean is 20.9, and 1 in 10 pays half of it.
    const r = await run([feature(1, 9), feature(200, 1)], 30);
    const f = prospect(r).feature!;
    expect(f).toMatchObject({ p10: 1, median: 1, p90: 1, feel: 'explosive' });
    expect(f.topShare).toBeCloseTo(200 / 209, 12);
    expect(f.delivers).toBeCloseTo(0.1, 12);
    expect(found(r, 'no-floor')).toMatchObject({ severity: 'warn', metric: 'featureDelivers', value: 0.1 });
    expect(found(r, 'no-ceiling')).toBeUndefined();
    expect(headline(r.modes[0]!)).toMatchObject({ featureTopShare: f.topShare, featureDelivers: f.delivers });
  });

  it('finds a feature with no ceiling', async () => {
    const r = await run([feature(10, 5), feature(12, 5)], 30);
    const f = prospect(r).feature!;
    expect(f).toMatchObject({ p10: 10, median: 10, p90: 12, delivers: 1, feel: 'reliable' });
    expect(f.topShare).toBeCloseTo(12 / 110, 12);
    expect(found(r, 'no-ceiling')).toMatchObject({ severity: 'warn', metric: 'featureTopShare' });
    expect(found(r, 'no-floor')).toBeUndefined();
  });

  it('stays quiet on a feature with both', async () => {
    const r = await run([feature(5, 6), feature(20, 3), feature(200, 1)], 30);
    const f = prospect(r).feature!;
    expect(f).toMatchObject({ p10: 5, median: 5, p90: 20, feel: 'explosive' });
    expect(f.topShare).toBeCloseTo(200 / 290, 12);
    expect(f.delivers).toBeCloseTo(0.4, 12);
    for (const id of ['no-floor', 'no-ceiling']) expect(found(r, id), id).toBeUndefined();
    // The reel stop shows nothing here: its mechanic is dead, and still no finding names the reels.
    expect(prospect(r).channels.find((c) => c.mechanic === 'reels')!.role).toBe('dead');
    expect(found(r, 'dead-mechanic')).toBeUndefined();
  });

  it('says when the 100× win is out of reach early', async () => {
    // 400 rounds pay nothing. One feature pays 150 at its last spin, three pay 5 a spin.
    const spins = (wins: number[], tag: string): ScriptStep[] => {
      const steps: ScriptStep[] = [['Reel 1', 'r', 0, 'reels'], ['Result', `F|start${tag}`, 0, 'base']];
      let paid = 0;
      wins.forEach((win, k) => {
        paid += win;
        steps.push([`Free spin ${k + 1}`, `F|${wins.length - k - 1}${tag}`, paid, 'freeSpins']);
      });
      return steps;
    };
    const game = (tell: boolean): ScriptRound[] => [
      { w: 400, steps: [['Reel 1', 'r', 0, 'reels'], ['Result', 'end', 0, 'base']] },
      { w: 1, feature: 150, steps: spins([0, 0, 0, 150], tell ? '|big' : '') },
      { w: 3, feature: 20, steps: spins([5, 5, 5, 5], tell ? '|small' : '') },
    ];
    // Nothing tells the features apart: the 100× win stays possible until the last spin.
    const open = await run(game(false), 1);
    const p = prospect(open);
    expect(p.dreamCloses).toBe(1);
    // Reel 1 for every round, the result and three spins for each feature, the last spin of the big one.
    expect(p.dreamTime).toBeCloseTo((404 + 4 * 4 + 1) / 824, 12);
    expect(stage(open, 'Reel 1').ceiling).toBe(150);
    expect(found(open, 'dream-closes-early')).toBeUndefined();

    // The result step tells the small features apart: from there the 100× win is gone.
    const told = await run(game(true), 1);
    expect(prospect(told).dreamCloses).toBeCloseTo(0.2, 12);
    expect(prospect(told).dreamTime).toBeCloseTo((404 + 5) / 824, 12);
    expect(found(told, 'dream-closes-early')).toMatchObject({ severity: 'info', metric: 'dreamCloses', value: 0.2 });
    expect(found(told, 'dream-closes-early')!.message).toBe('In the features that stay under 100× the price, the 100× win is out of reach after 20.0% of the round (median).');
  });
});

// ── the default reader ──────────────────────────────────────────────────────────────────

const CONFIG = { schema: 'artubeplate/slot@1', title: 'Tumble test', board: { reels: 5, rows: 3 }, symbols: [{ id: 'A' }, { id: 'S', kind: 'scatter' }], scatter: { symbol: 'S', freeSpins: { 3: 2 } } };
const board = (scatters = 0): string[][] => Array.from({ length: 5 }, (_v, r) => ['A', 'A', r < scatters ? 'S' : 'A']);

/** A base spin and its tumbles: `wins[0]` is the spin, `wins[k]` what refill k pays. */
function tumbleEvents(wins: number[], gameType = 'base'): unknown[] {
  const events: unknown[] = [{ type: 'reveal', gameType, board: board() }];
  wins.forEach((win, k) => {
    if (k > 0) events.push({ type: 'tumbleBoard', multiplier: k });
    if (win > 0) events.push({ type: 'winInfo', totalWin: win, wins: [] });
  });
  return events;
}

/** A game of the artubeplate event contract: rows of `{ w, x, events }`, read by the default reader. */
function eventGame(rows: Array<{ w: number; x: number; events: unknown[] }>, price: number) {
  const lines = rows.map((r, i) => JSON.stringify({ id: i, payoutMultiplier: Math.round(r.x * 100), events: [...r.events, { type: 'finalWin', amount: r.x }] }));
  return scriptedGame(rows.map((r) => ({ w: r.w, steps: [['End', 'end', r.x]] })), price, lines, CONFIG);
}

describe('a cascade game through the default reader', () => {
  // No win (50), a win and an empty refill (30), two wins (15), three wins (5).
  const ROWS = [
    { w: 50, wins: [0] },
    { w: 30, wins: [1, 0] },
    { w: 15, wins: [1, 2, 0] },
    { w: 5, wins: [1, 2, 6, 0] },
  ].map((r) => ({ w: r.w, x: sum(r.wins), events: tumbleEvents(r.wins) }));

  it('makes each refill a numbered link of the chain "Cascade"', async () => {
    const r = await analyzeMath(eventGame(ROWS, 2), { sessions: 0 });
    const m = r.modes[0]!;
    const p = m.prospect!;
    expect(m.events!.unreadableBooks).toBe(0);
    expect(m.events!.unexplainedBooks).toBe(0);
    expect(p.stages.map((s) => s.stage)).toEqual(['Reel 1', 'Reel 2', 'Reel 3', 'Reel 4', 'Reel 5', 'Result', 'Cascade 1', 'Cascade 2', 'Cascade 3']);
    expect(p.stages.filter((s) => s.chain === 'Cascade').map((s) => [s.link, s.mechanic])).toEqual([[1, 'cascade'], [2, 'cascade'], [3, 'cascade']]);

    const chain = p.chains.find((c) => c.name === 'Cascade')!;
    expect(chain).toMatchObject({ mechanic: 'cascade', rounds: 0.5, meanLinks: 1.5, medianLinks: 1, p90Links: 2 });
    expect(chain.links.map((l) => [l.link, l.reach, l.next])).toEqual([[1, 0.5, 0.4], [2, 0.2, 0.25], [3, 0.05, null]]);
    // Refill 1 pays 2 in 20 of the 50 rounds that reach it; refill 2 pays 6 in 5 of 20.
    expect(chain.links.map((l) => l.pays)).toEqual([0.8, 1.5, 0].map((v) => expect.closeTo(v, 12)));

    // The money: 50 of 120 at the result, 70 in the refills.
    const money = Object.fromEntries(p.channels.map((c) => [c.mechanic, c.money]));
    expect(money).toEqual({ reels: 0, base: expect.closeTo(50 / 120, 12), cascade: expect.closeTo(70 / 120, 12) });
    expect(stage(r, 'Reel 1').hope).toBeCloseTo(1.2, 12);
    expect(stage(r, 'Cascade 1').banked + stage(r, 'Cascade 1').hope).toBeCloseTo(120 / 50, 12);
    sharesAddUp(m);
    // No scatter lands: the reel stops carry no news under the default reader, and no finding blames them.
    expect(p.channels.find((c) => c.mechanic === 'reels')!.role).toBe('dead');
    expect(found(r, 'dead-mechanic')).toBeUndefined();
  });

  it('starts the cascades of each free spin as a new run', async () => {
    const free = (spins: number[][]) => {
      const events: unknown[] = [{ type: 'reveal', gameType: 'base', board: board(3) }, { type: 'featureStart', totalSpins: spins.length }];
      spins.forEach((wins, i) => {
        events.push(...tumbleEvents(wins, 'freegame'));
        events.push({ type: 'updateFreeSpin', current: i + 1, total: spins.length });
      });
      return { w: 1, x: sum(spins.flat()), events: [...events, { type: 'freeSpinEnd' }] };
    };
    // Tumbles of 2 refills and none; 1 refill and 2 refills; none at all.
    const r = await analyzeMath(eventGame([free([[1, 2, 0], [0]]), free([[1, 0], [3, 1, 0]]), free([[0], [0]])], 10), { sessions: 0 });
    const p = r.modes[0]!.prospect!;
    expect(p.stages.find((s) => s.stage === 'Free cascade 1')).toMatchObject({ chain: 'Free cascade', link: 1, mechanic: 'cascade' });
    // The free spins run once a round; the cascades between them do not break that run.
    expect(p.chains.find((c) => c.name === 'Free spin')).toMatchObject({ mechanic: 'freeSpins', rounds: 1, meanLinks: 2 });
    // Three runs of cascades in two rounds: 2, 1 and 2 links.
    const cascade = p.chains.find((c) => c.name === 'Free cascade')!;
    expect(cascade.rounds).toBeCloseTo(2 / 3, 12);
    expect(cascade.meanLinks).toBeCloseTo(5 / 3, 12);
    expect(cascade.medianLinks).toBe(2);
    // Link 1 is played 3 times, link 2 twice.
    expect(cascade.links[0]!.next).toBeCloseTo(2 / 3, 12);
  });
});

describe('the time of a cascade', () => {
  const ROWS = [
    { w: 50, x: 0, events: tumbleEvents([0]) },
    { w: 30, x: 1, events: tumbleEvents([1, 0]) },
    { w: 20, x: 3, events: tumbleEvents([1, 2, 0]) },
  ];

  it('adds the seconds of each refill to the round', async () => {
    const game = eventGame(ROWS, 2);
    const mode = game.modes.get('base')!;
    const reader = (await import('../src/analyze')).artubeBookReader(CONFIG);
    expect(DEFAULT_TIMING.cascade).toBe(1.5);
    const t = await buildTable(mode, game.betCredit, reader, { timing: DEFAULT_TIMING });
    expect([...t.seconds]).toEqual([2.5, 2.5 + 1.5, 2.5 + 2 * 1.5]);
    // A timing model without a cascade time gives a refill no time.
    const { cascade: _cascade, ...old } = DEFAULT_TIMING;
    expect([...(await buildTable(mode, game.betCredit, reader, { timing: old })).seconds]).toEqual([2.5, 2.5, 2.5]);
  });

  it('records the cascade time with the other settings, and takes your own', async () => {
    const plain = await analyzeMath(eventGame(ROWS, 2), { sessions: 0 });
    expect(plain.settings.timing).toEqual({ spin: 2.5, respin: 2.5, featureStart: 6, freeSpin: 2.5, cascade: 1.5 });
    const quick = await analyzeMath(eventGame(ROWS, 2), { sessions: 0, timing: { cascade: 0.5 } });
    expect(quick.settings.timing.cascade).toBe(0.5);
    // Shorter refills: more travel in a minute.
    expect(quick.modes[0]!.belief!.thrillPerMinute).toBeGreaterThan(plain.modes[0]!.belief!.thrillPerMinute);
  });
});

describe('a hold and win started by an event', () => {
  /** A base spin that pays 1, coins of 2 and 3 that start the hold, a respin that lands a coin of 1, and the hold total of 6. */
  const HOLD = [
    { type: 'reveal', gameType: 'base', board: board() },
    { type: 'winInfo', totalWin: 1, wins: [] },
    { type: 'holdStart', coins: [{ value: 2 }, { value: 3 }] },
    { type: 'holdSpin', respins: 3, landed: [{ value: 1 }] },
    { type: 'holdSpin', respins: 2, landed: [] },
    { type: 'holdEnd', win: 6 },
  ];

  it('counts the coins that start the feature in the feature win', async () => {
    const r = await analyzeMath(eventGame([{ w: 90, x: 0, events: [{ type: 'reveal', gameType: 'base', board: board() }] }, { w: 10, x: 7, events: HOLD }], 1), { sessions: 0, featureEvent: 'holdStart' });
    const m = r.modes[0]!;
    expect(m.events!.unexplainedBooks).toBe(0);
    expect(m.events!.triggerRate).toBeCloseTo(0.1, 12);
    // The hold pays 6: the 2 and 3 it starts with and the 1 it lands. The line win of 1 is the base game's.
    expect(m.events!.meanFeatureWin).toBeCloseTo(6, 12);
    expect(m.events!.featureShare).toBeCloseTo(6 / 7, 12);
    expect(m.prospect!.feature).toMatchObject({ p10: 6, median: 6, p90: 6 });
    // The coins land with the base spin: the player sees them at the result.
    const result = m.prospect!.stages.find((s) => s.stage === 'Result')!;
    expect(result.banked).toBeCloseTo(0.1 * 6, 12);
    expect(m.prospect!.stages.filter((s) => s.mechanic === 'holdAndWin').map((s) => s.stage)).toEqual(['Hold spin 1', 'Hold spin 2']);
  });
});
