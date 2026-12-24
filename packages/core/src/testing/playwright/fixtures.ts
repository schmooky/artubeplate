// Playwright fixtures for a game on the kit: `test` with a `game` driver.
//
//   import { test, expect } from '@artubeplate/core/testing/playwright';
//   test.use({ artube: { url: '/?intro=0' } });
//   test('a round pays', async ({ game }) => {
//     await game.open();
//     const { round, audit } = await game.playRound('small');
//     expect(audit.ok).toBe(true);
//   });
//
// After every test the rounds its page recorded are audited against the TRC timeline rules
// (../audit), and a failed rule fails the test.

import { test as base, expect, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { formatAudit, type AuditConfig, type AuditReport } from '../audit';
import type { TrcCheckResult, TrcVerifyKind } from '../trc';
import { GameDriver, type GameDriverOptions, type GameLoad } from './driver';

export interface ArtubeTestOptions extends GameDriverOptions, AuditConfig {
  /**
   * What the timeline audit of a test's rounds does when a rule fails: `fail` the test (default),
   * only `record` it for the TRC report, or `off`.
   */
  audit?: 'fail' | 'record' | 'off';
}

/** Where a run keeps what the TRC report is built from. Playwright empties it when a run starts. */
export const trcDir = (testInfo: TestInfo): string => join(testInfo.project.outputDir, 'trc');

const safeName = (s: string): string => s.replace(/[^a-z0-9._-]+/gi, '_');

/** Keep one check's outcome for the TRC report. */
export function recordCheck(testInfo: TestInfo, kind: TrcVerifyKind, ref: string, result: TrcCheckResult): void {
  const dir = join(trcDir(testInfo), 'checks');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${kind}__${safeName(ref)}.json`), JSON.stringify({ kind, ref, ...result }));
}

/** Keep one page's audit for the TRC report. */
export function recordAudit(testInfo: TestInfo, report: AuditReport): void {
  const dir = join(trcDir(testInfo), 'audits');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${safeName(testInfo.testId)}-${testInfo.retry}.json`), JSON.stringify(report));
}

/** Keep one load's timing, and what the browser rendered with, for the TRC report. */
export function recordLoad(testInfo: TestInfo, load: GameLoad): void {
  const dir = join(trcDir(testInfo), 'loads');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${safeName(testInfo.testId)}-${testInfo.retry}-${Date.now()}.json`), JSON.stringify({ test: testInfo.title, ...load }));
}

/**
 * A driver for a page of this test (the `game` fixture is one for the test's own page; a test that
 * opens a second context, a phone say, makes its own here). The time a load takes is given back to
 * the test: a slow load on a busy machine must not eat the time the test has for what it checks.
 */
export function driverFor(page: Page, artube: ArtubeTestOptions, testInfo: TestInfo): GameDriver {
  return new GameDriver(page, {
    ...artube,
    onLoad: (load) => {
      artube.onLoad?.(load);
      recordLoad(testInfo, load);
      if (testInfo.timeout > 0) testInfo.setTimeout(testInfo.timeout + load.waitedMs);
    },
  });
}

export const test = base.extend<{ artube: ArtubeTestOptions; game: GameDriver }>({
  artube: [{}, { option: true }],
  game: async ({ page, artube }, use, testInfo) => {
    const game = driverFor(page, artube, testInfo);
    await use(game);
    if (artube.audit === 'off') return;
    let report: AuditReport;
    try {
      report = await game.audit({ ...(artube.waive ? { waive: artube.waive } : {}), ...(artube.limits ? { limits: artube.limits } : {}) });
    } catch {
      return; // no bridge on the page: a boot that failed, or a page that is gone
    }
    recordAudit(testInfo, report);
    await testInfo.attach('trc-audit.txt', { body: formatAudit(report, { all: true }), contentType: 'text/plain' });
    if (artube.audit !== 'record' && !report.ok && testInfo.status === 'passed') throw new Error(`the rounds of this test fail the TRC timeline audit:\n${formatAudit(report)}`);
  },
});

export { expect };
