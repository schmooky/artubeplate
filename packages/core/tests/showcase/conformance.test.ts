// @vitest-environment jsdom
//
// The headless conformance pack on the showcase game. gameplay.test.ts next to this checks the same
// rows with the showcase's own numbers; this is the pack exactly as any game runs it.
import { beforeAll, describe, it } from 'vitest';
import type { LoadedArtifact } from '../../src/math/artifact';
import { headlessConformance } from '../../src/testing/conformance';
import { createScenario } from '../../src/testing/scenario';
import { loadTemplateMath } from '../helpers';
import { showcase } from './showcase-headless';

let math: LoadedArtifact;
beforeAll(async () => {
  math = await loadTemplateMath();
});

describe('the headless conformance pack on the showcase', () => {
  const pack = headlessConformance({ scenario: (mock) => createScenario({ game: showcase().game, math, ...(mock ? { mock } : {}) }) });
  for (const check of pack.checks) it(check.title, check.run, check.timeout);
});
