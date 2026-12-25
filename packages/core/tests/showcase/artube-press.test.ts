// @vitest-environment jsdom
//
// Artube Press, the showcase game, headless: the conformance pack exactly as any game runs it, on the
// game's real phases, its book reader and its own math (template/math). What it finds goes to the
// showcase's TRC report as its headless rows: e2e/trc.spec.ts reads the file written below.
//
// The tests next to this file play a frozen lines game to test the testing kit itself. This one
// tests the showcase.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { LoadedArtifact } from '../../src/math/artifact';
import { loadArtifactDir } from '../../src/node';
import { headlessConformance } from '../../src/testing/conformance';
import { createScenario, type PlayResult, type Scenario } from '../../src/testing/scenario';
import type { StepView } from '../../src/testing/timeline';
import { SCENARIOS, artubePress } from './artube-press-headless';

const MATH = join(__dirname, '../../../create-artubeplate/template/math');
/** Where e2e/trc.spec.ts looks for the headless rows of the showcase. */
const RESULTS = join(__dirname, '../../node_modules/.artubeplate/trc-headless.json');

let math: LoadedArtifact;
const open: Scenario[] = [];
beforeAll(async () => {
  math = await loadArtifactDir(MATH);
});
// One virtual clock at a time: each test's game is gone before the next one starts.
afterEach(() => {
  for (const s of open.splice(0)) s.dispose();
});

const boot = async (mock?: Parameters<typeof createScenario>[0]['mock']): Promise<Scenario> => {
  const s = await createScenario({ game: artubePress().game, math, scenarios: SCENARIOS, ...(mock ? { mock } : {}) });
  open.push(s);
  return s;
};

describe('the headless conformance pack on Artube Press', () => {
  const pack = headlessConformance({ scenario: boot });
  for (const check of pack.checks) it(check.title, check.run, check.timeout);
  afterAll(() => {
    // A run of some of the checks (`-t`) says nothing about the others: it leaves the last whole run's file.
    if (!pack.complete()) return;
    mkdirSync(join(RESULTS, '..'), { recursive: true });
    writeFileSync(RESULTS, JSON.stringify(pack.results(), null, 2));
  });
});

/** Play a named round to its end (the cards that wait are tapped) and hand back what the timeline holds. */
async function played(s: Scenario, name: string): Promise<{ steps: StepView[]; totalWin: number; audit: PlayResult['audit'] }> {
  const result = await s.play(name);
  expect(result.problems, name).toEqual([]);
  expect(result.round, name).not.toBeNull();
  return { steps: result.round!.steps, totalWin: result.round!.totalWin ?? -1, audit: result.audit };
}
const failed = (audit: PlayResult['audit']): string[] => audit.results.filter((r) => r.status === 'fail').map((r) => r.id);

describe('Artube Press names its steps', () => {
  it('free spins: the card says how many, the counter starts there, each spin and the total are on the timeline', async () => {
    const round = await played(await boot(), 'trigger');
    const kinds = round.steps.map((st) => st.kind);
    for (const kind of ['reels', 'bonus:enter', 'announce', 'screen', 'spin', 'bonus:exit']) expect(kinds, kind).toContain(kind);
    expect(round.steps.find((st) => st.data?.about === 'free-spins')?.data?.count).toBeGreaterThanOrEqual(10);
    expect(round.steps.find((st) => st.data?.about === 'total-win')?.data?.amount).toBeCloseTo(round.totalWin, 6);
    expect(failed(round.audit)).toEqual([]);
    for (const id of ['fs.announcer', 'fs.counter', 'fs.total-win']) expect(round.audit.results.find((r) => r.id === id), id).toMatchObject({ status: 'pass', checked: 1 });
  });

  it('a retrigger is announced once for each time the counter goes up', async () => {
    const round = await played(await boot(), 'retrigger');
    expect(round.steps.filter((st) => st.data?.about === 'retrigger').length).toBeGreaterThan(0);
    expect(failed(round.audit)).toEqual([]);
    expect(round.audit.results.find((r) => r.id === 'fs.retrigger')).toMatchObject({ status: 'pass', checked: 1 });
  });

  it('a win shows its wins, cascade by cascade; a big one gets its card', async () => {
    const s = await boot();
    const chain = await played(s, 'chain3');
    expect(chain.steps.filter((st) => st.kind === 'wins').length).toBeGreaterThanOrEqual(3);
    expect(chain.steps.filter((st) => st.kind === 'cascade').length).toBeGreaterThanOrEqual(2);
    expect(chain.audit.results.find((r) => r.id === 'win.details')).toMatchObject({ status: 'pass', checked: 1 });
    const big = await played(s, 'bigWin');
    expect(big.steps.map((st) => st.kind)).toContain('bigwin');
    expect(failed(big.audit)).toEqual([]);
  });

  it('the cap: the top win is announced and nothing in the audit fails', async () => {
    const round = await played(await boot(), 'cap');
    expect(round.steps.find((st) => st.data?.about === 'top-win')).toBeDefined();
    expect(failed(round.audit)).toEqual([]);
  });
});
