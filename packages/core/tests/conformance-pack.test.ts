// @vitest-environment jsdom
//
// The headless conformance pack on a game that is not the showcase: cascades, free spins with
// retriggers, a bought round called "feature". The same pack runs on the showcase in
// tests/showcase/conformance.test.ts. What a game writes to use it is the five lines below.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LoadedArtifact } from '../src/math/artifact';
import { headlessConformance } from '../src/testing/conformance';
import { createScenario } from '../src/testing/scenario';
import { cascadeGame, cascadeMath } from './cascade-game';

let math: LoadedArtifact;
beforeAll(async () => {
  math = await cascadeMath();
});

describe('the headless conformance pack on a cascading game', () => {
  const pack = headlessConformance({ scenario: (mock) => createScenario({ game: cascadeGame().game, math, mock: { balance: 1000, ...mock } }) });
  for (const check of pack.checks) it(check.title, check.run, check.timeout);

  afterAll(() => {
    const results = pack.results();
    if (!pack.complete()) return; // a run of some of the checks
    expect(Object.entries(results).filter(([, r]) => r.status !== 'pass')).toEqual([]);
  });
});

describe('what a game leaves out, and what it cannot have', () => {
  it('a check the game skips on purpose is reported as skipped, with its reason, and is not run', async () => {
    let booted = 0;
    const pack = headlessConformance({ scenario: () => (booted++, Promise.reject(new Error('never'))), skip: { soak: 'an instant game: nothing lives between rounds' } });
    await pack.checks.find((c) => c.ref === 'soak')!.run();
    expect(booted).toBe(0);
    expect(pack.results()).toEqual({ soak: { status: 'skipped', note: 'an instant game: nothing lives between rounds' } });
  });

  it('a failing check throws a sentence and leaves it in the results', async () => {
    // a game whose present phase never tells the core about its bonus
    const pack = headlessConformance({ scenario: (mock) => createScenario({ game: cascadeGame({ unmarked: true }).game, math, mock: { balance: 1000, ...mock } }) });
    const check = pack.checks.find((c) => c.ref === 'lock.in-feature')!;
    await expect(check.run()).rejects.toThrow(/no free spin started \(ctx\.turbo\.spin\(\) is called at the start of each\)/);
    expect(pack.results()['lock.in-feature']).toMatchObject({ status: 'fail', note: expect.stringContaining('no free spin started') });
  });
});
