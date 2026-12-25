// The TRC manifest: Artube's checklist #2 as data, and the report a run is read against.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, auditTimeline } from '../src/testing/audit';
import { TimelineRecorder } from '../src/testing/timeline';
import { HEADLESS_CHECKS, headlessConformance } from '../src/testing/conformance';
import { TRC, formatTrc, trcKey, trcReport } from '../src/testing/trc';

const read = (file: string): string => readFileSync(join(__dirname, file), 'utf8');

describe('the manifest', () => {
  it('has the 68 rows of the checklist, numbered 1 to 68, none twice', () => {
    expect(TRC.map((r) => r.n)).toEqual(Array.from({ length: 68 }, (_, i) => i + 1));
  });

  it('every row says what Artube checks, in one line of the kit\'s own, and how the kit verifies it', () => {
    for (const r of TRC) {
      expect(r.section.length, `row ${r.n}`).toBeGreaterThan(1);
      expect(['Critical', 'Major', 'Minor'], `row ${r.n}`).toContain(r.severity);
      expect(r.check.length, `row ${r.n}`).toBeGreaterThan(3);
      expect(r.what.length, `row ${r.n}`).toBeGreaterThan(20);
      expect(r.what, `row ${r.n}`).not.toContain('\n');
      expect(r.verify.length, `row ${r.n}: no row is silently absent`).toBeGreaterThan(0);
      for (const v of r.verify) expect(v.ref.length, `row ${r.n}`).toBeGreaterThan(v.kind === 'manual' ? 15 : 2); // a manual row says what to look at
    }
  });

  it('an audit row names a rule that exists', () => {
    const rules = new Set(DEFAULT_RULES.map((r) => r.id));
    for (const r of TRC) for (const v of r.verify) if (v.kind === 'audit') expect(rules.has(v.ref), `row ${r.n}: ${v.ref}`).toBe(true);
  });

  it('a headless row names a test of tests/showcase/gameplay.test.ts, a browser row a check of the conformance suites, a static row a static check', () => {
    const gameplay = read('showcase/gameplay.test.ts');
    const suites = read('../src/testing/playwright/suites.ts');
    const statics = read('../src/testing/node/static.ts');
    for (const r of TRC) {
      for (const v of r.verify) {
        if (v.kind === 'headless') expect(gameplay.includes(`trc('${v.ref}'`), `row ${r.n}: no headless test for "${v.ref}"`).toBe(true);
        if (v.kind === 'browser') expect(suites.includes(`'${v.ref}'`), `row ${r.n}: no browser check for "${v.ref}"`).toBe(true);
        if (v.kind === 'static') expect(statics.includes(`'${v.ref}'`), `row ${r.n}: no static check for "${v.ref}"`).toBe(true);
      }
    }
  });

  it('the headless pack a game runs has a check for every headless row, and no other', () => {
    const inManifest = new Set(TRC.flatMap((r) => r.verify.filter((v) => v.kind === 'headless').map((v) => v.ref)));
    expect([...HEADLESS_CHECKS].sort()).toEqual([...inManifest].sort());
    const pack = headlessConformance({ scenario: () => Promise.reject(new Error('not booted here')) });
    for (const c of pack.checks) {
      expect(c.rows.length, c.ref).toBeGreaterThan(0);
      expect(c.title).toContain(`[TRC ${c.rows.join(', ')}: ${c.ref}]`);
    }
    expect(pack.complete()).toBe(false);
    expect(pack.results()).toEqual({});
  });

  it('which rows stay manual: the ones nothing but a person can judge', () => {
    const manual = TRC.filter((r) => r.verify.every((v) => v.kind === 'manual')).map((r) => r.n);
    expect(manual).toMatchSnapshot();
    expect(manual.length).toBeLessThanOrEqual(20);
  });
});

describe('the report', () => {
  const none = trcReport();

  it('with nothing run: every row is there, manual or not run, and nothing passes by default', () => {
    expect(none.rows).toHaveLength(68);
    expect(none.counts.pass).toBe(0);
    expect(none.counts.fail).toBe(0);
    expect(none.counts.manual + none.counts['not-run']).toBe(68);
    expect(none.ok).toBe(true);
  });

  it('a row passes when a check of it passed and none failed; it fails when one failed', () => {
    const row = TRC.find((r) => r.n === 12)!; // bet change: a browser check
    const ref = row.verify.find((v) => v.kind === 'browser')!.ref;
    expect(trcReport({ checks: { [trcKey('browser', ref)]: { status: 'pass' } } }).rows[11]).toMatchObject({ n: 12, status: 'pass' });
    const failed = trcReport({ checks: { [trcKey('browser', ref)]: { status: 'fail', note: 'the bet did not move' } } });
    expect(failed.rows[11]).toMatchObject({ status: 'fail' });
    expect(failed.rows[11]!.checks.find((c) => c.kind === 'browser')).toMatchObject({ status: 'fail', note: 'the bet did not move' });
    expect(failed.ok).toBe(false);
    // a check that could not run on this game leaves the row not run, never passed
    expect(trcReport({ checks: { [trcKey('browser', ref)]: { status: 'skipped', note: 'no "bet" readout' } } }).rows[11]!.status).toBe('not-run');
  });

  it('a known failure is reported as known with its reason and does not fail the report; once it passes it reads pass', () => {
    const key = trcKey('static', 'thumbnails');
    const known = { 5: 'no 56x56 PNG yet (v4/trc-fixes)' };
    const failing = trcReport({ checks: { [key]: { status: 'fail', note: 'thumb-56x56.png is missing' } }, known });
    expect(failing.rows[4]).toMatchObject({ n: 5, status: 'known', reason: 'no 56x56 PNG yet (v4/trc-fixes)' });
    expect(failing.ok).toBe(true);
    expect(trcReport({ checks: { [key]: { status: 'pass' } }, known }).rows[4]!.status).toBe('pass');
  });

  it('a waived row is reported as waived with its reason, whatever its checks found', () => {
    const report = trcReport({ checks: { [trcKey('browser', 'autoplay.start')]: { status: 'fail' } }, waive: { 7: 'an instant game: no autoplay' } });
    expect(report.rows[6]).toMatchObject({ n: 7, status: 'waived', reason: 'an instant game: no autoplay' });
    expect(report.ok).toBe(true);
  });

  it('the timeline audit fills the audit rows: a failed rule fails its rows, a waived rule waives them', () => {
    const rec = new TimelineRecorder();
    const audit = auditTimeline(rec.export(), { waive: { 'win.details': 'an instant game shows the result at once' } });
    const report = trcReport({ audit });
    expect(report.rows[65]).toMatchObject({ n: 66, status: 'waived', reason: 'an instant game shows the result at once' });
    const failing = { ...audit, results: audit.results.map((r) => (r.id === 'frc.counter' ? { ...r, status: 'fail' as const, findings: [{ message: 'the counter stayed at 3' }] } : r)) };
    expect(trcReport({ audit: failing }).rows[26]).toMatchObject({ n: 27, status: 'fail' });
  });

  it('prints as 68 lines a person can read, with the counts on top', () => {
    const text = formatTrc(trcReport({ checks: { [trcKey('static', 'thumbnails')]: { status: 'fail', note: 'thumb-56x56.png is missing' } }, known: { 5: 'v4/trc-fixes' } }));
    const lines = text.split('\n');
    expect(lines[0]).toBe('TRC: 0 pass, 0 fail, 1 known, 0 waived, 7 manual, 60 not run (68 rows)');
    expect(lines.filter((l) => /^\s*\d+ /.test(l))).toHaveLength(68);
    expect(text).toContain('thumb-56x56.png is missing');
  });

  it('the kit\'s own words: no line of the manifest is copied from the checklist', () => {
    // The checklist is Artube's text. The manifest keeps Artube's short check names so a row can
    // be found, and describes each in a line of its own. Where the source sheet is at hand (it is
    // not in the repo), no description may repeat a description of the sheet.
    const sheet = process.env.ARTUBE_TRC_TSV;
    if (!sheet || !existsSync(sheet)) return;
    const source = readFileSync(sheet, 'utf8').toLowerCase();
    for (const r of TRC) expect(source.includes(r.what.toLowerCase()), `row ${r.n}`).toBe(false);
  });
});
