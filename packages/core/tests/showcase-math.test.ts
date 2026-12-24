// The set the showcase ships (packages/create-artubeplate/template/math, written by the `math`
// package): what a new game starts from must be a set the Hub accepts, and its config must give
// the rules window everything Artube's TRC asks of it with no rules written in the game.
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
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
