// The rows of Artube's TRC (Checklist #2) that a math folder can prove: `math validate` runs
// them and gives each a stable id, and the coverage checklist of `math analyze` shows them.
//
//   rtp-range      row 68        every mode inside 95% to 98%, and as declared
//   feature-buy    row 39        every bonus feature in the books has its own purchase mode
//   rules-inputs   rows 43, 44   settings.config carries what the paytable and the rules print

import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { contractFrom, COVERAGE_IDS, type AnalysisReport } from '../src/analyze/index';
import { runAnalyze } from '../src/cli/analyze';
import { validateArtifact } from '../src/math/validate';
import { rtpRangeOf, TRC_CHECK_IDS, trcCheck, trcFailed, trcFeatureBuy, trcRtpRange, trcRulesInputs, type TrcCheck } from '../src/math/trc';
import type { ArtubeManifest } from '../src/math/types';
import { validateDir } from '../src/node';
import { artifact, memSource, scriptedReader, TEMPLATE_MATH, type ModeSpec, type ScriptStep } from './helpers';

const DASHES = /[—–\u00b7\u2022]/;
const plain = { bold: String, dim: String, red: String, yellow: String, green: String, cyan: String };

/** A scripted book line: its steps, and the payout of its row. A round with a step past the base spin is a feature round. */
const book = (payout: number, steps: ScriptStep[]): string => JSON.stringify({ payoutMultiplier: payout, s: steps, ...(steps.some((step) => step[3] !== 'base') ? { f: 1 } : {}) });
const DEAD: ScriptStep[] = [['Spin', 'b', 0, 'base']];
const FREE: ScriptStep[] = [['Spin', 'b', 0, 'base'], ['Free spin 1', 'f1', 1, 'freeSpins']];
const HOLD: ScriptStep[] = [['Spin', 'b', 0, 'base'], ['Hold spin 1', 'h1', 1, 'holdAndWin']];
const FREE_THEN_HOLD: ScriptStep[] = [['Spin', 'b', 0, 'base'], ['Free spin 1', 'f1', 1, 'freeSpins'], ['Hold spin 1', 'h1', 1, 'holdAndWin']];

/** A base game at 96%: half of the rounds are dead, the other half is one round for each list of steps given. */
function base(features: ScriptStep[][]): ModeSpec {
  const n = features.length;
  // Each round pays about 1.92 bets, a little apart: rows that share a payout must share a weight.
  const pays = features.map((_, i) => 192 + 2 * i - (n - 1));
  return { name: 'base', cost: 100, rtp: 96, rows: [[0, n, 0], ...pays.map((x, i): [number, number, number] => [i + 1, 1, x])], books: [book(0, DEAD), ...features.map((steps, i) => book(pays[i]!, steps))] };
}
/** A purchase at 100 bets and 96%: two rounds with the given steps. */
const buy = (name: string, steps: ScriptStep[]): ModeSpec => ({ name, cost: 10000, type: 'Purchase', rtp: 96, rows: [[0, 1, 480000], [1, 1, 1440000]], books: [book(480000, steps), book(1440000, steps)] });
const check = async (modes: ModeSpec[], id: TrcCheck['id'], config?: unknown): Promise<TrcCheck> => {
  const r = await validateArtifact(memSource(artifact(modes, config === undefined ? {} : { config })), { reader: scriptedReader });
  return trcCheck(r.trc, id)!;
};

describe('TRC row 68: the RTP is inside 95% to 98% and as declared', () => {
  it('passes inside the range, both ends included, at 0.01 points', () => {
    for (const rtp of [95, 96.2, 98, 94.996, 98.004]) expect(rtpRangeOf(rtp, rtp), String(rtp)).toMatchObject({ status: 'pass', code: 'ok' });
    expect(rtpRangeOf(96.2, 96.2).reason).toBe('96.2%, equal to the declared value.');
    expect(rtpRangeOf(96, 96.04).reason).toBe('96.04% against a declared 96%.');
  });

  it('fails a computed or a declared RTP outside the range, and says which side', () => {
    expect(rtpRangeOf(94, 94)).toMatchObject({ status: 'fail', code: 'range', reason: "The weights pay 94%, below Artube's 95% to 98%." });
    expect(rtpRangeOf(98.5, 98.5)).toMatchObject({ status: 'fail', code: 'range', reason: "The weights pay 98.5%, above Artube's 95% to 98%." });
    expect(rtpRangeOf(96, 94.99)).toMatchObject({ status: 'fail', code: 'range', reason: "The weights pay 94.99%, below Artube's 95% to 98% (declared: 96%)." });
    expect(rtpRangeOf(94.9, 95.1)).toMatchObject({ status: 'fail', code: 'range', reason: "The manifest declares 94.9%, below Artube's 95% to 98% (the weights pay 95.1%)." });
  });

  it("keeps the Hub's tolerance for the declared value: more than 0.5 points fails, more than 0.1 warns", () => {
    expect(rtpRangeOf(96, 96.5)).toMatchObject({ status: 'warn', code: 'drift' });
    expect(rtpRangeOf(96, 96.51)).toMatchObject({ status: 'fail', code: 'mismatch' });
    expect(rtpRangeOf(96, 96.1)).toMatchObject({ status: 'pass', code: 'ok' });
    expect(rtpRangeOf(96, 96.11)).toMatchObject({ status: 'warn', code: 'drift' });
    expect(rtpRangeOf(96, 96.3).reason).toMatch(/0\.30 points apart\. The Hub accepts up to 0\.5/);
  });

  it('checks every mode, and names the modes that fail', () => {
    const c = trcRtpRange([
      { name: 'base', declaredRtp: 96, actualRtp: 96 },
      { name: 'buy', declaredRtp: 94, actualRtp: 94 },
    ]);
    expect(c).toMatchObject({ id: 'rtp-range', rows: [68], status: 'fail' });
    expect(c.items.map((i) => [i.id, i.status])).toEqual([['base', 'pass'], ['buy', 'fail']]);
    expect(c.reason).toBe("buy: The weights pay 94%, below Artube's 95% to 98%.");
    expect(trcRtpRange([]).status).toBe('skip');
  });

  it('fails in `math validate` a set the Hub itself would accept', async () => {
    // 94% declared and 94% paid: the upload passes, the row of the TRC does not.
    const r = await validateArtifact(memSource(artifact([{ name: 'base', cost: 100, rows: [[0, 53, 0], [1, 47, 200]] }])));
    expect(r.ok).toBe(true);
    expect(r.issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(trcCheck(r.trc, 'rtp-range')).toMatchObject({ status: 'fail', rows: [68] });
    expect(trcFailed(r.trc)).toBe(true);
    // Inside the range it is ready.
    const good = await validateArtifact(memSource(artifact([{ name: 'base', cost: 100, rows: [[0, 13, 0], [1, 12, 200]] }])));
    expect(trcCheck(good.trc, 'rtp-range')!.status).toBe('pass');
    expect(trcFailed(good.trc)).toBe(false);
  });
});

describe('TRC row 39: every bonus feature has its own purchase mode', () => {
  it('passes when a mode of type Purchase sells the feature, and names the mode and its price', async () => {
    const c = await check([base([FREE]), buy('buyfs', FREE)], 'feature-buy');
    expect(c).toMatchObject({ id: 'feature-buy', rows: [39], status: 'pass', reason: 'Free spins: bought with "buyfs" at 100× the bet.' });
    expect(c.items).toEqual([{ id: 'freeSpins', status: 'pass', reason: 'Free spins: bought with "buyfs" at 100× the bet.' }]);
  });

  it('fails a feature with no purchase mode, and names the feature and where it starts', async () => {
    const c = await check([base([FREE])], 'feature-buy');
    expect(c.status).toBe('fail');
    expect(c.reason).toBe('Free spins: in the books of "base", and no mode of type Purchase starts it in more than half of its rounds.');
    // Two features and one purchase: the feature without its own mode fails.
    const two = await check([base([FREE, HOLD]), buy('buyfs', FREE)], 'feature-buy');
    expect(two.status).toBe('fail');
    expect(two.items.map((i) => [i.id, i.status])).toEqual([['freeSpins', 'pass'], ['holdAndWin', 'fail']]);
    expect(two.reason).toMatch(/^Hold and win: in the books of "base"/);
    // With a mode for each, both pass.
    const both = await check([base([FREE, HOLD]), buy('buyfs', FREE), buy('buyhold', HOLD)], 'feature-buy');
    expect(both.status).toBe('pass');
    expect(both.reason).toBe('Free spins: bought with "buyfs" at 100× the bet. Hold and win: bought with "buyhold" at 100× the bet.');
  });

  it('asks no purchase mode for a feature that only starts inside another one', async () => {
    const c = await check([base([FREE_THEN_HOLD]), buy('buyfs', FREE_THEN_HOLD)], 'feature-buy');
    expect(c.status).toBe('pass');
    expect(c.items.map((i) => i.id)).toEqual(['freeSpins']);
  });

  it('skips a game with no bonus feature, and a run that does not read the books', async () => {
    const none = await check([base([DEAD])], 'feature-buy');
    expect(none).toMatchObject({ status: 'skip' });
    expect(none.reason).toMatch(/^No book starts a bonus feature/);
    const unread = await validateArtifact(memSource(artifact([base([FREE])])), { crossCheckBooks: false, reader: scriptedReader });
    expect(trcCheck(unread.trc, 'feature-buy')).toMatchObject({ status: 'skip' });
    expect(unread.modes[0]!.bonusFeatures).toBeUndefined();
    // Books with no events the reader knows: nothing can be seen.
    const blind = await validateArtifact(memSource(artifact([{ name: 'base', cost: 100, rows: [[0, 1, 0], [1, 1, 192]] }])));
    expect(trcCheck(blind.trc, 'feature-buy')!.status).toBe('skip');
    expect(trcFeatureBuy(null).status).toBe('skip');
  });

  it('warns about a purchase mode that sells nothing the reader sees', async () => {
    const c = await check([base([FREE]), buy('buyfs', FREE), buy('mystery', DEAD)], 'feature-buy');
    expect(c.status).toBe('warn');
    expect(c.items.find((i) => i.id === 'mode:mystery')).toMatchObject({ status: 'warn' });
  });

  it('reports the share of rounds that enter each feature, by weight', async () => {
    const r = await validateArtifact(memSource(artifact([base([FREE, HOLD]), buy('buyfs', FREE)])), { reader: scriptedReader });
    expect(r.modes.map((m) => m.bonusFeatures)).toEqual([{ freeSpins: 0.25, holdAndWin: 0.25 }, { freeSpins: 1 }]);
  });
});

describe('TRC rows 43 and 44: the paytable and the rules have their inputs', () => {
  const full = {
    schema: 'artubeplate/slot@1',
    board: { reels: 3, rows: 3 },
    symbols: [{ id: 'A' }, { id: 'B' }, { id: 'S', kind: 'scatter' }],
    pays: { table: { A: { '3': 5 }, B: { '3': 2 } } },
    paylines: [[1, 1, 1], [0, 0, 0]],
    scatter: { symbol: 'S', freeSpins: { '3': 8 } },
    freeSpins: { retrigger: 2 },
    maxWin: 5000,
    modes: { base: { name: 'Base game' } },
  };
  const manifestOf = (config: unknown): ArtubeManifest => ({ settings: { betCredit: 100, gameModes: [{ name: 'base', cost: 100, rtp: 96 }, { name: 'buyfs', cost: 10000, type: 'Purchase', rtp: 96 }], config }, modes: [] });
  const inputs = (config: unknown, seen: { freeSpins: boolean; retriggers: boolean } | null = { freeSpins: true, retriggers: false }): TrcCheck => trcRulesInputs(manifestOf(config), seen);
  const item = (c: TrcCheck, id: string) => c.items.find((i) => i.id === id)!;

  it('passes a config that carries all six inputs', () => {
    const c = inputs(full);
    expect(c).toMatchObject({ id: 'rules-inputs', rows: [43, 44], status: 'pass' });
    expect(c.items.map((i) => [i.id, i.status])).toEqual([['symbol-payouts', 'pass'], ['winning-lines', 'pass'], ['modes-costs', 'pass'], ['max-win', 'pass'], ['rtp', 'pass'], ['free-spins', 'pass']]);
    expect(item(c, 'modes-costs').reason).toBe('base 1×, buyfs 100× the bet (settings.gameModes).');
    expect(item(c, 'free-spins').reason).toBe('3 scatters award 8 free spins; a retrigger adds 2 (settings.config.scatter.freeSpins, freeSpins.retrigger).');
    expect(c.reason).toMatch(/and the free spins conditions\.$/);
  });

  it('warns and names each missing field', () => {
    const { maxWin: _cap, ...noCap } = full;
    expect(inputs(noCap)).toMatchObject({ status: 'warn', reason: 'settings.config.maxWin is missing: the rules state no maximum multiplier.' });
    const { paylines: _lines, ...noLines } = full;
    expect(item(inputs(noLines), 'winning-lines')).toMatchObject({ status: 'warn', reason: expect.stringMatching(/no paylines, pays\.ways, pays\.anywhere or pays\.cluster/) });
    expect(item(inputs({ ...noLines, pays: { ...full.pays, ways: 243 } }), 'winning-lines')).toMatchObject({ status: 'pass', reason: '243 ways (settings.config.pays.ways).' });
    expect(item(inputs({ ...full, paylines: [[1, 1, 1], [0, 0, 3], [0, 0]] }), 'winning-lines').reason).toBe('2 of the 3 settings.config.paylines do not fit the board of 3 reels and 3 rows.');
    expect(item(inputs({ ...full, pays: {} }), 'symbol-payouts').reason).toMatch(/pays\.table is missing/);
    expect(item(inputs({ ...full, pays: { table: { ...full.pays.table, Z: { '3': 1 } } } }), 'symbol-payouts').reason).toBe('settings.config.pays.table pays for "Z", not in settings.config.symbols: the paytable leaves it out.');
    expect(item(inputs({ ...full, modes: { buyFS: { name: 'Free spins' } } }), 'modes-costs').reason).toMatch(/names "buyFS", which is no mode of the manifest/);
    // No config at all: every input the config carries is missing, the manifest's own are not.
    const none = inputs(undefined, null);
    expect(none.status).toBe('warn');
    expect(none.items.filter((i) => i.status === 'warn').map((i) => i.id)).toEqual(['symbol-payouts', 'winning-lines', 'max-win']);
    expect(none.items.filter((i) => i.status === 'pass').map((i) => i.id)).toEqual(['modes-costs', 'rtp']);
  });

  it('asks the free spins conditions only of a game with free spins', () => {
    const { scatter: _s, freeSpins: _f, ...plainGame } = full;
    expect(item(inputs(plainGame, { freeSpins: false, retriggers: false }), 'free-spins').status).toBe('skip');
    expect(inputs(plainGame, { freeSpins: false, retriggers: false }).status).toBe('pass');
    expect(item(inputs(plainGame), 'free-spins')).toMatchObject({ status: 'warn', reason: expect.stringMatching(/^The books play free spins and settings\.config\.scatter\.freeSpins is missing/) });
    expect(item(inputs({ ...full, scatter: { symbol: 'X', freeSpins: { '3': 8 } } }), 'free-spins').reason).toMatch(/scatter\.symbol is not one of settings\.config\.symbols/);
    const { freeSpins: _r, ...noRetrigger } = full;
    expect(item(inputs(noRetrigger), 'free-spins')).toMatchObject({ status: 'pass', reason: expect.stringMatching(/no retrigger declared, so the rules say there is none/) });
    expect(item(inputs(noRetrigger, { freeSpins: true, retriggers: true }), 'free-spins')).toMatchObject({ status: 'warn', reason: expect.stringMatching(/The books retrigger free spins/) });
  });

  it('reads the config of a set inside `math validate`', async () => {
    const c = await check([base([FREE]), buy('buyfs', FREE)], 'rules-inputs');
    // The default config of the test sets: a board and one symbol, nothing to print.
    expect(c.status).toBe('warn');
    expect(c.items.filter((i) => i.status === 'warn').map((i) => i.id)).toEqual(['symbol-payouts', 'winning-lines', 'max-win', 'free-spins']);
    expect((await check([base([FREE]), buy('buyfs', FREE)], 'rules-inputs', full)).status).toBe('pass');
  });
});

describe('the result is machine readable', () => {
  it('gives every check an id, its rows, a status and one line of reason, with an id for each item', async () => {
    const r = await validateDir(TEMPLATE_MATH);
    expect(r.trc!.map((c) => c.id)).toEqual([...TRC_CHECK_IDS]);
    expect(r.trc!.map((c) => c.rows)).toEqual([[68], [39], [43, 44]]);
    for (const c of r.trc!) {
      expect(['pass', 'warn', 'fail', 'skip'], c.id).toContain(c.status);
      expect(c.reason.length, c.id).toBeGreaterThan(20);
      expect(c.reason, c.id).not.toMatch(/\n/);
      expect(`${c.label} ${c.reason}`, c.id).not.toMatch(DASHES);
      expect(c.items.length, c.id).toBeGreaterThan(0);
      for (const i of c.items) expect(i.id.length, `${c.id} ${i.id}`).toBeGreaterThan(0);
    }
    // It survives JSON, as `math validate --json` prints it.
    expect(JSON.parse(JSON.stringify(r.trc))).toEqual(r.trc);
  });

  it('passes the three rows on the showcase math', async () => {
    const r = await validateDir(TEMPLATE_MATH);
    expect(r.ok).toBe(true);
    expect(r.trc!.map((c) => [c.id, c.status])).toEqual([['rtp-range', 'pass'], ['feature-buy', 'pass'], ['rules-inputs', 'pass']]);
    expect(trcFailed(r.trc)).toBe(false);
    expect(trcCheck(r.trc, 'rtp-range')!.items.map((i) => i.id)).toEqual(['base', 'buyfs', 'luckybet']);
    expect(trcCheck(r.trc, 'feature-buy')!.items).toEqual([{ id: 'freeSpins', status: 'pass', reason: 'Free spins: bought with "buyfs" at 100× the bet.' }]);
    expect(r.modes.find((m) => m.name === 'buyfs')!.bonusFeatures).toEqual({ freeSpins: 1 });
  });
});

describe('the coverage checklist of the analysis shows the rows', () => {
  /** The showcase math with its manifest changed, analysed by the command. */
  async function analysed(change: (manifest: ArtubeManifest & { settings: { config: Record<string, unknown> } }) => void): Promise<AnalysisReport> {
    const dir = join(mkdtempSync(join(tmpdir(), 'artubeplate-trc-')), 'math');
    cpSync(TEMPLATE_MATH, dir, { recursive: true });
    const manifest = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
    change(manifest);
    writeFileSync(join(dir, 'index.json'), JSON.stringify(manifest));
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await runAnalyze({ dir, sessions: '0', noHtml: true, paint: plain });
    } finally {
      log.mockRestore();
    }
    return JSON.parse(readFileSync(join(`${dir}-analysis`, 'report.json'), 'utf8')) as AnalysisReport;
  }
  const line = (r: AnalysisReport, id: (typeof COVERAGE_IDS)[number]) => r.overview!.coverage.find((c) => c.id === id)!;

  it('passes the three lines on the showcase math as it is', async () => {
    const r = await analysed(() => {});
    expect(r.overview!.coverage.map((c) => c.id)).toEqual([...COVERAGE_IDS]);
    expect(line(r, 'rtpRange')).toMatchObject({ status: 'pass', label: "RTP inside Artube's 95% to 98% (TRC row 68)" });
    expect(line(r, 'featureBuy')).toMatchObject({ status: 'pass', reason: 'Free spins: bought with "buyfs" at 100× the bet.' });
    expect(line(r, 'rulesInputs').status).toBe('pass');
  }, 120_000);

  it('fails a game whose feature cannot be bought, as an error to fix first', async () => {
    const r = await analysed((m) => {
      m.settings.gameModes.find((g) => g.name === 'buyfs')!.type = 'None';
    });
    expect(line(r, 'featureBuy')).toMatchObject({ status: 'fail' });
    expect(line(r, 'featureBuy').reason).toMatch(/^Free spins: in the books of "base", "buyfs", "luckybet", and no mode of type Purchase/);
    expect(r.overview!.verdict).toMatchObject({ status: 'fail', title: 'Not sound' });
    const fix = r.overview!.fixes.find((f) => f.id === 'trc-feature-buy')!;
    expect(fix).toMatchObject({ severity: 'error', modes: [] });
    expect(fix.change).toMatch(/mode of type Purchase/);
  }, 120_000);

  it('warns when the rules miss an input, and names it', async () => {
    const r = await analysed((m) => {
      delete m.settings.config.maxWin;
    });
    expect(line(r, 'rulesInputs')).toMatchObject({ status: 'warn', reason: 'settings.config.maxWin is missing: the rules state no maximum multiplier.' });
    expect(r.overview!.fixes.find((f) => f.id === 'trc-rules-inputs')).toMatchObject({ severity: 'warn' });
  }, 120_000);

  it('makes the contract of an analysis from a validation', async () => {
    const v = await validateDir(TEMPLATE_MATH);
    const c = contractFrom(v);
    expect(c.ok).toBe(true);
    expect(c.trc).toBe(v.trc);
    // The same warning in three modes is one line.
    expect(c.warnings.length).toBeLessThanOrEqual(v.issues.filter((i) => i.level === 'warn').length);
  });
});
