// The feel rules on their own: how a part is sorted into a feel word, the limits and how to move
// them, each finding on a prospect built by hand (it fires on its bad case and stays quiet on a
// healthy one), the console summary, and the reader options a JSON file can carry.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  analyzeMath,
  buildIssues,
  FEEL,
  FEEL_LIMITS,
  FEEL_RULES,
  feelIssues,
  feelLimits,
  feelOf,
  feelOfIssue,
  readerOptionsFromJson,
  renderSummary,
  type AnalysisReport,
  type AnalyzeOptions,
  type ChainProspect,
  type ChannelProspect,
  type ModeReport,
  type ProspectMetrics,
  type StageProspect,
} from '../src/analyze';
import type { IssueDraft } from '../src/analyze/feel';
import { runAnalyze } from '../src/cli/analyze';
import { artifact, onDisk, scriptedGame, scriptedReader, type ScriptRound, type ScriptStep } from './helpers';

const DASHES = /[—–\u00b7\u2022]/;
const words = (s: string): number => s.trim().split(/\s+/).length;

describe('feelOf', () => {
  const base = { spread: 1, topShare: 0.4, blank: 0.2, delivers: 0.5 };

  it('calls a part decided when nothing is left to vary', () => {
    expect(feelOf({ ...base, spread: null })).toBe('decided');
    expect(feelOf({ ...base, spread: 0 })).toBe('decided');
    expect(feelOf({ ...base, open: 0.04 })).toBe('decided');
    expect(feelOf({ ...base, open: 0.05 })).toBe('swingy');
  });

  it('calls it explosive when the top takes most of it or most get nothing', () => {
    expect(feelOf({ ...base, topShare: 0.6 })).toBe('explosive');
    expect(feelOf({ ...base, topShare: 0.59 })).toBe('swingy');
    expect(feelOf({ ...base, blank: 0.7 })).toBe('explosive');
    // Explosive wins over reliable.
    expect(feelOf({ ...base, topShare: 0.7, delivers: 0.9 })).toBe('explosive');
  });

  it('calls it reliable when most get half of the mean and the top takes little', () => {
    expect(feelOf({ ...base, delivers: 0.6, topShare: 0.3 })).toBe('reliable');
    expect(feelOf({ ...base, delivers: 0.6, topShare: null })).toBe('reliable');
    expect(feelOf({ ...base, delivers: 0.6, topShare: 0.35 })).toBe('swingy');
    expect(feelOf({ ...base, delivers: 0.59, topShare: 0.3 })).toBe('swingy');
  });

  it('takes its two limits from the options', () => {
    expect(feelOf({ ...base, topShare: 0.6 }, feelLimits({ explosiveTopShare: 0.8 }))).toBe('swingy');
    expect(feelOf({ ...base, delivers: 0.5, topShare: 0.3 }, feelLimits({ reliableDelivers: 0.5 }))).toBe('reliable');
  });
});

describe('feelLimits', () => {
  it('puts your values over the defaults and ignores what is not a number', () => {
    expect(feelLimits()).toEqual(FEEL_LIMITS);
    expect(feelLimits({ deadSteps: 0.3, cliff: 0.8 })).toEqual({ ...FEEL_LIMITS, deadSteps: 0.3, cliff: 0.8 });
    expect(feelLimits({ deadSteps: Number.NaN, oneJump: Number.POSITIVE_INFINITY, cliff: '0.9' as unknown as number })).toEqual(FEEL_LIMITS);
    // A key that is not a limit is not copied.
    expect(feelLimits({ nonsense: 1 } as unknown as AnalyzeOptions['feel'])).toEqual(FEEL_LIMITS);
    // The defaults stay as they are.
    feelLimits({ deadSteps: 0.9 }).deadSteps = 0.1;
    expect(FEEL_LIMITS.deadSteps).toBe(0.15);
  });
});

const IDS = ['dead-steps', 'one-jump', 'uneven-reveal', 'anticlimax', 'cliff-end', 'chain-rarely-continues', 'chain-always-continues', 'no-floor', 'no-ceiling', 'dream-closes-early', 'spoiler', 'blind-round', 'dead-mechanic', 'all-explosive', 'all-reliable', 'mechanics-stack', 'mechanics-trade', 'little-hope-time'];

describe('FEEL_RULES', () => {
  it('gives each of the 18 findings a short feel line and a knob, in plain text', () => {
    expect(Object.keys(FEEL_RULES).sort()).toEqual([...IDS].sort());
    for (const [id, rule] of Object.entries(FEEL_RULES)) {
      expect(words(rule.feel), id).toBeLessThanOrEqual(12);
      expect(rule.knob.length, id).toBeGreaterThan(20);
      expect(`${rule.feel} ${rule.knob}`, id).not.toMatch(DASHES);
      expect(feelOfIssue(id)).toBe(rule.feel);
    }
    // The feel lines of the other findings follow the same rule.
    for (const [id, feel] of Object.entries(FEEL)) {
      expect(words(feel), id).toBeLessThanOrEqual(12);
      expect(feel, id).not.toMatch(DASHES);
    }
    expect(feelOfIssue('check-T4')).toBe(FEEL.check);
    expect(feelOfIssue('target-deadSteps')).toBe(FEEL.target);
    expect(feelOfIssue('no-such-finding')).toBe('');
  });
});

// ── each rule on a prospect built by hand ───────────────────────────────────────────────

const stage = (name: string, over: Partial<StageProspect> = {}): StageProspect => ({
  stage: name, chain: null, link: null, mechanic: 'base', reach: 1, next: null, banked: 0, hope: 1, spread: 1, blank: 0.3,
  delivers: 0.5, topShare: 0.4, dream: 10, ceiling: 200, open: 1, foresight: 0.3, news: 0.5, feel: 'swingy', remaining: 0.5, ...over,
});

const chain = (over: Partial<ChainProspect> = {}): ChainProspect => ({
  name: 'Free spin', mechanic: 'freeSpins', rounds: 0.02, meanLinks: 1.9, medianLinks: 2, p90Links: 3,
  links: [
    { link: 1, reach: 1, next: 0.6, hope: 2, pays: 1, news: 1, lift: 1 },
    { link: 2, reach: 0.6, next: 0.5, hope: 2, pays: 1, news: 1, lift: 1 },
    { link: 3, reach: 0.3, next: null, hope: 0, pays: 1, news: 1, lift: null },
  ],
  newsCentre: 0.5, moneyCentre: 0.5, lastLinkNews: 0.3, trend: 'flat', feel: 'swingy', ...over,
});

const channel = (mechanic: string, over: Partial<ChannelProspect> = {}): ChannelProspect => ({
  mechanic, rounds: 1, time: 0.5, money: 0.5, news: 0.5, meanPays: 1, spread: 1, blank: 0.3, topShare: 0.4, role: 'both', feel: 'swingy', ...over,
});

/** A prospect that breaks no rule: two early stages that tell something, one chain that ends by chance, a floor and a ceiling. */
function healthy(): ProspectMetrics {
  return {
    stages: [stage('Spin', { mechanic: 'base', remaining: 0.5, foresight: 0.3 }), stage('Free spin 1', { chain: 'Free spin', link: 1, mechanic: 'freeSpins', remaining: 0.25, foresight: 0.5 }), stage('Free spin 2', { chain: 'Free spin', link: 2, mechanic: 'freeSpins', remaining: 0, foresight: null })],
    chains: [chain()],
    channels: [channel('base', { role: 'floor', feel: 'reliable', topShare: 0.2 }), channel('freeSpins', { role: 'ceiling', feel: 'explosive', topShare: 0.7 })],
    pairs: [{ a: 'base', b: 'freeSpins', together: 0.02, correlation: 0.1, varianceShare: 0.05, verdict: 'add' }],
    reveal: [{ rounds: 'All rounds', effectiveSteps: 2.94, evenness: 0.98, points: [{ stage: 'Spin', mechanic: 'base', share: 0.3, released: 0.3 }, { stage: 'Free spin 1', mechanic: 'freeSpins', share: 0.3, released: 0.6 }, { stage: 'Free spin 2', mechanic: 'freeSpins', share: 0.4, released: 1 }] }],
    deadSteps: 0.05,
    hopeTime: 0.05,
    dreamTime: 0.1,
    dreamCloses: 0.6,
    feature: { p10: 2, median: 10, p90: 40, topShare: 0.4, delivers: 0.5, feel: 'swingy' },
  };
}

/** A mode around a prospect. The rules read the prospect and the tail of the payout, nothing else. */
const mode = (p: ProspectMetrics, tail100 = 0.1): ModeReport => ({ name: 'base', prospect: p, payout: { tail: [{ x: 100, share: tail100, probability: 0.001 }] } }) as unknown as ModeReport;

/** The healthy prospect with one change. */
function bent(change: (p: ProspectMetrics) => void): ProspectMetrics {
  const p = healthy();
  change(p);
  return p;
}

const run = (p: ProspectMetrics, limits = FEEL_LIMITS, tail100?: number): IssueDraft[] => feelIssues(mode(p, tail100), limits);
const ids = (p: ProspectMetrics, limits = FEEL_LIMITS, tail100?: number): string[] => run(p, limits, tail100).map((d) => d.id);
const one = (p: ProspectMetrics, id: string, tail100?: number): IssueDraft => {
  const list = run(p, FEEL_LIMITS, tail100).filter((d) => d.id === id);
  expect(list, id).toHaveLength(1);
  return list[0]!;
};

describe('feelIssues on a prospect built by hand', () => {
  it('finds nothing on a healthy prospect, or without a prospect', () => {
    expect(run(healthy())).toEqual([]);
    expect(feelIssues({ name: 'base', prospect: null } as unknown as ModeReport)).toEqual([]);
  });

  it('dead-steps: more than 15% of the steps after the result is decided', () => {
    expect(ids(bent((p) => (p.deadSteps = 0.15)))).toEqual([]);
    expect(one(bent((p) => (p.deadSteps = 0.2)), 'dead-steps')).toMatchObject({ severity: 'warn', metric: 'deadSteps', value: 0.2, expected: 'at most 15.0%', message: '20.0% of the steps are played after the result of the round is decided.' });
  });

  it('one-jump: one step releases more than 70% of the variance', () => {
    const jump = (share: number) => (p: ProspectMetrics) => {
      const rest = (1 - share) / 2;
      p.reveal[0]!.points = p.reveal[0]!.points.map((x, i) => ({ ...x, share: i === 1 ? share : rest }));
    };
    expect(ids(bent(jump(0.7)))).toEqual([]);
    expect(one(bent(jump(0.8)), 'one-jump')).toMatchObject({ severity: 'warn', metric: 'revealShare', value: 0.8, where: { kind: 'stage', name: 'Free spin 1' }, message: 'The step "Free spin 1" releases 80.0% of the variance of the round.' });
    // A curve of two steps is too short to call.
    expect(ids(bent((p) => (p.reveal[0]!.points = [{ stage: 'Spin', mechanic: 'base', share: 0.1, released: 0.1 }, { stage: 'Result', mechanic: 'base', share: 0.9, released: 1 }])))).toEqual([]);
    // The feature rounds are read first when the mode has them.
    const feature = bent((p) => p.reveal.push({ rounds: 'Feature rounds', effectiveSteps: 1.2, evenness: 0.4, points: p.reveal[0]!.points.map((x, i) => ({ ...x, share: i === 2 ? 0.9 : 0.05 })) }));
    expect(one(feature, 'one-jump')).toMatchObject({ where: { kind: 'stage', name: 'Free spin 2' }, message: 'The step "Free spin 2" releases 90.0% of the variance of the feature rounds.' });
  });

  it('uneven-reveal: the variance comes out in fewer steps than there are, and no single jump', () => {
    const uneven = bent((p) => {
      p.reveal[0]!.evenness = 0.3;
      p.reveal[0]!.effectiveSteps = 0.9;
    });
    expect(one(uneven, 'uneven-reveal')).toMatchObject({ severity: 'info', metric: 'evenness', value: 0.3, message: 'The variance of the round comes out as if in 0.9 equal steps, and 3 steps release some: evenness 0.3.' });
    expect(ids(bent((p) => (p.reveal[0]!.evenness = 0.35)))).toEqual([]);
    // One jump says it already.
    const both = bent((p) => {
      p.reveal[0]!.evenness = 0.3;
      p.reveal[0]!.points[1]!.share = 0.8;
    });
    expect(ids(both)).toEqual(['one-jump']);
  });

  it('anticlimax: a chain of 3 links or more whose news falls and sits early', () => {
    expect(one(bent((p) => Object.assign(p.chains[0]!, { trend: 'falling', newsCentre: 0.3 })), 'anticlimax')).toMatchObject({ severity: 'warn', metric: 'newsCentre', value: 0.3, where: { kind: 'chain', name: 'Free spin' } });
    expect(ids(bent((p) => Object.assign(p.chains[0]!, { trend: 'falling', newsCentre: 0.35 })))).toEqual([]);
    expect(ids(bent((p) => Object.assign(p.chains[0]!, { trend: 'flat', newsCentre: 0.1 })))).toEqual([]);
    expect(ids(bent((p) => Object.assign(p.chains[0]!, { trend: 'falling', newsCentre: 0.1, links: p.chains[0]!.links.slice(0, 2) })))).toEqual([]);
  });

  it('cliff-end: the last link brings more than 60% of the news', () => {
    expect(ids(bent((p) => (p.chains[0]!.lastLinkNews = 0.6)))).toEqual([]);
    expect(one(bent((p) => (p.chains[0]!.lastLinkNews = 0.9)), 'cliff-end')).toMatchObject({ severity: 'warn', where: { kind: 'chain', name: 'Free spin' }, message: 'The last link of the chain "Free spin" brings 90.0% of the news of the chain.' });
    expect(ids(bent((p) => (p.chains[0]!.lastLinkNews = null)))).toEqual([]);
  });

  it('chain-rarely-continues: a second link in fewer than 10% of the cases', () => {
    const rare = (p: ProspectMetrics) => (p.chains[0]!.links[0]!.next = 0.05);
    expect(one(bent(rare), 'chain-rarely-continues')).toMatchObject({ severity: 'info', metric: 'next', value: 0.05, where: { kind: 'chain', name: 'Free spin' } });
    expect(ids(bent((p) => (p.chains[0]!.links[0]!.next = 0.1)))).toEqual([]);
    // A chain in fewer than 1% of the rounds, and the reel stops, are not called.
    expect(ids(bent((p) => (rare(p), (p.chains[0]!.rounds = 0.005))))).toEqual([]);
    expect(ids(bent((p) => (rare(p), (p.chains[0]!.mechanic = 'reels'))))).toEqual([]);
  });

  it('chain-always-continues: one more link in more than 97% of the cases', () => {
    const always = (p: ProspectMetrics) => p.chains[0]!.links.forEach((l) => l.next !== null && (l.next = 1));
    expect(one(bent(always), 'chain-always-continues')).toMatchObject({ severity: 'info', value: 1, expected: 'at most 97.0%', where: { kind: 'chain', name: 'Free spin' } });
    expect(ids(bent((p) => (always(p), (p.chains[0]!.mechanic = 'reels'))))).toEqual([]);
    // A chain of one fixed length is a countdown on screen, not a chance: 40 free spins, no retrigger.
    const countdown = (p: ProspectMetrics) => {
      const links = Array.from({ length: 40 }, (_, i) => ({ link: i + 1, reach: 1, next: i < 39 ? 1 : null, hope: 1, pays: 1, news: 1, lift: i < 39 ? 1 : null }));
      Object.assign(p.chains[0]!, { meanLinks: 40, medianLinks: 40, p90Links: 40, links });
    };
    expect(ids(bent(countdown))).toEqual([]);
    // The same chain with a rare retrigger is no countdown any more.
    expect(one(bent((p) => (countdown(p), (p.chains[0]!.meanLinks = 40.4))), 'chain-always-continues')).toBeDefined();
    // The links are weighed by reach: 1 × 1 and 0.6 × 0.9 over 1.6 is 96.25%.
    expect(ids(bent((p) => ((p.chains[0]!.links[0]!.next = 1), (p.chains[0]!.links[1]!.next = 0.9))))).toEqual([]);
  });

  it('no-floor: an explosive feature where fewer than 25% pay half of the mean', () => {
    const floorless = (delivers: number, feel: ProspectMetrics['stages'][number]['feel']) => (p: ProspectMetrics) => Object.assign(p.feature!, { delivers, feel, topShare: 0.8 });
    expect(one(bent(floorless(0.2, 'explosive')), 'no-floor')).toMatchObject({ severity: 'warn', metric: 'featureDelivers', value: 0.2, message: 'The feature is explosive, and 20.0% of the features pay half of the mean feature or more.' });
    expect(ids(bent(floorless(0.25, 'explosive')))).toEqual([]);
    expect(ids(bent(floorless(0.2, 'swingy')))).toEqual([]);
    expect(ids(bent((p) => (p.feature = null)))).toEqual([]);
  });

  it('no-ceiling: the top 10% take under 25% and 9 in 10 stay under 3 times the median', () => {
    expect(one(bent((p) => Object.assign(p.feature!, { topShare: 0.2, p90: 25 })), 'no-ceiling')).toMatchObject({ severity: 'warn', metric: 'featureTopShare', value: 0.2, message: 'The best 10% of the features take 20.0% of the feature money, and 9 features in 10 pay 25× or less (the median is 10×).' });
    expect(ids(bent((p) => Object.assign(p.feature!, { topShare: 0.2, p90: 30 })))).toEqual([]);
    expect(ids(bent((p) => Object.assign(p.feature!, { topShare: 0.25, p90: 25 })))).toEqual([]);
  });

  it('dream-closes-early: the 100× win is gone before 40% of the feature', () => {
    expect(one(bent((p) => (p.dreamCloses = 0.3)), 'dream-closes-early')).toMatchObject({ severity: 'info', value: 0.3, expected: '40.0% or more' });
    expect(ids(bent((p) => (p.dreamCloses = 0.4)))).toEqual([]);
    expect(ids(bent((p) => (p.dreamCloses = null)))).toEqual([]);
  });

  it('spoiler: a stage tells 90% of the rest with half of the round to come', () => {
    const spoil = bent((p) => (p.stages[0]!.foresight = 0.95));
    expect(one(spoil, 'spoiler')).toMatchObject({ severity: 'info', metric: 'foresight', value: 0.95, where: { kind: 'stage', name: 'Spin' }, message: 'After "Spin" the screen explains 95.0% of what the round still pays, with 50.0% of its steps still to come.' });
    expect(ids(bent((p) => Object.assign(p.stages[0]!, { foresight: 0.95, remaining: 0.4 })))).toEqual([]);
    expect(ids(bent((p) => Object.assign(p.stages[0]!, { foresight: 0.95, reach: 0.005 })))).toEqual([]);
    // The first such stage in play order is named, once.
    const twice = bent((p) => Object.assign(p.stages[1]!, { foresight: 0.95, remaining: 0.6 }) && (p.stages[0]!.foresight = 0.92));
    expect(one(twice, 'spoiler').where).toEqual({ kind: 'stage', name: 'Spin' });
  });

  it('blind-round: no early step tells 10% of the rest', () => {
    const blind = bent((p) => p.stages.forEach((s) => s.foresight !== null && (s.foresight = 0.05)));
    expect(one(blind, 'blind-round')).toMatchObject({ severity: 'info', value: 0.05, message: 'No step before the last explains more than 5.00% of what the round still pays.' });
    expect(one(blind, 'blind-round').where).toBeUndefined();
    // One early stage is too few to call.
    expect(ids(bent((p) => ((p.stages[0]!.foresight = 0.05), (p.stages[1]!.remaining = 0.01))))).toEqual([]);
  });

  it('dead-mechanic: a mechanic with 10% of the steps and no money or news', () => {
    const dead = (mechanic: string, time: number) => (p: ProspectMetrics) => p.channels.push(channel(mechanic, { time, money: 0, news: 0, meanPays: 0, role: 'dead', feel: 'decided' }));
    expect(one(bent(dead('intro', 0.1)), 'dead-mechanic')).toMatchObject({ severity: 'warn', metric: 'channelTime', where: { kind: 'mechanic', name: 'intro' }, message: 'The mechanic "intro" takes 10.0% of the steps and brings 0% of the money and 0% of the news.' });
    expect(ids(bent(dead('intro', 0.09)))).toEqual([]);
    expect(ids(bent(dead('reels', 0.6)))).toEqual([]);
  });

  it('all-explosive: every mechanic that pays is explosive', () => {
    expect(one(bent((p) => (p.channels[0]!.feel = 'explosive')), 'all-explosive')).toMatchObject({ severity: 'warn', value: 2, message: 'All 2 mechanics that pay are explosive: base (the best 10% of its rounds take 20.0%), freeSpins (the best 10% of its rounds take 70.0%).' });
    // A trace of money does not make a mechanic one that pays: one explosive mechanic is not all.
    expect(ids(bent((p) => (p.channels[0]!.money = 0.01)))).toEqual([]);
  });

  it('all-reliable: every mechanic that pays is reliable and the 100× tail holds under 2%', () => {
    const steady = bent((p) => (p.channels[1]!.feel = 'reliable'));
    expect(one(steady, 'all-reliable', 0.01)).toMatchObject({ severity: 'info', metric: 'tail100', value: 0.01 });
    expect(ids(steady, FEEL_LIMITS, 0.02)).toEqual([]);
  });

  it('mechanics-stack: two mechanics that pay together and add 20% of the variance', () => {
    const stack = (share: number) => (p: ProspectMetrics) => Object.assign(p.pairs[0]!, { correlation: 0.5, varianceShare: share, verdict: 'stack' });
    expect(one(bent(stack(0.2)), 'mechanics-stack')).toMatchObject({ severity: 'info', value: 0.2, where: { kind: 'pair', name: 'base + freeSpins' }, message: '"base" and "freeSpins" pay in the same rounds (correlation 0.5), which adds 20.0% of the variance of the payout.' });
    expect(ids(bent(stack(0.19)))).toEqual([]);
  });

  it('mechanics-trade: two mechanics that pay in turn and take away 10% of the variance', () => {
    const trade = (share: number) => (p: ProspectMetrics) => Object.assign(p.pairs[0]!, { correlation: -0.5, varianceShare: share, verdict: 'trade' });
    expect(one(bent(trade(-0.1)), 'mechanics-trade')).toMatchObject({ severity: 'info', value: -0.1, where: { kind: 'pair', name: 'base + freeSpins' }, message: '"base" pays when "freeSpins" does not (correlation -0.5), which takes away variance equal to 10.0% of the variance of the payout.' });
    expect(ids(bent(trade(-0.09)))).toEqual([]);
    // The rounds with both trade, but over all rounds the pair adds variance: nothing is taken away.
    expect(ids(bent(trade(0.3)))).toEqual([]);
  });

  it('little-hope-time: under 1% of the steps with the round worth twice its start and still open', () => {
    expect(one(bent((p) => (p.hopeTime = 0.005)), 'little-hope-time')).toMatchObject({ severity: 'info', value: 0.005, expected: '1.00% or more' });
    expect(ids(bent((p) => (p.hopeTime = 0.01)))).toEqual([]);
  });

  it('writes every finding with a message, a feel and a knob, and names the part where there is one', () => {
    // Everything wrong at once.
    const worst = bent((p) => {
      p.deadSteps = 0.5;
      p.hopeTime = 0;
      p.dreamCloses = 0.1;
      p.stages[0]!.foresight = 0.95;
      p.reveal[0]!.points[1]!.share = 0.9;
      Object.assign(p.chains[0]!, { trend: 'falling', newsCentre: 0.1, lastLinkNews: 0.9 });
      p.chains[0]!.links.forEach((l) => l.next !== null && (l.next = 1));
      p.chains.push(chain({ name: 'Pick', mechanic: 'pick', links: [{ link: 1, reach: 1, next: 0.02, hope: 1, pays: 1, news: 1, lift: 1 }, { link: 2, reach: 0.02, next: null, hope: 0, pays: 1, news: 1, lift: null }] }));
      Object.assign(p.feature!, { feel: 'explosive', delivers: 0.1, topShare: 0.2, p90: 12 });
      p.channels[0]!.feel = 'explosive';
      p.channels.push(channel('intro', { time: 0.2, money: 0, news: 0, role: 'dead', feel: 'decided' }));
      p.pairs.push({ a: 'base', b: 'pick', together: 0.5, correlation: 0.8, varianceShare: 0.4, verdict: 'stack' }, { a: 'freeSpins', b: 'pick', together: 0.5, correlation: -0.8, varianceShare: -0.4, verdict: 'trade' });
    });
    const list = run(worst);
    const parts: Record<string, string> = { 'one-jump': 'stage', anticlimax: 'chain', 'cliff-end': 'chain', 'chain-rarely-continues': 'chain', 'chain-always-continues': 'chain', spoiler: 'stage', 'dead-mechanic': 'mechanic', 'mechanics-stack': 'pair', 'mechanics-trade': 'pair' };
    expect(new Set(list.map((d) => d.id))).toEqual(new Set(IDS.filter((id) => !['uneven-reveal', 'blind-round', 'all-reliable'].includes(id))));
    for (const d of list) {
      expect(d.message.length, d.id).toBeGreaterThan(20);
      expect(d.message, d.id).toMatch(/\.$/);
      expect(`${d.message} ${d.feel} ${d.knob} ${d.expected ?? ''}`, d.id).not.toMatch(DASHES);
      expect(d.feel, d.id).toBe(FEEL_RULES[d.id]!.feel);
      expect(d.knob, d.id).toBe(FEEL_RULES[d.id]!.knob);
      if (parts[d.id]) expect(d.where?.kind, d.id).toBe(parts[d.id]);
      else expect(d.where, d.id).toBeUndefined();
    }
  });

  it('moves each rule with its limit', () => {
    const p = bent((x) => {
      x.deadSteps = 0.2;
      x.reveal[0]!.points[1]!.share = 0.8;
      x.chains[0]!.lastLinkNews = 0.7;
      x.dreamCloses = 0.3;
      x.hopeTime = 0.005;
    });
    expect(ids(p).sort()).toEqual(['cliff-end', 'dead-steps', 'dream-closes-early', 'little-hope-time', 'one-jump']);
    expect(ids(p, feelLimits({ deadSteps: 0.25, oneJump: 0.85, cliff: 0.75, dreamCloses: 0.25, hopeTime: 0.001 }))).toEqual([]);
    const strict = feelLimits({ chainNextLow: 0.7, chainNextHigh: 0.5, spoiler: 0.3, evenness: 0.99 });
    expect(ids(healthy(), strict).sort()).toEqual(['chain-always-continues', 'chain-rarely-continues', 'spoiler', 'uneven-reveal']);
    expect(one(bent((x) => (x.deadSteps = 0.2)), 'dead-steps').expected).toBe('at most 15.0%');
    expect(run(bent((x) => (x.deadSteps = 0.4)), feelLimits({ deadSteps: 0.3 }))[0]!.expected).toBe('at most 30.0%');
  });
});

// ── the limits through analyzeMath and buildIssues ──────────────────────────────────────

const reels = (second: string, x: number): ScriptStep[] => [['Reel 1', 'r1', 0, 'reels'], ['Reel 2', second, 0, 'reels'], ['Result', 'end', x, 'base']];
/** Reel 2 decides the bonus of 50: one jump, a cliff at the end of the reels, a feature with no ceiling. */
const JUMP: ScriptRound[] = [
  { w: 8, steps: reels('none', 0) },
  { w: 1, steps: reels('none', 2) },
  { w: 1, feature: 50, steps: reels('bonus', 50) },
];
/** Reel 1 shows the payout of 0 or 4, and three steps follow. */
const decided = (x: number): ScriptRound => ({ w: 1, steps: [['Reel 1', `r1|x${x}`, 0, 'reels'], ['Reel 2', `r2|x${x}`, 0, 'reels'], ['Reel 3', `r3|x${x}`, 0, 'reels'], ['Result', 'end', x, 'base']] });
const DECIDED: ScriptRound[] = [...Array.from({ length: 20 }, () => decided(0)), ...Array.from({ length: 20 }, () => decided(4))];
const feature = (win: number, w: number): ScriptRound => ({ w, feature: win, steps: [['Reel 1', 'r', 0, 'reels'], ['Free spin 1', 'f', win, 'freeSpins']] });

const analyze = (rounds: ScriptRound[], price: number, options: AnalyzeOptions = {}): Promise<AnalysisReport> => analyzeMath(scriptedGame(rounds, price), { reader: scriptedReader, sessions: 0, ...options });
const has = (r: AnalysisReport, id: string): boolean => r.issues.some((i) => i.id === id);

describe('the feel limits of AnalyzeOptions', () => {
  it('silence a finding when the limit is moved past its number', async () => {
    const plain = await analyze(JUMP, 10);
    expect(['one-jump', 'cliff-end', 'no-ceiling'].filter((id) => has(plain, id))).toEqual(['one-jump', 'cliff-end', 'no-ceiling']);
    const loose = await analyze(JUMP, 10, { feel: { oneJump: 1, cliff: 1 } });
    expect(has(loose, 'one-jump')).toBe(false);
    expect(has(loose, 'cliff-end')).toBe(false);
    expect(has(loose, 'no-ceiling')).toBe(true);
    // The prospect itself does not move: only the rules read the limits.
    expect(loose.modes[0]!.prospect!.reveal).toEqual(plain.modes[0]!.prospect!.reveal);
  });

  it('change the feel words of the prospect', async () => {
    // Features of 5 (6 in 10), 20 (3 in 10) and 200: the best 10% take 69% of the money.
    const rounds = [feature(5, 6), feature(20, 3), feature(200, 1)];
    expect((await analyze(rounds, 30)).modes[0]!.prospect!.feature!.feel).toBe('explosive');
    expect((await analyze(rounds, 30, { feel: { explosiveTopShare: 0.7 } })).modes[0]!.prospect!.feature!.feel).toBe('swingy');
    // Features of 10 and 12: all deliver, so the feature is reliable until 100% is not enough.
    const even = [feature(10, 5), feature(12, 5)];
    expect((await analyze(even, 30)).modes[0]!.prospect!.feature!.feel).toBe('reliable');
    expect((await analyze(even, 30, { feel: { reliableDelivers: 1.01 } })).modes[0]!.prospect!.feature!.feel).toBe('swingy');
  });

  it('are recorded in the report settings', async () => {
    expect((await analyze(JUMP, 10)).settings.feel).toEqual(FEEL_LIMITS);
    expect((await analyze(JUMP, 10, { feel: { oneJump: 1, cliff: Number.NaN } })).settings.feel).toEqual({ ...FEEL_LIMITS, oneJump: 1 });
  });

  it('reach buildIssues, next to the targets on the new headline numbers', async () => {
    const r = await analyze(DECIDED, 4);
    const m = r.modes[0]!;
    expect(r.issues.find((i) => i.id === 'dead-steps')).toMatchObject({ severity: 'warn', mode: 'base', value: 0.75, feel: FEEL_RULES['dead-steps']!.feel, knob: FEEL_RULES['dead-steps']!.knob });
    expect(buildIssues([m]).some((i) => i.id === 'dead-steps')).toBe(true);
    expect(buildIssues([m], {}, { deadSteps: 0.8 }).some((i) => i.id === 'dead-steps')).toBe(false);
    const target = buildIssues([m], { deadSteps: { max: 0.5 }, 'other.hopeTime': { min: 0.5 } }).filter((i) => i.id.startsWith('target-'));
    expect(target).toEqual([expect.objectContaining({ id: 'target-deadSteps', severity: 'warn', value: 0.75, expected: 'your target: at most 50.0%', feel: FEEL.target })]);
    // Through the options, the same.
    const both = await analyze(DECIDED, 4, { feel: { deadSteps: 0.8 }, targets: { 'base.deadSteps': { max: 0.5 } } });
    expect(has(both, 'dead-steps')).toBe(false);
    expect(has(both, 'target-deadSteps')).toBe(true);
    // Warnings come before infos, and each finding carries its feel.
    const ranks = r.issues.map((i) => ({ error: 0, warn: 1, info: 2 })[i.severity]);
    expect(ranks).toEqual([...ranks].sort());
    for (const i of r.issues) expect(i.feel, i.id).toBeTruthy();
  });
});

// ── the console summary ─────────────────────────────────────────────────────────────────

describe('the summary', () => {
  it('fits one screen: the verdict, three fixes, the headline numbers, the coverage problems', async () => {
    const r = await analyze(JUMP, 10);
    const o = r.overview!;
    const text = renderSummary(r);
    const lines = text.split('\n');
    expect(text).not.toMatch(DASHES);
    expect(lines.length).toBeLessThanOrEqual(60);
    expect(lines.find((l) => l.includes(o.verdict.title))).toContain(o.verdict.summary);
    // One line for each mode on what it feels like.
    expect(lines.some((l) => l.startsWith('  base') && l.includes(o.verdict.profile[0]!.text))).toBe(true);
    // A fix is three lines: what is wrong, what the player feels, what to change.
    expect(o.fixes.length).toBeGreaterThan(3);
    expect(lines).toContain(`What to fix (first 3 of ${o.fixes.length})`);
    o.fixes.slice(0, 3).forEach((f, n) => {
      const at = lines.findIndex((l) => l.startsWith(`  ${n + 1} ▲ ${f.wrong}`) || l.startsWith(`  ${n + 1} ✕ ${f.wrong}`));
      expect(at, f.id).toBeGreaterThan(0);
      expect(lines[at + 1]).toBe(`      feels: ${f.feels}`);
      expect(lines[at + 2]).toBe(`      change: ${f.change}`);
    });
    // The fourth fix and the ones after it wait in the report.
    const shown = text.slice(text.indexOf('What to fix'), text.indexOf('Headline numbers'));
    expect(shown.match(/^ {6}change: /gm)).toHaveLength(3);
    expect(lines).toContain(`  ${o.fixes.length - 3} more in the report (--verbose lists them here).`);
    // Every headline number, with the line that says what it means.
    for (const n of o.core) {
      const at = lines.findIndex((l) => l.startsWith(`  ${n.label} `));
      expect(at, n.id).toBeGreaterThan(0);
      expect(lines[at]).toContain(n.values[0]!.text);
      expect(lines[at]!.endsWith(n.range)).toBe(true);
      expect(lines[at + 1]).toBe(`    ${n.means}`);
    }
    // The coverage: a tally, then only the lines that do not pass.
    const count = (s: string): number => o.coverage.filter((c) => c.status === s).length;
    expect(lines.find((l) => l.startsWith('Coverage'))).toContain(`${count('pass')} pass, ${count('warn')} warn, ${count('fail')} fail`);
    for (const c of o.coverage) expect(text.includes(`${c.label} (`), c.id).toBe(c.status !== 'pass');
    // The notes are a count.
    const infos = r.issues.filter((i) => i.severity === 'info');
    expect(infos.length).toBeGreaterThan(1);
    expect(lines).toContain(`Also noted: ${infos.length} smaller findings, in the report.`);
    for (const i of infos) expect(text, i.id).not.toContain(i.message);
  });

  it('prints everything with verbose: every fix, each explanation, every coverage line, the notes', async () => {
    const r = await analyze(JUMP, 10);
    const o = r.overview!;
    const text = renderSummary(r, undefined, { verbose: true });
    const lines = text.split('\n');
    expect(text).not.toMatch(DASHES);
    expect(lines).toContain(`What to fix (${o.fixes.length})`);
    for (const f of o.fixes) expect(text, f.id).toContain(f.wrong);
    for (const n of o.core) {
      expect(lines, n.id).toContain(`    healthy: ${n.healthy}`);
      expect(lines, n.id).toContain(`    when off: ${n.feels}`);
      expect(lines, n.id).toContain(`    lever: ${n.lever}`);
      expect(lines, n.id).toContain(`    base: ${n.values[0]!.note}`);
    }
    for (const c of o.coverage) expect(text, c.id).toContain(`${c.label} (`);
    const infos = r.issues.filter((i) => i.severity === 'info');
    expect(lines).toContain(`Also noted (${infos.length})`);
    for (const i of infos) expect(lines, i.id).toContain(`  - base ${i.message}`);
  });

  it('says nothing to fix when there is nothing, and keeps a fix without a feel line to two lines', async () => {
    const r = await analyze(JUMP, 10);
    // A report without its overview (one of version 2) gets one built from its modes and findings.
    const clean = renderSummary({ ...r, issues: [], overview: undefined });
    expect(clean).toContain('Nothing to fix.');
    expect(clean).not.toContain('What to fix');
    expect(clean).not.toContain('Also noted');
    const info = r.issues.find((i) => i.severity === 'info')!;
    const bare = renderSummary({ ...r, issues: [{ ...info, severity: 'warn', feel: undefined }], overview: undefined }).split('\n');
    expect(bare).toContain('What to fix (1)');
    const at = bare.indexOf(`  1 ▲ ${info.message} [base]`);
    expect(at).toBeGreaterThan(0);
    expect(bare[at + 1]).toBe(`      change: ${info.knob}`);
  });

  it('measures the prospect the report folds away: the feature, each chain, each mechanic', async () => {
    const p = (await analyze(JUMP, 10)).modes[0]!.prospect!;
    expect(p.deadSteps).toBe(0);
    expect(p.hopeTime).toBeCloseTo(1 / 30, 6);
    expect(p.feature).toMatchObject({ feel: 'decided', p10: 50, median: 50, p90: 50 });
    expect(p.chains.find((c) => c.name === 'Reel')).toMatchObject({ meanLinks: 2, trend: 'rising' });
    // The reels pay nothing: their role says what they do.
    expect(p.channels.find((c) => c.mechanic === 'reels')).toMatchObject({ role: 'pace', money: 0 });
    expect(p.channels.find((c) => c.mechanic === 'base')).toMatchObject({ role: 'floor', feel: 'explosive', money: 1 });
  });

  it('sorts a pair of mechanics into stack, trade or add', async () => {
    const pair = (a: number, b: number, k: number): ScriptRound[] => Array.from({ length: k }, () => ({ w: 1, steps: [['Wilds', `w${a > 0 ? 1 : 0}`, a, 'wilds'], ['Coins', 'end', a + b, 'coins']] as ScriptStep[] }));
    const stack = (await analyze([...pair(0, 0, 15), ...pair(10, 10, 15)], 20)).modes[0]!.prospect!.pairs;
    expect(stack).toHaveLength(1);
    expect(stack[0]).toMatchObject({ a: 'wilds', b: 'coins', verdict: 'stack' });
    expect(stack[0]!.correlation).toBeCloseTo(1, 9);
    expect(stack[0]!.varianceShare).toBeCloseTo(0.5, 9);
    const add = (await analyze([...pair(0, 0, 8), ...pair(10, 0, 8), ...pair(0, 10, 8), ...pair(10, 10, 8)], 20)).modes[0]!.prospect!.pairs;
    expect(add[0]?.verdict ?? 'add').toBe('add');
  });
});

// ── reader options from a file ──────────────────────────────────────────────────────────

describe('readerOptionsFromJson', () => {
  it('reads every option', () => {
    const o = readerOptionsFromJson({ scatter: 'S', triggerCount: 3, scatterReels: [0, 2, 4], featureEvent: ['featureStart', 'bonusStart'], featureState: { field: 'mult' }, reels: 5, rows: 3, stepEvents: { coinLand: { label: 'Coin', mechanic: 'coins', group: 'Coins', fact: ['value', 'kind'], money: 'value', total: 'sum' }, tumbleBoard: false } });
    expect(o).toMatchObject({ scatter: 'S', triggerCount: 3, scatterReels: [0, 2, 4], featureEvent: ['featureStart', 'bonusStart'], reels: 5, rows: 3, stepEvents: { coinLand: { label: 'Coin', mechanic: 'coins', group: 'Coins', fact: ['value', 'kind'], money: 'value', total: 'sum' }, tumbleBoard: false } });
    expect(typeof o.featureState).toBe('function');
    expect((o.featureState as (reveal: Record<string, unknown>) => string)({ mult: 'x2' })).toBe('x2');
    expect(readerOptionsFromJson({ featureState: 'none', featureEvent: 'bonus' })).toEqual({ featureState: 'none', featureEvent: 'bonus' });
    expect(readerOptionsFromJson({})).toEqual({});
  });

  it('refuses a bad file with one line that names the field', () => {
    const cases: Array<[unknown, RegExp]> = [
      [null, /must hold one JSON object/],
      [[1, 2], /must hold one JSON object/],
      ['scatter', /must hold one JSON object/],
      [{ scatters: 'S' }, /"scatters" is not a reader option \(the options are: scatter, triggerCount/],
      [{ scatter: '' }, /"scatter" must be a text that is not empty/],
      [{ triggerCount: 0 }, /"triggerCount" must be a whole number of 1 or more/],
      [{ reels: 2.5 }, /"reels" must be a whole number of 1 or more/],
      [{ rows: '3' }, /"rows" must be a whole number/],
      [{ scatterReels: [] }, /"scatterReels" must be a list of reel numbers/],
      [{ scatterReels: [0, -1] }, /"scatterReels" must be a whole number of 0 or more/],
      [{ featureEvent: 3 }, /"featureEvent" must be an event type or a list/],
      [{ featureEvent: ['a', ''] }, /"featureEvent" must be a text/],
      [{ featureState: 'yes' }, /"featureState" must be "auto", "none" or \{ "field"/],
      [{ featureState: { field: 'mult', extra: 1 } }, /"featureState" must be/],
      [{ stepEvents: 'coin' }, /"stepEvents" must be an object/],
      [{ stepEvents: { reveal: { label: 'Board' } } }, /"stepEvents.reveal": the reader always reads "reveal" itself/],
      [{ stepEvents: { coinLand: 'yes' } }, /"stepEvents.coinLand" must be false or an object/],
      [{ stepEvents: { coinLand: { label: 'Coin', colour: 'gold' } } }, /"stepEvents.coinLand.colour" is not a field of a step event/],
      [{ stepEvents: { coinLand: { fact: 'value' } } }, /"stepEvents.coinLand" needs a "label"/],
      [{ stepEvents: { coinLand: { label: 'Coin', fact: [] } } }, /"stepEvents.coinLand.fact" must be a field name or a list/],
      [{ stepEvents: { coinLand: { label: 3 } } }, /"stepEvents.coinLand.label" must be a text/],
    ];
    for (const [data, message] of cases) {
      let error: unknown;
      try {
        readerOptionsFromJson(data);
      } catch (err) {
        error = err;
      }
      expect(error, JSON.stringify(data)).toBeInstanceOf(Error);
      expect((error as Error).message, JSON.stringify(data)).toMatch(message);
      expect((error as Error).message).not.toContain('\n');
      expect((error as Error).message).not.toMatch(DASHES);
    }
  });
});

// ── the command: --reader and --verbose ─────────────────────────────────────────────────

const CONFIG = { schema: 'artubeplate/slot@1', title: 'Tumble test', board: { reels: 5, rows: 3 }, symbols: [{ id: 'A' }, { id: 'S', kind: 'scatter' }], scatter: { symbol: 'S', freeSpins: { 3: 2 } } };
const BOARD = Array.from({ length: 5 }, () => ['A', 'A', 'A']);

/** A cascade game on disk: the spin pays wins[0], refill k pays wins[k]. Price 2. */
function tumbleSet(): string {
  const rows = [
    { w: 50, wins: [0] },
    { w: 30, wins: [1, 0] },
    { w: 15, wins: [1, 2, 0] },
    { w: 5, wins: [1, 2, 6, 0] },
  ];
  const books = rows.map((r, id) => {
    const events: unknown[] = [{ type: 'reveal', gameType: 'base', board: BOARD }];
    r.wins.forEach((win, k) => {
      if (k > 0) events.push({ type: 'tumbleBoard', multiplier: k });
      if (win > 0) events.push({ type: 'winInfo', totalWin: win, wins: [] });
    });
    const x = r.wins.reduce((s, v) => s + v, 0);
    events.push({ type: 'finalWin', amount: x });
    return JSON.stringify({ id, payoutMultiplier: x * 100, events });
  });
  return onDisk(artifact([{ name: 'base', cost: 200, rows: rows.map((r, id) => [id, r.w, r.wins.reduce((s, v) => s + v, 0) * 100]), books }], { config: CONFIG }), 'math');
}

describe('analyze --feel', () => {
  const same = (s: string): string => s;
  const paint = { bold: same, dim: same, red: same, yellow: same, green: same, cyan: same };
  const feelFile = (content: string): string => {
    const path = join(mkdtempSync(join(tmpdir(), 'artubeplate-feel-')), 'feel.json');
    writeFileSync(path, content);
    return path;
  };

  it('refuses a file of limits it cannot use', async () => {
    const dir = tumbleSet();
    await expect(runAnalyze({ dir, feel: feelFile('{ "deadSteps": '), paint })).rejects.toThrow(/^--feel: cannot read .* as JSON \(/);
    await expect(runAnalyze({ dir, feel: feelFile('[0.2]'), paint })).rejects.toThrow(/must hold an object like \{ "deadSteps": 0.2 \}/);
    await expect(runAnalyze({ dir, feel: feelFile('{ "deadStep": 0.2 }'), paint })).rejects.toThrow('--feel: "deadStep" is not a limit of the feel rules (the limits are: explosiveTopShare, reliableDelivers, deadSteps,');
    await expect(runAnalyze({ dir, feel: feelFile('{ "deadSteps": "high" }'), paint })).rejects.toThrow('--feel: "deadSteps" must be a number');
  });

  it('moves the limits and writes them into the report', async () => {
    const dir = tumbleSet();
    const out = mkdtempSync(join(tmpdir(), 'artubeplate-analysis-'));
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await runAnalyze({ dir, out, sessions: '0', json: true, noHtml: true, paint });
      const plain = JSON.parse(String(log.mock.calls[0]![0])) as AnalysisReport;
      expect(plain.settings.feel).toEqual(FEEL_LIMITS);
      log.mockClear();
      await runAnalyze({ dir, out, sessions: '0', json: true, noHtml: true, feel: feelFile(JSON.stringify({ hopeTime: 0.9, chainNextLow: 0.5 })), paint });
      const own = JSON.parse(String(log.mock.calls[0]![0])) as AnalysisReport;
      expect(own.settings.feel).toEqual({ ...FEEL_LIMITS, hopeTime: 0.9, chainNextLow: 0.5 });
      // Hope 90% of the time is out of reach; a second refill in 40% of the cases is now rare.
      expect(own.issues.find((i) => i.id === 'little-hope-time')).toMatchObject({ expected: '90.0% or more' });
      expect(own.issues.find((i) => i.id === 'chain-rarely-continues')).toMatchObject({ value: 0.4, where: { kind: 'chain', name: 'Cascade' } });
      expect(plain.issues.some((i) => i.id === 'chain-rarely-continues')).toBe(false);
    } finally {
      log.mockRestore();
    }
  }, 60_000);
});

describe('analyze --reader and --verbose', () => {
  const same = (s: string): string => s;
  const paint = { bold: same, dim: same, red: same, yellow: same, green: same, cyan: same };
  const readerFile = (content: string): string => {
    const path = join(mkdtempSync(join(tmpdir(), 'artubeplate-reader-')), 'reader.json');
    writeFileSync(path, content);
    return path;
  };

  it('refuses a reader file it cannot use, and says which file and why', async () => {
    const dir = tumbleSet();
    const bad = readerFile(JSON.stringify({ stepEvents: { tumbleBoard: { label: 'Refill', colour: 'blue' } } }));
    await expect(runAnalyze({ dir, reader: bad, paint })).rejects.toThrow(`--reader: ${bad}: "stepEvents.tumbleBoard.colour" is not a field of a step event`);
    const broken = readerFile('{ "scatter": ');
    await expect(runAnalyze({ dir, reader: broken, paint })).rejects.toThrow(new RegExp(`^--reader: cannot read ${broken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} as JSON \\(`));
    await expect(runAnalyze({ dir, reader: join(tmpdir(), 'artubeplate-no-such-reader.json'), paint })).rejects.toThrow(/^--reader: cannot read .* as JSON/);
  });

  it('reads the books with the options of the file, and lists the infos with --verbose', async () => {
    const dir = tumbleSet();
    const out = mkdtempSync(join(tmpdir(), 'artubeplate-analysis-'));
    const reader = readerFile(JSON.stringify({ stepEvents: { tumbleBoard: { label: 'Refill', fact: 'multiplier' } } }));
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      expect(await runAnalyze({ dir, out, sessions: '0', reader, paint })).toBe(0);
      const plain = String(log.mock.calls[0]![0]);
      // The reader of the file names the chain and the mechanic: the report holds them.
      const saved = JSON.parse(readFileSync(join(out, 'report.json'), 'utf8')) as AnalysisReport;
      const refill = saved.modes[0]!.prospect!.chains.find((c) => c.name === 'Refill')!;
      expect(refill.meanLinks).toBeCloseTo(1.5, 9);
      expect(refill.links[0]!.next).toBeCloseTo(0.4, 9);
      expect(saved.modes[0]!.prospect!.channels.map((c) => c.mechanic)).toContain('refill');
      expect(readFileSync(join(out, 'report.html'), 'utf8')).toContain('Every link of Refill');
      expect(plain).toMatch(/Also noted: \d+ smaller findings?, in the report\./);
      expect(plain).not.toContain('    healthy: ');
      expect(plain).not.toMatch(DASHES);

      log.mockClear();
      await runAnalyze({ dir, out, sessions: '0', reader, verbose: true, paint });
      const verbose = String(log.mock.calls[0]![0]);
      expect(verbose).toMatch(/Also noted \(\d+\)/);
      expect(verbose).not.toContain('smaller finding');
      expect(verbose).toContain('    healthy: ');
      expect(verbose).toContain('    lever: ');
      expect(verbose.split('\n').length).toBeGreaterThan(plain.split('\n').length);
    } finally {
      log.mockRestore();
    }
  }, 60_000);
});
