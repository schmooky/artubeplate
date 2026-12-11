// A complete `AnalysisReport` written by hand, for the tests and the screenshots of the HTML
// report. It follows `src/analyze/types.ts` field by field and uses every part of it: all levels,
// the prospect (stages, chains, mechanics, pairs, reveal curves), a baseline comparison, and
// findings of each severity that point at each kind of part (`Issue.where`).
//
// The numbers describe one invented game and agree with each other where a chart adds them up
// (the tiers and the shares of the clusters and of the mechanics add up to 1). The tier labels
// carry the dash of the real analysis ("1–2×"): the report must print its own labels.

import type {
  AnalysisReport,
  Archetype,
  ChainLink,
  Check,
  ClusterRow,
  Feel,
  Issue,
  ModeReport,
  PayoutMetrics,
  ProspectMetrics,
  RevealCurve,
  StageProspect,
  StepNews,
} from '../../src/analyze/types';

const SETTINGS: AnalysisReport['settings'] = {
  seed: 1,
  k: 10,
  sessions: 10_000,
  bankroll: 100,
  sessionMinutes: 30,
  timing: { spin: 2.5, respin: 2.5, featureStart: 6, freeSpin: 2.5 },
  reader: 'artubeplate events (scatter "S", 3 start the feature)',
  facts: ['scatters (S) on screen after each reel stop', 'free spins that remain', 'sticky wilds on the board'],
  tiers: [1, 2, 5, 20, 100, 1000],
  dudThreshold: 10,
  minGroupBooks: 20,
};

/** The limits of the feel rules, the defaults of `feel.ts`. */
const FEEL: NonNullable<AnalysisReport['settings']['feel']> = { explosiveTopShare: 0.6, reliableDelivers: 0.6, deadSteps: 0.15, oneJump: 0.7, evenness: 0.35, cliff: 0.6, chainNextLow: 0.1, chainNextHigh: 0.97, spoiler: 0.9, hopeTime: 0.01, dreamCloses: 0.4 };

const LIMITS = [
  'Belief is the value of the round for a player who knows the mathematics. The numbers measure the signal the game sends, not what one player feels.',
  'Travel and uncertainty measure the pull (wanting), not the pleasure (liking).',
  'The session model has one stake, one bankroll, independent rounds and a fixed clock. Real players change the stake and stop early.',
  'The values of the test game are references. Do not copy them as targets.',
];

function payout(): PayoutMetrics {
  return {
    rtp: 0.9452,
    declaredRtp: 0.962,
    meanPayout: 0.9452,
    variance: 310.2,
    volatility: 17.61,
    convergenceRounds: 11_913_000,
    rtpError: 0.01,
    hitRate: 0.4213,
    realWinRate: 0.0586,
    ldwRate: 0.3627,
    ldwMoney: 0.1251,
    tiers: [
      { label: 'No win', from: 0, to: 0, rounds: 0.5787, rtp: 0 },
      { label: '<1×', from: 0, to: 1, rounds: 0.3627, rtp: 0.1251 },
      { label: '1–2×', from: 1, to: 2, rounds: 0.0275, rtp: 0.0373 },
      { label: '2–5×', from: 2, to: 5, rounds: 0.0179, rtp: 0.0561 },
      { label: '5–20×', from: 5, to: 20, rounds: 0.0086, rtp: 0.083 },
      { label: '20–100×', from: 20, to: 100, rounds: 0.0028, rtp: 0.1411 },
      { label: '100–1000×', from: 100, to: 1000, rounds: 0.00174, rtp: 0.4664 },
      { label: '1000×+', from: 1000, to: null, rounds: 0.00006, rtp: 0.091 },
    ],
    tierEntropy: 0.823,
    tail: [
      { x: 10, share: 0.74, probability: 0.00745 },
      { x: 100, share: 0.5574, probability: 0.0018 },
      { x: 1000, share: 0.091, probability: 0.00006 },
    ],
    rtpWithoutTail: 0.4184,
    maxWin: 5200,
    maxWinProbability: 0.0000027,
    winCap: 5000,
    booksAtCap: 0,
    booksAboveCap: 1,
    drySpell: { median: 11, p90: 38, p99: 76, mean: 16.07 },
  };
}

const step = (name: string, group: string, rounds: number, share: number, meanSize: number): StepNews => ({ step: name, group, rounds, meanNews: 0.0004, meanSize, variance: share * 318, share });

const FREE_SPIN_SHARE = [0.09, 0.05, 0.07, 0.08, 0.09, 0.04, 0.04, 0.08, 0.04, 0.02];

function stage(name: string, mechanic: string, o: Partial<StageProspect>): StageProspect {
  return { stage: name, chain: null, link: null, mechanic, reach: 1, next: null, banked: 0, hope: 0.945, spread: 18, blank: 0.58, delivers: 0.09, topShare: 0.9, dream: 12, ceiling: 5200, open: 1, foresight: 0, news: 0.2, feel: 'explosive', remaining: 0.5, ...o };
}

/** A reveal curve: `released` is the running share, as `prospect.ts` writes it. */
function curve(rounds: string, points: Array<[string, string, number]>, effectiveSteps: number, evenness: number): RevealCurve {
  let run = 0;
  return { rounds, points: points.map(([stage, mechanic, share]) => ({ stage, mechanic, share, released: Math.min(1, (run += share)) })), effectiveSteps, evenness };
}

function prospect(): ProspectMetrics {
  const stages: StageProspect[] = [
    stage('Reel 1', 'Base spin', { news: 0.12 }),
    stage('Reel 2', 'Base spin', { foresight: 0.02, news: 0.2 }),
    stage('Reel 3', 'Base spin', { dream: 14, foresight: 0.06, news: 0.35 }),
    stage('Reel 4', 'Base spin', { dream: 14, open: 0.12, foresight: 0.93, news: 0.3 }),
    stage('Reel 5', 'Base spin', { dream: 15, open: 0.08, foresight: 0.97, news: 0.22, feel: 'swingy' }),
    stage('Result', 'Base spin', { banked: 0.31, hope: 0.635, spread: 9.5, blank: 0.9938, delivers: 0.0062, topShare: 1, dream: 0, open: 0.0062, news: 0.3 }),
  ];
  const cascade = { reach: [0.42, 0.11, 0.03, 0.008], next: [0.26, 0.27, 0.27, null], banked: [0.4, 1.1, 2.6, 5], hope: [0.5, 0.7, 0.9, 0], dream: [6, 9, 11, 0] };
  cascade.reach.forEach((reach, i) =>
    stages.push(stage(`Cascade ${i + 1}`, 'Cascade', { chain: 'Cascade', link: i + 1, reach, next: cascade.next[i] ?? null, banked: cascade.banked[i]!, hope: cascade.hope[i]!, spread: i === 3 ? null : 2.1, blank: i === 3 ? 1 : 0.73, delivers: i === 3 ? 0 : 0.62, topShare: i === 3 ? null : 0.35, dream: cascade.dream[i]!, ceiling: 60, open: i === 3 ? 0 : 0.27, foresight: i === 3 ? null : 0.3, news: 0.3 + i * 0.25, feel: i === 3 ? 'decided' : 'reliable' })),
  );
  const fs = {
    reach: [0.0062, 0.0062, 0.0062, 0.0062, 0.0062, 0.0062, 0.0062, 0.0062, 0.0007, 0.0007],
    next: [1, 1, 1, 1, 1, 1, 1, 0.11, 1, null],
    banked: [4, 11, 20, 31, 44, 58, 72, 88, 190, 240],
    hope: [101, 94, 85, 74, 61, 47, 33, 17, 50, 0],
    dream: [900, 860, 800, 720, 640, 520, 400, 260, 300, 0],
    blank: [0.02, 0.03, 0.05, 0.07, 0.1, 0.14, 0.2, 0.89, 0.3, 1],
    delivers: [0.38, 0.4, 0.42, 0.45, 0.5, 0.52, 0.55, 0.11, 0.6, 0],
  };
  fs.reach.forEach((reach, i) => {
    const feel: Feel = i === 9 ? 'decided' : i === 7 ? 'swingy' : 'explosive';
    stages.push(stage(`Free spin ${i + 1}`, 'Free spins', { chain: 'Free spin', link: i + 1, reach, next: fs.next[i] ?? null, banked: fs.banked[i]!, hope: fs.hope[i]!, spread: i === 9 ? null : 2.4, blank: fs.blank[i]!, delivers: fs.delivers[i]!, topShare: i === 9 ? null : 0.64, dream: fs.dream[i]!, ceiling: 5200, open: i === 9 ? 0 : 0.9, foresight: i === 9 ? null : 0.2, news: 12 + i * 2, feel }));
  });
  stages.push(stage('Collector', 'Wild collector', { reach: 0.0062, banked: 90, hope: 15, spread: 0, blank: 0.4, delivers: 0.6, topShare: 0.1, dream: 15, open: 0, foresight: 1, news: 0, feel: 'decided' }));

  const freeSpinLinks: ChainLink[] = fs.reach.map((reach, i) => ({ link: i + 1, reach, next: fs.next[i] ?? null, hope: fs.hope[i]!, pays: [4, 7, 9, 11, 13, 14, 14, 16, 60, 50][i]!, news: [18, 14, 16, 17, 19, 12, 13, 22, 40, 30][i]!, lift: [1.02, 0.99, 1.01, 1, 1.03, 0.98, 1, 0.55, 1.1, null][i] ?? null }));
  const cascadeLinks: ChainLink[] = cascade.reach.map((reach, i) => ({ link: i + 1, reach, next: cascade.next[i] ?? null, hope: cascade.hope[i]!, pays: [0.4, 0.7, 1.5, 2.4][i]!, news: [0.3, 0.5, 0.8, 1.1][i]!, lift: [1, 1.05, 1.1, null][i] ?? null }));

  return {
    stages,
    chains: [
      { name: 'Free spin', mechanic: 'Free spins', rounds: 0.0062, meanLinks: 8.2, medianLinks: 8, p90Links: 8, links: freeSpinLinks, newsCentre: 0.58, moneyCentre: 0.77, lastLinkNews: 0.2, trend: 'rising', feel: 'explosive' },
      { name: 'Cascade', mechanic: 'Cascade', rounds: 0.42, meanLinks: 1.35, medianLinks: 1, p90Links: 2, links: cascadeLinks, newsCentre: 0.3, moneyCentre: 0.35, lastLinkNews: 0.45, trend: 'rising', feel: 'reliable' },
    ],
    channels: [
      { mechanic: 'Base spin', rounds: 1, time: 0.72, money: 0.25, news: 0.3, meanPays: 0.236, spread: 2.1, blank: 0.58, topShare: 0.5, role: 'floor', feel: 'reliable' },
      { mechanic: 'Cascade', rounds: 0.42, time: 0.12, money: 0.07, news: 0.06, meanPays: 0.16, spread: 1.8, blank: 0.74, topShare: 0.42, role: 'floor', feel: 'reliable' },
      { mechanic: 'Scatter tease', rounds: 0.044, time: 0.03, money: 0, news: 0.05, meanPays: 0, spread: null, blank: 1, topShare: null, role: 'pace', feel: 'swingy' },
      { mechanic: 'Free spins', rounds: 0.0062, time: 0.09, money: 0.66, news: 0.58, meanPays: 100.6, spread: 2.4, blank: 0.02, topShare: 0.64, role: 'ceiling', feel: 'explosive' },
      { mechanic: 'Wild collector', rounds: 0.0062, time: 0.04, money: 0.02, news: 0.01, meanPays: 3.05, spread: 0.2, blank: 0.4, topShare: 0.12, role: 'dead', feel: 'decided' },
    ],
    pairs: [
      { a: 'Base spin', b: 'Cascade', together: 0.42, correlation: 0.12, varianceShare: 0.01, verdict: 'add' },
      { a: 'Base spin', b: 'Scatter tease', together: 0.044, correlation: null, varianceShare: 0, verdict: 'add' },
      { a: 'Base spin', b: 'Free spins', together: 0.0062, correlation: -0.05, varianceShare: -0.002, verdict: 'add' },
      { a: 'Cascade', b: 'Free spins', together: 0.0026, correlation: -0.31, varianceShare: -0.02, verdict: 'trade' },
      { a: 'Free spins', b: 'Wild collector', together: 0.0062, correlation: 0.74, varianceShare: 0.18, verdict: 'stack' },
    ],
    reveal: [
      curve('All rounds', [...[0.02, 0.04, 0.07, 0.05, 0.06].map((share, i): [string, string, number] => [`Reel ${i + 1}`, 'Base spin', share]), ['Result', 'Base spin', 0.16], ...FREE_SPIN_SHARE.map((share, i): [string, string, number] => [`Free spin ${i + 1}`, 'Free spins', share])], 12.4, 0.78),
      curve('Feature rounds', [0.02, 0.03, 0.42, 0.11, 0.1, 0.06, 0.07, 0.12, 0.05, 0.02].map((share, i): [string, string, number] => [`Free spin ${i + 1}`, 'Free spins', share]), 4.3, 0.43),
    ],
    deadSteps: 0.19,
    hopeTime: 0.014,
    dreamTime: 0.08,
    dreamCloses: 0.62,
    feature: { p10: 6.2, median: 39.9, p90: 262, topShare: 0.64, delivers: 0.41, feel: 'explosive' },
  };
}

const cluster = (name: string, books: number, rounds: number, time: number, money: number, news: number, meanPayout: number, o: Partial<ClusterRow> = {}): ClusterRow => ({
  name,
  books,
  rounds,
  time,
  money,
  news,
  meanPayout,
  newsPerTime: news / time,
  newsPerMoney: money > 0 ? news / money : null,
  lacksEngagement: news / time < 0.5,
  featureRounds: 0,
  teaseRounds: 0,
  ldwRounds: 0,
  letdown: 0.05,
  delight: 0.05,
  centre: [0.1, -0.2, 0.3, -0.4, 0.5, -0.6, 0.7, -0.8],
  means: [meanPayout, 1.2, 0.9, 0.1, 0.6, 3, 0, 0],
  ...o,
});

const CLUSTERS: ClusterRow[] = [
  cluster('Dead spin', 5582, 0.5582, 0.5179, 0, 0.112, 0, { letdown: 0.37, delight: 0 }),
  cluster('Small win', 3540, 0.354, 0.332, 0.125, 0.081, 0.334, { ldwRounds: 0.94 }),
  cluster('Line win', 340, 0.034, 0.032, 0.12, 0.035, 3.34),
  cluster('Large line win', 92, 0.0092, 0.0087, 0.0785, 0.0145, 8.07),
  cluster('Blank tease', 310, 0.031, 0.034, 0.006, 0.176, 0.18, { teaseRounds: 1, ldwRounds: 0.71, letdown: 0.23 }),
  cluster('Tease with a win', 74, 0.0074, 0.008, 0.011, 0.042, 1.4, { teaseRounds: 1 }),
  cluster('Feature that pays little', 18, 0.0018, 0.0187, 0.0045, 0.062, 2.36, { featureRounds: 1, letdown: 0.11 }),
  cluster('Feature', 33, 0.0033, 0.0353, 0.2432, 0.2283, 69.7, { featureRounds: 1 }),
  cluster('Feature, long', 7, 0.0007, 0.0091, 0.2141, 0.1811, 289, { featureRounds: 1 }),
  cluster('Feature, huge win', 4, 0.0004, 0.0043, 0.1977, 0.068, 467, { featureRounds: 1, delight: 0.6 }),
];

const ARCHETYPES: Archetype[] = [
  { name: 'No feature', share: 0.4186, minutes: 5.67, net: -99.5, features: 0, centre: [-0.71, -0.41, -0.88, -0.6, -0.2, -0.5, 0.1, 0.4, 1.2, -0.9, 0.3, -0.2] },
  { name: 'False rescue', share: 0.3718, minutes: 10.16, net: -99.5, features: 1.61, centre: [-0.22, -0.41, 0.14, 0.5, 0.9, 0.1, 0.2, -0.3, -0.6, 0.2, 0.9, -0.4] },
  { name: 'Long ride', share: 0.1694, minutes: 28.29, net: 251.4, features: 4.97, centre: [1.76, 1.32, 1.48, 0.6, -0.4, 1.1, -0.3, -0.8, -0.9, 1.6, -1.1, 0.5] },
  { name: 'Strong finish', share: 0.0402, minutes: 30.06, net: 534.8, features: 6.53, centre: [1.96, 2.4, 1.64, 0.9, -0.7, 2.2, -0.4, -1, -1, 2.1, -1.4, 3.1] },
];

const check = (id: string, name: string, kind: Check['kind'], pass: boolean | null, detail: string, residual: number | null = 0): Check => ({ id, name, kind, pass, residual, tolerance: 0.05, error: kind === 'statistical' ? 0.01 : null, unit: 'share', detail, failureMeans: 'The simulation or the weights are wrong.' });

const CHECKS: Check[] = [
  check('T1', 'The price: mean payout ÷ price of the round = the declared RTP', 'exact', false, 'The weights give 94.52%; the manifest declares 96.2%.', -1.68),
  check('L7', 'Real-win rate + rate of losses disguised as wins = hit rate', 'exact', true, '5.86% + 36.3% = 42.1%.'),
  check('T2', 'Law 1: the mean news of each step is 0', 'statistical', false, 'Largest mean news of a step: 0.02 stakes at "Free spin 8".', 0.02),
  check('T3', 'Law 2: the mean of the sum of the squared news = the variance of the payout', 'statistical', false, 'The steps release 318 squared stakes; Var(X) is 310.2.', 0.025),
  check('T4', 'Law 3: in each round, travel ≥ |payout − first belief|', 'exact', true, 'No book breaks it.'),
  check('T7', 'The rounds with a feature have clusters of their own', 'structural', true, '100% of the feature rounds.'),
  check('L34', 'Session record: no session is longer than the clock plus one round', 'exact', null, 'Does not apply.', null),
];

function baseMode(): ModeReport {
  const steps: StepNews[] = [
    ...[0.02, 0.04, 0.07, 0.05, 0.06].map((share, i) => step(`Reel ${i + 1}`, `Reel ${i + 1}`, 1, share, 0.5 + i * 0.06)),
    step('Result', 'Result', 1, 0.16, 0.31),
    ...FREE_SPIN_SHARE.map((share, i) => step(`Free spin ${i + 1}`, 'Feature', i < 8 ? 0.0062 : 0.0007, share, 14 + i)),
  ];
  return {
    name: 'base',
    type: 'None',
    price: 1,
    books: 10_000,
    effectiveBooks: 9120,
    level: 3,
    notes: [],
    payout: payout(),
    events: {
      reader: 'artubeplate events',
      facts: SETTINGS.facts,
      unreadableBooks: 0,
      featureBooks: 62,
      teaseBooks: 440,
      triggerRate: 0.0062,
      waitMedian: 111.3,
      waitP90: 369.8,
      featureShare: 0.678,
      baseRtp: 0.31,
      meanFeatureWin: 105,
      medianFeatureWin: 39.9,
      meanToMedian: 2.63,
      dudRate: 0.283,
      dudThreshold: 10,
      belowMeanRate: 0.727,
      waitCost: 111.2,
      refund: 0.257,
      effectiveMultiplier: 6.45,
      payoutCentroid: 0.77,
      meanFreeSpins: 8.46,
      retriggerRate: 0.04,
      lengths: [
        { spins: 8, share: 0.893, meanWin: 76.6, books: 119 },
        { spins: 12, share: 0.0998, meanWin: 317.8, books: 46 },
        { spins: 16, share: 0.0072, meanWin: 672.1, books: 5 },
      ],
      lengthElasticity: 3.44,
      teaseRate: 0.044,
      conversion: 0.12,
      blankTeaseRate: 0.031,
      blankTeaseShare: 0.705,
      teaseProduct: 0.00528,
      teaseMoments: [
        { step: 'Reel 2', rate: 0.012, chance: 0.25, uncertainty: 0.75 },
        { step: 'Reel 3', rate: 0.031, chance: 0.175, uncertainty: 0.5775 },
        { step: 'Reel 4', rate: 0.044, chance: 0.092, uncertainty: 0.334 },
      ],
      meanTeaseReels: 1.6,
      unexplainedBooks: 0,
      featureWithoutSpins: 0,
      meanSeconds: 2.67,
    },
    belief: {
      startValue: 0.9452,
      groups: 117,
      minGroupBooks: 20,
      smallGroupShare: 0.08,
      travel: 5.49,
      letdown: 1.83,
      delight: 0.134,
      tingle: 0.46,
      blankTeaseRate: 0.031,
      budget: 310.2,
      released: 318,
      steps,
      byGroup: [
        ...[0.02, 0.04, 0.07, 0.05, 0.06].map((share, i) => ({ group: `Reel ${i + 1}`, variance: share * 318, share })),
        { group: 'Result', variance: 50.9, share: 0.16 },
        { group: 'Feature', variance: 190.8, share: 0.6 },
      ],
      featureVarianceShare: 0.6,
      goodNews: 2.74,
      badNews: 2.74,
      stepsUp: 0.94,
      stepsDown: 5.12,
      meanStepUp: 2.93,
      meanStepDown: 0.536,
      form: 5.47,
      largestStepShare: 0.29,
      oneStepRounds: 0,
      thrillPerMinute: 123.3,
      lossPerMinute: 1.23,
      thrillPerStakeLost: 100.2,
    },
    prospect: prospect(),
    audit: {
      columns: ['Payout', 'Travel', 'Letdown', 'Delight', 'Share of the largest step', 'Steps with news', 'Reels of a tease', 'Free spins'],
      requestedK: 10,
      k: 10,
      J: 0.53,
      allJ: [0.67, 0.543, 0.55, 0.53, 0.58],
      lloydJ: 0.565,
      lloydPasses: 3,
      lloydSampled: false,
      silhouette: 0.447,
      starts: 5,
      passes: 2,
      batchSize: 256,
      revived: 0,
      keptSmall: 3,
      clusters: CLUSTERS,
      deadTime: { time: 0.8499, news: 0.193, rounds: 0.9122, clusters: ['Dead spin', 'Small win'] },
      featurePurity: 1,
      rules: [
        { id: 'ldw', rule: '0 < payout < price of the round', books: 3627, rounds: 0.3627, money: 0.1251, clusters: [{ cluster: 'Small win', share: 0.92 }, { cluster: 'Blank tease', share: 0.06 }, { cluster: 'Dead spin', share: 0.02 }] },
        { id: 'blank-tease', rule: 'tease and payout < price of the round', books: 310, rounds: 0.031, money: 0.004, clusters: [{ cluster: 'Blank tease', share: 1 }] },
        { id: 'dud-feature', rule: 'feature and payout < 10×', books: 18, rounds: 0.0018, money: 0.0045, clusters: [{ cluster: 'Feature that pays little', share: 0.97 }, { cluster: 'Feature', share: 0.03 }] },
        { id: 'belief-fall', rule: 'belief falls 50× or more from its highest value', books: 31, rounds: 0.0031, money: 0.31, clusters: [{ cluster: 'Feature', share: 0.55 }, { cluster: 'Feature, long', share: 0.2 }, { cluster: 'Feature, huge win', share: 0.13 }, { cluster: 'Feature that pays little', share: 0.12 }] },
        { id: 'feature-no-spins', rule: 'the feature starts and has no free spins', books: 0, rounds: 0, money: 0, clusters: [] },
        { id: 'above-cap', rule: 'payout above the win cap of 5000×', books: 1, rounds: 0.0000027, money: 0.0148, clusters: [{ cluster: 'Feature, huge win', share: 1 }] },
      ],
      far: {
        count: 10,
        featureShare: 0.8,
        retriggerShare: 0.4,
        holdsMaxPayout: true,
        books: [
          { row: 9871, cluster: 'Feature, huge win', distance: 19.9, payout: 5200, values: [5200, 9340, 0, 4100, 0.44, 14, 1, 16], feature: true, rules: ['above-cap', 'belief-fall'] },
          { row: 9654, cluster: 'Feature, long', distance: 12.4, payout: 855.7, values: [855.7, 1994, 0, 310, 0.31, 12, 0, 12], feature: true, rules: ['belief-fall'] },
          { row: 412, cluster: 'Blank tease', distance: 8.8, payout: 0, values: [0, 22.4, 11.2, 0, 0.5, 4, 3, 0], feature: false, rules: ['blank-tease'] },
        ],
      },
      markov: [
        { m: 4, limit: 0.25, share: 0.037 },
        { m: 9, limit: 0.1111, share: 0.021 },
      ],
    },
    sessions: {
      sessions: 10_000,
      bankroll: 100,
      minutes: 30,
      meanRounds: 273.2,
      meanMinutes: 12.15,
      meanNet: -14.97,
      lossPerMinute: 1.231,
      lossPerMinuteFormula: 1.231,
      halfLife: 3.08,
      lasting: 0.163,
      survival: [1, 1, 1, 1, 1, 0.953, 0.667, 0.519, 0.444, 0.393, 0.357, 0.331, 0.308, 0.289, 0.274, 0.258, 0.246, 0.235, 0.226, 0.218, 0.21, 0.202, 0.197, 0.19, 0.185, 0.18, 0.177, 0.173, 0.168, 0.165, 0.163],
      peakEnd: 0.39,
      feel: [
        { name: 'Minutes played', unit: 'min', mean: 12.15, p10: 5.21, median: 7.21, p90: 30.02 },
        { name: 'Net result', unit: '×', mean: -14.97, p10: -99.85, median: -99.35, p90: 182 },
        { name: 'Largest win', unit: '×', mean: 113.9, p10: 3.25, median: 17.7, p90: 356.8 },
        { name: 'Thrill per minute', unit: '×/min', mean: 118.4, p10: 61, median: 97.2, p90: 201 },
        { name: 'Letdown per minute', unit: '×/min', mean: 40.2, p10: 19, median: 33, p90: 71 },
        { name: 'Delight per minute', unit: '×/min', mean: 3.1, p10: 0, median: 1.2, p90: 8.4 },
        { name: 'Blank teases per minute', unit: '/min', mean: 0.69, p10: 0.3, median: 0.66, p90: 1.1 },
        { name: 'Longest drought', unit: 's', mean: 141, p10: 78, median: 127, p90: 224 },
        { name: 'Time to first feature', unit: 'min', mean: 9.4, p10: 0.9, median: 6.1, p90: 30 },
        { name: 'Features', unit: '', mean: 1.7, p10: 0, median: 1, p90: 5 },
        { name: 'Largest drawdown', unit: '×', mean: 96.3, p10: 71, median: 100, p90: 124 },
        { name: 'Last 3 minutes', unit: '×', mean: -9.8, p10: -51, median: -24, p90: 38 },
      ],
      archetypes: {
        k: 4,
        byK: [
          { k: 3, silhouette: 0.358, J: 4.548 },
          { k: 4, silhouette: 0.371, J: 3.753 },
          { k: 5, silhouette: 0.355, J: 3.246 },
          { k: 6, silhouette: 0.334, J: 2.91 },
          { k: 7, silhouette: null, J: 2.68 },
        ],
        J: 3.753,
        lloydJ: 3.752,
        silhouette: 0.371,
        list: ARCHETYPES,
      },
    },
    checks: CHECKS,
    comparison: {
      metrics: [
        { id: 'rtp', label: 'RTP', unit: 'share', before: 0.962, after: 0.9452 },
        { id: 'volatility', label: 'Volatility (SD of the payout ÷ price)', unit: 'number', before: 14.2, after: 17.61 },
        { id: 'ldwRate', label: 'Losses disguised as wins (above 0, below the price)', unit: 'share', before: 0.399, after: 0.3627 },
        { id: 'triggerRate', label: 'Trigger rate', unit: 'share', before: 0.0066, after: 0.0062 },
        { id: 'blankTeaseRate', label: 'Blank teases, share of all rounds', unit: 'share', before: 0.035, after: 0.031 },
        { id: 'travel', label: 'Travel for each round', unit: 'stakes', before: 4.25, after: 5.49 },
        { id: 'tingle', label: 'Tingle (delight ÷ letdown in teased rounds)', unit: 'number', before: 0.59, after: 0.46 },
        { id: 'deadTime', label: 'Time in the types of round with little news', unit: 'share', before: 0.6, after: 0.8499 },
        { id: 'thrillPerStakeLost', label: 'Travel for each stake that the game keeps', unit: 'number', before: 108, after: 100.2 },
        { id: 'lasting', label: 'Sessions in play when the clock ends', unit: 'share', before: 0.31, after: 0.163 },
        { id: 'lossPerMinute', label: 'Loss for each minute', unit: 'stakes', before: null, after: 1.231 },
      ],
      rounds: CLUSTERS.map((c, i) => ({ name: c.name, rounds: [c.rounds * [0.86, 1.2, 1.1, 1, 1.3, 1, 1, 1, 0.9, 0.5][i]!, c.rounds], time: [c.time * 0.95, c.time], money: [c.money * 1.02, c.money], news: [c.news * 0.9, c.news] })),
      archetypes: ARCHETYPES.map((a, i) => ({ name: a.name, share: [[0.26, 0.36, 0.28, 0.1][i]!, a.share] })),
      notes: ['The RTP of the two versions differs. Correct the RTP before you compare: each change moves it.'],
    },
    model: { rounds: null, sessions: null },
  };
}

/** A bonus buy: every round is a feature, no tease, no archetypes, no baseline. */
function buyMode(): ModeReport {
  const base = baseMode();
  const p = prospect();
  const stages = p.stages.filter((s) => s.mechanic === 'Free spins').map((s) => ({ ...s, reach: s.reach / 0.0062 }));
  return {
    ...base,
    name: 'bonus buy',
    type: 'Feature',
    price: 100,
    books: 4000,
    effectiveBooks: 3110,
    notes: ['Every round of this mode starts the feature, so a reel stop is not a tease here: the tease numbers are 0.', 'The bankroll of 100 stakes pays 1 round of this mode: the session archetypes are not calculated.'],
    payout: {
      ...payout(),
      rtp: 0.9611,
      declaredRtp: 0.962,
      meanPayout: 96.11,
      variance: 51_000,
      volatility: 2.26,
      hitRate: 0.998,
      realWinRate: 0.29,
      ldwRate: 0.708,
      ldwMoney: 0.31,
      tiers: [
        { label: 'No win', from: 0, to: 0, rounds: 0.002, rtp: 0 },
        { label: '<1×', from: 0, to: 1, rounds: 0.708, rtp: 0.31 },
        { label: '1–2×', from: 1, to: 2, rounds: 0.17, rtp: 0.24 },
        { label: '2–5×', from: 2, to: 5, rounds: 0.09, rtp: 0.27 },
        { label: '5–20×', from: 5, to: 20, rounds: 0.029, rtp: 0.17 },
        { label: '20–100×', from: 20, to: 100, rounds: 0.001, rtp: 0.01 },
        { label: '100–1000×', from: 100, to: 1000, rounds: 0, rtp: 0 },
        { label: '1000×+', from: 1000, to: null, rounds: 0, rtp: 0 },
      ],
      tail: [
        { x: 10, share: 0.06, probability: 0.006 },
        { x: 100, share: 0, probability: 0 },
        { x: 1000, share: 0, probability: 0 },
      ],
      rtpWithoutTail: 0.9611,
      maxWin: 4980,
      maxWinProbability: 0.0004,
      booksAboveCap: 0,
      drySpell: { median: 2, p90: 6, p99: 13, mean: 2.45 },
    },
    events: { ...base.events!, triggerRate: 1, waitMedian: null, waitP90: null, featureShare: 1, baseRtp: 0, waitCost: null, refund: null, teaseRate: 0, conversion: null, blankTeaseRate: 0, blankTeaseShare: null, teaseProduct: null, teaseMoments: [], meanTeaseReels: null, teaseBooks: 0, meanSeconds: 27.2 },
    belief: { ...base.belief!, startValue: 96.11, travel: 148, letdown: 61, delight: 22, tingle: null, blankTeaseRate: 0, byGroup: [{ group: 'Feature', variance: 51_000, share: 1 }], steps: base.belief!.steps.filter((s) => s.group === 'Feature').map((s) => ({ ...s, rounds: 1, share: s.share / 0.6 })), featureVarianceShare: 1, thrillPerMinute: 326, lossPerMinute: 8.58, thrillPerStakeLost: 38 },
    prospect: { ...p, stages, chains: p.chains.filter((c) => c.name === 'Free spin').map((c) => ({ ...c, rounds: 1, links: c.links.map((l) => ({ ...l, reach: l.reach / 0.0062 })) })), channels: [{ ...p.channels[3]!, rounds: 1, time: 1, money: 1, news: 1 }], pairs: [], reveal: [p.reveal[1]!], deadSteps: 0.1, hopeTime: 0.21, dreamTime: 1, dreamCloses: null },
    audit: {
      ...base.audit!,
      requestedK: 10,
      k: 3,
      clusters: [cluster('Feature that pays little', 1130, 0.283, 0.27, 0.02, 0.09, 6.8, { featureRounds: 1 }), cluster('Feature', 2700, 0.675, 0.68, 0.61, 0.52, 86.9, { featureRounds: 1 }), cluster('Feature, long', 170, 0.042, 0.05, 0.37, 0.39, 847, { featureRounds: 1 })],
      deadTime: { time: 0.27, news: 0.09, rounds: 0.283, clusters: ['Feature that pays little'] },
      rules: [{ id: 'dud-feature', rule: 'feature and payout < 10×', books: 1130, rounds: 0.283, money: 0.02, clusters: [{ cluster: 'Feature that pays little', share: 1 }] }],
      far: { count: 4, featureShare: 1, retriggerShare: 1, holdsMaxPayout: true, books: [] },
    },
    sessions: { ...base.sessions!, meanRounds: 1, meanMinutes: 0.45, meanNet: -3.9, lossPerMinute: 8.6, lossPerMinuteFormula: 8.58, halfLife: 0.45, lasting: 0.29, survival: [1, 0.29, 0.29, 0.29], minutes: 3, archetypes: null },
    checks: CHECKS.map((c) => ({ ...c, pass: c.pass === false ? true : c.pass })),
    comparison: null,
  };
}

const KNOB = 'Change one knob, correct the RTP with a second knob, and measure the same number again.';

// The findings use the metric names of the engine (`issues.ts`, `feel.ts`), so each card links to
// the chart the engine's own finding would. Some are warnings here where the engine says note:
// the fixture needs a marked part of each kind in the colour of a warning.
const ISSUES: Issue[] = [
  { id: 'rtp-declared', severity: 'error', mode: 'base', metric: 'rtp', value: 0.9452, expected: 'declared 96.2% ± 0.50 points', message: 'The mean payout ÷ price is 94.5%; the manifest declares 96.2%.', feel: 'The game keeps more than it says.', knob: 'Change the weights until the RTP equals the target, or correct the declared RTP.' },
  { id: 'payout-above-cap', severity: 'error', mode: 'base', metric: 'maxWin', value: 5200, expected: 'at most 5,000×', message: '1 book pays more than the win cap: the largest pays 5,200×.', feel: 'A win the rules say cannot happen.', knob: 'Remove this book or pay it at the cap.', where: { kind: 'tier', name: '1000×+' } },
  { id: 'dead-time', severity: 'warn', mode: 'base', metric: 'deadTime', value: 0.8499, expected: 'news ÷ time of 0.5 or more in each type', message: '85.0% of the time of play is in 2 types of round that give 19.3% of the news: Dead spin, Small win.', feel: 'Long stretches where nothing happens.', knob: 'Make these rounds shorter or less frequent, or add steps that carry news to the base game.', where: { kind: 'cluster', name: 'Dead spin' } },
  { id: 'quiet-small-wins', severity: 'warn', mode: 'base', metric: 'deadTime', value: 0.244, message: 'Small wins take 33.2% of the time and give 8.1% of the news.', feel: 'A win that tells nothing.', knob: 'Raise the smallest pays to the price or remove them.', where: { kind: 'cluster', name: 'Small win' } },
  { id: 'spoiler', severity: 'warn', mode: 'base', metric: 'foresight', value: 0.93, expected: 'below 90% while half of the round is still to come', message: 'After "Reel 4" the screen explains 93% of what the round still pays, with 50% of its steps still to come.', feel: 'The player knows the outcome long before the end.', knob: 'Hide or delay the fact that gives the result away, or shorten what follows it.', where: { kind: 'stage', name: 'Reel 4' } },
  { id: 'dead-steps', severity: 'warn', mode: 'base', metric: 'deadSteps', value: 0.19, expected: 'at most 15%', message: 'The last free spin changes nothing: every round that reaches it is decided.', feel: 'The round is decided and still plays.', knob: 'End the feature when no win is possible.', where: { kind: 'stage', name: 'Free spin 10' } },
  { id: 'chain-cliff', severity: 'warn', mode: 'base', metric: 'next', value: 0.11, expected: 'no link with a chance of one more below 60% after a run above 97%', message: 'After free spin 8 the chance of one more falls from 100% to 11%.', feel: 'The feature stops when it felt it would go on.', knob: 'Spread the retrigger over the last three spins.', where: { kind: 'chain', name: 'Free spin' } },
  { id: 'dead-mechanic', severity: 'warn', mode: 'base', metric: 'channelTime', value: 0.04, expected: 'money or news from each mechanic that takes 10% of the steps', message: 'The mechanic "Wild collector" takes 4% of the steps and brings 2% of the money and 1% of the news.', feel: 'Time passes on it and nothing is at stake.', knob: 'Give the mechanic a pay or a fact that changes the round, or cut its steps.', where: { kind: 'mechanic', name: 'Wild collector' } },
  { id: 'mechanics-stack', severity: 'warn', mode: 'base', metric: 'pairVariance', value: 0.18, expected: 'below 20% of the variance', message: '"Free spins" and "Wild collector" pay in the same rounds (correlation 0.74), which adds 18% of the variance of the payout.', feel: 'Good rounds get everything, the others get nothing.', knob: 'Let one of the two pay when the other is small, or cap what they reach together.', where: { kind: 'pair', name: 'Free spins + Wild collector' } },
  { id: 'law-1', severity: 'warn', mode: 'base', metric: 'T2', value: 0.02, expected: 'within 0.05 share', message: 'Law 1 does not hold. Largest mean news of a step: 0.02 stakes at "Free spin 8".', knob: 'Add the missing fact to the reader, or simulate more books.', where: { kind: 'step', name: 'Free spin 8' } },
  { id: 'target-noFeatureSessions', severity: 'warn', mode: 'base', metric: 'noFeatureSessions', value: 0.4186, expected: 'your target: at most 30%', message: 'Sessions in the archetype "No feature" is 41.9%, above your target.', feel: 'The money ends before a feature starts.', knob: KNOB, where: { kind: 'archetype', name: 'No feature' } },
  { id: 'tingle', severity: 'warn', mode: 'base', metric: 'tingle', value: 0.46, expected: '1 or more', message: 'Tingle is 0.46: in the rounds with a tease, the letdown is larger than the delight. Blank teases are 3.1% of the rounds.', feel: 'The teases annoy.', knob: 'Decrease the rate of teases, or put the chance at the tease nearer to 50%.' },
  { id: 'law-2', severity: 'warn', mode: 'base', metric: 'T3', value: 0.025, expected: 'within 0.05 share of Var(X)', message: 'Law 2 is near its limit. The steps release 318 squared stakes; Var(X) is 310.2.', knob: 'Add the missing fact to the reader, or simulate more books.' },
  { id: 'length-elasticity', severity: 'warn', mode: 'base', metric: 'lengthElasticity', value: 3.44, expected: 'below 2', message: 'The value of the feature grows with its length at an elasticity of 3.44.', feel: 'Only the long features are worth the wait.', knob: 'Set a limit on retriggers: long features hold most of the value.', where: { kind: 'chain', name: 'Free spin' } },
  { id: 'ldw', severity: 'info', mode: 'base', metric: 'ldwRate', value: 0.3627, expected: 'test game: 39.9% (a reference, not a norm)', message: '36.3% of the rounds pay above 0 and below the price (12.5% of the RTP).', feel: 'A win on screen, less money in the balance.', knob: 'Move this money to payouts of 1 stake or more.', where: { kind: 'tier', name: '<1×' } },
  { id: 'tail-share', severity: 'info', mode: 'base', metric: 'tail100', value: 0.5574, expected: 'test game: 27.1% (a reference, not a norm)', message: 'Wins of 100× the price or more come 1 in 556 rounds and pay 55.7% of the RTP.', knob: 'Move weight from the books with these wins to books with smaller wins.' },
  { id: 'feature-wait', severity: 'info', mode: 'base', metric: 'triggerRate', value: 0.0062, expected: 'test game: 1 in 151', message: 'The feature starts 1 in 161 rounds. Half of the players wait more than 111 rounds.', knob: 'To shorten the wait, increase the trigger rate and decrease the mean feature win.' },
  { id: 'dud-rate', severity: 'info', mode: 'base', metric: 'dudRate', value: 0.283, expected: 'test game: 16.0%', message: '28.3% of the features pay less than 10×: a feature starts and pays little.', feel: 'The feature came and gave nothing.', knob: 'Test more free spins with a smaller multiplier step.', where: { kind: 'mechanic', name: 'Free spins' } },
  { id: 'tease-chance', severity: 'info', mode: 'base', metric: 'uncertainty', value: 0.334, expected: 'test game: chance 9.2%, uncertainty 0.34 before the last reel', message: 'With the tease on after "Reel 4" the feature starts in 9.2% of the rounds (uncertainty 0.334; 1 is a chance of 50%).', feel: 'The tease rarely comes true, so it stops exciting.', knob: 'Put the chance at the tease nearer to 50%.', where: { kind: 'step', name: 'Reel 4' } },
  { id: 'mode-efficiency', severity: 'warn', mode: 'bonus buy', metric: 'thrillPerStakeLost', value: 38, expected: 'not below the base game (100.2 in "base")', message: 'This mode gives 38 stakes of travel for each stake lost; "base" gives 100.2.', feel: 'The buy spends the bankroll faster for the same show.', knob: 'Decrease the price of this mode or add steps that show information.' },
  { id: 'one-jump', severity: 'warn', mode: 'bonus buy', metric: 'revealShare', value: 0.42, expected: 'no step above 40%', message: 'The step "Free spin 3" releases 42% of the variance of the feature rounds.', feel: 'One moment tells everything, the rest is filler.', knob: 'Move part of the result to other steps: a multiplier, a counter or a second stage that is settled later.', where: { kind: 'stage', name: 'Free spin 3' } },
  { id: 'buy-below-price', severity: 'info', mode: 'bonus buy', metric: 'ldwRate', value: 0.708, expected: 'test game: 71% of the bought features pay less than their price', message: '70.8% of the bought rounds pay less than their price of 100× (31% of the RTP).', knob: 'Decrease the price of this mode or add steps that show information.' },
];

/** Every level, the prospect, a baseline, and findings on every kind of part. */
export function fullReport(): AnalysisReport {
  // A new report: a time for a cascade step and the limits of the feel rules. The least report below has neither, as an old one.
  const settings: AnalysisReport['settings'] = { ...SETTINGS, timing: { ...SETTINGS.timing, cascade: 1.5 }, feel: FEEL };
  return { version: 2, generator: '@artubeplate/core/analyze', title: 'Fixture game', betCredit: 100, settings, modes: [baseMode(), buyMode()], issues: structuredClone(ISSUES), limits: LIMITS };
}

/** The least a report can hold: one mode at level 0, no prospect, no finding. */
export function minimalReport(): AnalysisReport {
  const mode: ModeReport = {
    name: 'base',
    type: 'None',
    price: 1,
    books: 3,
    effectiveBooks: 2.2,
    level: 0,
    notes: ['No book of this mode has events the reader understands: only the payout level is reported.'],
    payout: {
      rtp: 0.9,
      declaredRtp: 0.9,
      meanPayout: 0.9,
      variance: 2.49,
      volatility: 1.578,
      convergenceRounds: 95_657,
      rtpError: 0.01,
      hitRate: 0.3,
      realWinRate: 0.3,
      ldwRate: 0,
      ldwMoney: 0,
      tiers: [
        { label: 'No win', from: 0, to: 0, rounds: 0.7, rtp: 0 },
        { label: '<1×', from: 0, to: 1, rounds: 0, rtp: 0 },
        { label: '2–5×', from: 2, to: 5, rounds: 0.2, rtp: 4 / 9 },
        { label: '5–20×', from: 5, to: 20, rounds: 0.1, rtp: 5 / 9 },
      ],
      tierEntropy: 0.991,
      tail: [{ x: 100, share: 0, probability: 0 }],
      rtpWithoutTail: 0.9,
      maxWin: 5,
      maxWinProbability: 0.1,
      winCap: null,
      booksAtCap: 0,
      booksAboveCap: 0,
      drySpell: { median: 1, p90: 6, p99: 12, mean: 2.33 },
    },
    events: null,
    belief: null,
    prospect: null,
    audit: null,
    sessions: null,
    checks: [check('T1', 'The price: mean payout ÷ price of the round = the declared RTP', 'exact', true, 'The weights give 90%; the manifest declares 90%.')],
    comparison: null,
    model: { rounds: null, sessions: null },
  };
  return { version: 2, generator: '@artubeplate/core/analyze', title: null, betCredit: 100, settings: { ...SETTINGS, sessions: 0 }, modes: [mode], issues: [], limits: LIMITS };
}
