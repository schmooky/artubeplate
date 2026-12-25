// @vitest-environment jsdom
//
// The lines game (create-artubeplate/template-lines), headless: the conformance pack exactly as
// any game runs it, on the game's real phases, its book reader and its sample math. What it finds
// goes to the game's TRC report as its headless rows: e2e/lines-game.spec.ts reads the file
// written below.
//
// The named rounds are not written here: the game finds them in whatever math it plays
// (src/game/scenarios.ts), and the tests ask it to. A second math, made in this file, has what
// the sample math lacks: a respin, a retrigger, the top win, a padded board, events nobody knows.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { LoadedArtifact } from '../../src/math/artifact';
import { loadArtifactDir } from '../../src/node';
import { MockRgs } from '../../src/rgs/MockRgs';
import { headlessConformance } from '../../src/testing/conformance';
import { createScenario, type PlayResult, type PlayScript, type Scenario } from '../../src/testing/scenario';
import type { StepView } from '../../src/testing/timeline';
import { findScenarios, type Scenario as Named } from '../../../create-artubeplate/template-lines/src/game/scenarios';
import { artifact, onDisk } from '../helpers';
import { linesGame, type StandIn } from './lines-game-headless';

const MATH = join(__dirname, '../../../create-artubeplate/template-lines/math');
/** Where e2e/lines-game.spec.ts looks for the headless rows. */
const RESULTS = join(__dirname, '../../node_modules/.artubeplate/trc-headless-lines.json');

/** A 3x3 lines math with one row for each thing the sample math does not have. */
const SMALL = { schema: 'artubeplate/slot@1', board: { reels: 3, rows: 3 }, symbols: ['A', 'B', 'W', 'S'].map((id) => ({ id })), paylines: [[1, 1, 1]], wild: { symbol: 'W' }, scatter: { symbol: 'S' }, freeSpins: { sticky: true }, maxWin: 50 };
const col = (...ids: string[]): string[] => ids;
const row1 = [0, 1, 2].map((reel) => ({ reel, row: 1 }));
const reveal = (gameType: string, board: unknown, wilds: unknown[] = []): object => ({ type: 'reveal', gameType, board, wilds });
const win = (amount: number, mult = 1): object => ({ type: 'winInfo', wins: [{ line: 0, symbol: 'A', count: 3, win: amount, mult, positions: row1 }] });
const dull = [col('A', 'B', 'A'), col('B', 'A', 'B'), col('B', 'B', 'A')];
const line = [col('B', 'A', 'B'), col('B', 'A', 'B'), col('B', 'A', 'B')];
const SMALL_BOOKS: Array<[mult: number, events: object[]]> = [
  [0, [reveal('base', dull), { type: 'mystery', what: 'nobody reads this' }]],
  // A respin: reel 1 holds, the others spin again. The second stop pays.
  [200, [reveal('base', [line[0], dull[1], dull[2]]), reveal('respin', line), win(2), { type: 'finalWin', amount: 2 }]],
  // Free spins with a retrigger on the first of them, and a wild that stays.
  [
    500,
    [
      reveal('base', dull),
      { type: 'scatterWin', count: 3, win: 1, positions: row1 },
      { type: 'featureStart', totalSpins: 2 },
      reveal('free', [line[0], col('B', 'W', 'B'), line[2]], [{ reel: 1, row: 1, mult: 2 }]),
      win(2, 2),
      { type: 'freeSpinTrigger', add: 1, total: 3 },
      reveal('free', line),
      win(1),
      reveal('free', line),
      win(1),
      { type: 'freeSpinEnd', total: 4 },
    ],
  ],
  // The top win: the book says the round stopped there.
  [5000, [reveal('base', line), win(60), { type: 'maxWin', amount: 50 }]],
  // The Stake math-sdk dialect: `{ name }` cells, a padded board, wins x 100.
  [100, [reveal('basegame', line.map((c) => ['B', ...c, 'B'].map((name) => ({ name })))), { type: 'winInfo', wins: [{ symbol: 'A', kind: 3, win: 100, positions: row1, meta: { lineIndex: 0, multiplier: 1 } }] }]],
];

let math: LoadedArtifact;
let small: LoadedArtifact;
const open: Scenario[] = [];
const names = new Map<LoadedArtifact, Named[]>();

/** The rounds the game finds in a math, as its dev build does at boot (src/dev.ts). */
async function found(art: LoadedArtifact): Promise<Named[]> {
  const config = art.manifest.settings.config as { board: { rows: number }; maxWin?: number };
  const rgs = new MockRgs({ math: art });
  return findScenarios({ modes: [...art.modes.keys()], rows: config.board.rows, betCredit: art.betCredit, maxWin: config.maxWin ?? 0, rowsWhere: (mode, test) => rgs.rowsWhere(mode, test) });
}

beforeAll(async () => {
  math = await loadArtifactDir(MATH);
  const rows = SMALL_BOOKS.map(([mult], i): [number, number, number] => [i, 1, mult]);
  small = await loadArtifactDir(onDisk(artifact([{ name: 'base', cost: 100, rtp: 96, rows, books: SMALL_BOOKS.map(([mult, events], i) => JSON.stringify({ id: i, payoutMultiplier: mult, events })) }], { config: SMALL })));
  names.set(math, await found(math));
  names.set(small, await found(small));
});
// One virtual clock at a time: each test's game is gone before the next one starts.
afterEach(() => {
  for (const s of open.splice(0)) s.dispose();
});

const boot = async (mock?: Parameters<typeof createScenario>[0]['mock'], art = math): Promise<Scenario & { standIn: StandIn }> => {
  const { game, standIn } = linesGame();
  const s = await createScenario({ game, math: art, scenarios: names.get(art)!, ...(mock ? { mock } : {}) });
  open.push(s);
  return Object.assign(s, { standIn });
};

describe('the headless conformance pack on the lines game', () => {
  const pack = headlessConformance({ scenario: (mock) => boot(mock) });
  for (const check of pack.checks) it(check.title, check.run, check.timeout);
  afterAll(() => {
    // A run of some of the checks (`-t`) says nothing about the others: it leaves the last whole run's file.
    if (!pack.complete()) return;
    mkdirSync(join(RESULTS, '..'), { recursive: true });
    writeFileSync(RESULTS, JSON.stringify(pack.results(), null, 2));
  });
});

/** Play a named round to its end (the cards that wait are tapped) and hand back what the timeline holds. */
async function played(s: Scenario, name: string, script?: PlayScript): Promise<{ steps: StepView[]; kinds: string[]; totalWin: number; audit: PlayResult['audit'] }> {
  const result = await s.play(name, script);
  expect(result.problems, name).toEqual([]);
  expect(result.round, name).not.toBeNull();
  const steps = result.round!.steps;
  return { steps, kinds: steps.map((st) => st.kind), totalWin: result.round!.totalWin ?? -1, audit: result.audit };
}
const failed = (audit: PlayResult['audit']): string[] => audit.results.filter((r) => r.status === 'fail').map((r) => r.id);
const of = (list: Named[], mode: string): string[] => list.filter((x) => x.mode === mode).map((x) => x.name);

describe('the lines game finds its named rounds in the math', () => {
  it('the sample math: what it has is named in every mode, what it lacks is left out', () => {
    const list = names.get(math)!;
    expect(of(list, 'base')).toEqual(['dead', 'lineWin', 'wildWin', 'scatterPay', 'trigger', 'bigWin']);
    expect(of(list, 'buyfs')).toEqual(['scatterPay', 'trigger']);
    expect(of(list, 'luckybet')).toEqual(expect.arrayContaining(['lineWin', 'trigger']));
    for (const x of list) expect(x.where).toMatch(/^row === \d+$/);
  });

  it('another math: a respin, a retrigger and the top win are found, and a math-sdk book is read', () => {
    expect(of(names.get(small)!, 'base')).toEqual(['dead', 'respin', 'scatterPay', 'retrigger', 'topWin', 'lineWin']);
  });

  it('every named round of the sample math plays to its end with a clean audit', async () => {
    const s = await boot();
    for (const x of names.get(math)!) {
      const round = await played(s, `${x.mode}:${x.name}`);
      expect(failed(round.audit), `${x.mode}:${x.name}`).toEqual([]);
    }
  }, 120_000);
});

describe('the lines game names its steps', () => {
  it('a line win: the reels land, then the wins show', async () => {
    const round = await played(await boot(), 'lineWin');
    expect(round.kinds).toEqual(['reels', 'wins']);
    expect(round.audit.results.find((r) => r.id === 'win.details')).toMatchObject({ status: 'pass', checked: 1 });
  });

  it('a big win gets its card, a dead spin gets nothing', async () => {
    const s = await boot();
    expect((await played(s, 'bigWin')).kinds).toContain('bigwin');
    expect((await played(s, 'dead')).kinds).toEqual(['reels']);
  });

  it('free spins: the scatters, the card that says how many, each spin and the total', async () => {
    const s = await boot();
    const round = await played(s, 'trigger');
    for (const kind of ['reels', 'trigger', 'bonus:enter', 'announce', 'screen', 'spin', 'bonus:exit']) expect(round.kinds, kind).toContain(kind);
    const count = round.steps.find((st) => st.data?.about === 'free-spins')?.data?.count;
    expect(round.kinds.filter((k) => k === 'spin').length).toBe(count);
    expect(round.steps.find((st) => st.data?.about === 'total-win')?.data?.amount).toBeCloseTo(round.totalWin, 6);
    expect(s.standIn.cards).toEqual(['free-spins-card', 'total']);
    expect(s.standIn.held).toBeGreaterThan(0);
    expect(s.standIn.released).toBe(true);
    expect(failed(round.audit)).toEqual([]);
    for (const id of ['fs.announcer', 'fs.counter', 'fs.total-win']) expect(round.audit.results.find((r) => r.id === id), id).toMatchObject({ status: 'pass', checked: 1 });
  });

  it('a bought feature and the boosted bet play the same phases', async () => {
    const s = await boot();
    expect((await played(s, 'buyfs:trigger')).kinds).toContain('bonus:exit');
    expect((await played(s, 'luckybet:lineWin')).kinds).toEqual(['reels', 'wins']);
  });

  it('a respin is a step of its own, and its win shows after it', async () => {
    const s = await boot(undefined, small);
    const round = await played(s, 'respin');
    expect(round.kinds).toEqual(['reels', 'respin', 'wins']);
    expect(s.standIn.respins).toBe(1);
    expect(failed(round.audit)).toEqual([]);
  });

  it('a retrigger is announced and the counter goes up', async () => {
    const s = await boot(undefined, small);
    const round = await played(s, 'retrigger');
    expect(round.steps.find((st) => st.data?.about === 'retrigger')?.data?.count).toBe(1);
    expect(round.kinds.filter((k) => k === 'spin').length).toBe(3);
    expect(s.standIn.cards).toEqual(['free-spins-card', 'retrigger', 'total']);
    expect(failed(round.audit)).toEqual([]);
    expect(round.audit.results.find((r) => r.id === 'fs.retrigger')).toMatchObject({ status: 'pass', checked: 1 });
  });

  it('the top win is announced, and an event nobody knows is ignored', async () => {
    const s = await boot(undefined, small);
    const top = await played(s, 'topWin');
    expect(top.steps.find((st) => st.data?.about === 'top-win')?.data?.x).toBe(50);
    expect(failed(top.audit)).toEqual([]);
    expect((await played(s, 'dead')).kinds).toEqual(['reels']);
    // The math-sdk row: the padded board is cut to three rows and its win of 100 reads as 1x.
    expect((await played(s, 'lineWin')).totalWin).toBeCloseTo(1, 6);
  });
});

describe('one press skips one step', () => {
  it('a press while the reels land ends that step, and the wins play at their own pace', async () => {
    const s = await boot();
    const calm = await played(s, 'lineWin');
    const hurried = await played(s, 'lineWin', { inputs: [{ at: { step: 'reels' }, do: 'skip' }] });
    const span = (round: typeof calm, kind: string): number => {
      const st = round.steps.find((x) => x.kind === kind)!;
      return st.end! - st.start;
    };
    expect(span(hurried, 'reels')).toBeLessThan(span(calm, 'reels') / 2);
    expect(span(hurried, 'wins')).toBeCloseTo(span(calm, 'wins'), -1);
    expect(s.standIn.slams).toBe(1);
    expect(failed(hurried.audit)).toEqual([]);
  });

  it('a press on the card that waits lands it and closes it, and the free spins go on', async () => {
    const s = await boot();
    const round = await played(s, 'trigger', { inputs: [{ at: { step: 'screen' }, do: 'skip' }] });
    expect(round.kinds).toContain('bonus:exit');
    expect(failed(round.audit)).toEqual([]);
  });
});
