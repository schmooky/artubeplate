// The set the showcase ships (packages/create-artubeplate/template/math, written by the `math`
// package): what a new game starts from must be a set the Hub accepts, and its config must give
// the rules window everything Artube's TRC asks of it with no rules written in the game.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { AnalysisReport } from '../src/analyze';
import { runAnalyze } from '../src/cli/analyze';
import type { BlockSpec } from '@open-slot-ui/core';
import { buildSlotRules, parseSlotConfig, rulesGaps, type SlotConfig } from '../src/rules';
import { loadArtifactDir, validateDir } from '../src/node';
import { MockRgs } from '../src/rgs/MockRgs';
import type { GameModeInfo } from '../src/rgs/protocol';
import type { ValidationReport } from '../src/math/types';

const SHOWCASE_MATH = join(__dirname, '../../create-artubeplate/template/math');
const money = (x: number): string => `€${x.toFixed(2)}`;
let report: ValidationReport;
let slot: SlotConfig;
let modes: GameModeInfo[];
let rules: BlockSpec[];
const text = (id: string): string => JSON.stringify(rules.find((b) => b.id === id) ?? null);

beforeAll(async () => {
  report = await validateDir(SHOWCASE_MATH);
  const session = await new MockRgs({ math: await loadArtifactDir(SHOWCASE_MATH), latency: 0, seed: 1 }).session();
  const parsed = parseSlotConfig(session.gameSettings.config);
  expect(parsed.issues).toEqual([]);
  slot = parsed.config!;
  modes = session.gameSettings.gameModes;
  rules = buildSlotRules({ slot, modes, title: slot.title ?? '', money }).rules ?? [];
});

describe('the showcase set', () => {
  it('passes every check without a warning', () => {
    expect(report.issues).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it('declares 96.20% in both modes, computes it to two decimals, and sits inside 95 to 98', () => {
    for (const m of report.modes) {
      expect(m.declaredRtp).toBe(96.2);
      expect(Math.abs(m.actualRtpExact - 96.2)).toBeLessThan(0.005);
      expect(m.actualRtpExact).toBeGreaterThan(95);
      expect(m.actualRtpExact).toBeLessThan(98);
    }
  });

  it('holds a book at the 5,000x cap in each mode and none above it', () => {
    expect(slot.maxWin).toBe(5000);
    for (const m of report.modes) expect(m.maxWinX).toBe(5000);
  });

  it('gives the client the modes the manifest names', () => {
    expect(modes.map((m) => [m.id, m.type, m.priceMultiplier])).toEqual([
      ['base', 'None', 1],
      ['buyfs', 'BuyFeature', 75],
    ]);
  });
});

describe("the showcase's rules, from its config alone", () => {
  it('leave no gap for TRC rows 43 and 44', () => {
    expect(rulesGaps({ slot, modes, money })).toEqual([]);
  });

  it('show the paytable by ways with an example in money', () => {
    expect(text('glance')).toContain('15,625');
    expect(text('pt-symbols')).not.toBe('null');
    expect(text('pt-example')).toMatch(/make one way and pay .*€/);
    expect(text('pt-lines')).toBe('null');
  });

  it('describe the cascade, the trail of both modes and the framed symbols', () => {
    expect(text('r-feature-cascade')).toMatch(/leave the board/);
    expect(text('r-feature-trail')).toMatch(/x1, x2, x3, then x5/);
    expect(text('r-feature-trail')).toMatch(/x2, x4, x6, then x10/);
    expect(text('r-feature-frames')).toMatch(/turns into a Wild/);
  });

  it('state what starts and retriggers the free spins, the buy and its price, and the cap', () => {
    expect(text('r-fs')).toContain('4 scatters award 10 free spins; 5 scatters award 12 free spins; 6 scatters award 14 free spins');
    expect(text('r-fs')).toContain('3 scatters add 5 free spins; 4 scatters add 7 free spins');
    expect(text('r-mode-buyfs')).toContain('{{price.buyfs}} the bet');
    expect(text('r-stats-buyfs')).toContain('75× the bet');
    expect(text('r-stats-note')).toContain('5,000× the bet');
    expect(text('pt-wild')).toMatch(/stands in for every paying symbol/);
    expect(text('pt-scatter')).toMatch(/4 or more/);
  });
});

describe("the showcase's analysis", () => {
  it('runs as a newcomer runs it: valid in both modes, every coverage line passes, no error to fix', async () => {
    const out = mkdtempSync(join(tmpdir(), 'artubeplate-showcase-analysis-'));
    const same = (x: string): string => x;
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    let summary = '';
    try {
      expect(await runAnalyze({ dir: SHOWCASE_MATH, out, sessions: '2000', paint: { bold: same, dim: same, red: same, yellow: same, green: same, cyan: same } })).toBe(0);
      summary = String(log.mock.calls[0]![0]);
    } finally {
      log.mockRestore();
    }
    const o = (JSON.parse(readFileSync(join(out, 'report.json'), 'utf8')) as AnalysisReport).overview!;
    expect(summary).toMatch(/^Math analysis: Artube Rush \(2 modes, 20,333 books, seed 1, 2,000 sessions\)/);
    expect(summary).toContain('The RTP is 96.2% in both modes and the sums add up.');
    expect(summary).not.toMatch(/NaN|undefined|Infinity/);
    expect(summary).not.toMatch(/[\u2014\u2013\u00b7\u2022]/);
    // Complete: no line of the checklist warns, fails or is skipped.
    expect(o.coverage.filter((c) => c.status !== 'pass').map((c) => c.id)).toEqual([]);
    // Nothing wrong: what is left to fix is taste, never an error.
    expect(o.verdict.status).not.toBe('fail');
    expect(o.fixes.filter((f) => f.severity === 'error')).toEqual([]);
    // The nine numbers of the paid spin sit in their healthy ranges.
    const base = o.core.map((n) => ({ id: n.id, v: n.values.find((x) => x.mode === 'base')! }));
    expect(base.filter((n) => n.v.status !== 'pass').map((n) => n.id)).toEqual([]);
  }, 60_000);
});
