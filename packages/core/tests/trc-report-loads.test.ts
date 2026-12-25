// The TRC report of a browser run is built from what the run left in its output folder. Row 23
// (the game loads with no error) is every load of the run: an error while any test's page loaded
// fails it, whatever the row's own check saw.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildTrcReport, formatEnvironment } from '../src/testing/playwright/suites';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function run(loads: Array<Record<string, unknown>>): string {
  const dir = mkdtempSync(join(tmpdir(), 'trc-loads-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'loads'));
  mkdirSync(join(dir, 'checks'));
  loads.forEach((l, i) => writeFileSync(join(dir, 'loads', `${i}.json`), JSON.stringify({ waitedMs: 900, sinceLoadMs: 800, longestFrameMs: 40, renderer: 'ANGLE (a GPU)', software: false, ...l })));
  writeFileSync(join(dir, 'checks', 'load.json'), JSON.stringify({ kind: 'browser', ref: 'load.clean', status: 'pass' }));
  return dir;
}

describe('the TRC report and the loads of a run', () => {
  it('row 23 passes when its check passed and no load logged an error', async () => {
    const { report, environment } = await buildTrcReport(run([{ test: 'a' }, { test: 'b' }]));
    const row = report.rows.find((r) => r.n === 23)!;
    expect(row.checks.find((c) => c.ref === 'load.clean')).toEqual({ kind: 'browser', ref: 'load.clean', status: 'pass' });
    expect(environment.loadErrors).toBeUndefined();
  });

  it('an error while another test loaded the game fails row 23 and is named', async () => {
    const { report, environment } = await buildTrcReport(run([{ test: 'a' }, { test: 'rounding', errors: ["Cannot read properties of null (reading 'source')"] }]));
    const row = report.rows.find((r) => r.n === 23)!;
    expect(row.status).toBe('fail');
    expect(row.checks.find((c) => c.ref === 'load.clean')?.note).toBe(`1 of 2 loads logged an error: Cannot read properties of null (reading 'source') (in "rounding")`);
    expect(formatEnvironment(environment)).toContain(`a load logged an error: Cannot read properties of null (reading 'source') (in "rounding")`);
  });
});
