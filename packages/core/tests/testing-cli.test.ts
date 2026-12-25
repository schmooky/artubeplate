// `artubeplate trc check`, `test cases` and the GPU launch arguments: the parts of the testing commands that need no browser.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runTesting, TESTING_HELP } from '../src/cli/testing';
import { gpuArgs, isSoftwareRenderer } from '../src/testing/playwright/gpu';
import { cascadeFiles, SCENARIOS } from './cascade-game';
import { onDisk } from './helpers';

const TEMPLATE = resolve(__dirname, '../../create-artubeplate/template');

afterEach(() => vi.restoreAllMocks());

const run = async (argv: string[]): Promise<{ code: number; out: string }> => {
  const lines: string[] = [];
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void lines.push(args.join(' ')));
  const code = await runTesting(argv);
  return { code, out: lines.join('\n') };
};

describe('artubeplate trc check', () => {
  it('reads the rows that need no browser off the game folder, and exits 1 when one fails', async () => {
    const { code, out } = await run(['trc', 'check', TEMPLATE, '--json']);
    const rows = JSON.parse(out) as Array<{ n: number; ref: string; status: string; note?: string }>;
    expect(rows.map((r) => r.n)).toEqual([5, 39, 48, 67, 68]);
    expect(rows.map((r) => r.ref)).toEqual(['thumbnails', 'buy-options', 'languages', 'languages', 'math.rtp']);
    for (const r of rows) expect(['pass', 'fail'], `row ${r.n}`).toContain(r.status);
    expect(code).toBe(rows.some((r) => r.status === 'fail') ? 1 : 0);
    // a failed row says what is wrong
    for (const r of rows.filter((x) => x.status === 'fail')) expect(r.note, `row ${r.n}`).toBeTruthy();
  });

  it('prints one line a row and says how the other rows are checked', async () => {
    const { out } = await run(['trc', 'check', TEMPLATE]);
    expect(out).toMatch(/^TRC rows read off /);
    expect(out).toMatch(/^ {2}(pass|FAIL) {3}5 {2}Game Thumbnail Assets/m);
    expect(out).toMatch(/^ {2}(pass|FAIL) {2}68 {2}RTP Within Allowed Range/m);
    expect(out).toContain('The other 63 rows need the game running');
  });

  it('an unknown command names the commands there are', async () => {
    await expect(runTesting(['test', 'nothing'])).rejects.toThrow(/unknown command "test nothing"/);
    expect(TESTING_HELP).toContain('artubeplate test review');
    expect(TESTING_HELP).toContain('artubeplate trc check');
    expect(TESTING_HELP).toContain('artubeplate test cases');
  });

  it('test review refuses to start without a game and its math', async () => {
    await expect(runTesting(['test', 'review'])).rejects.toThrow(/--url/);
    await expect(runTesting(['test', 'review', '--url', 'http://localhost:1'])).rejects.toThrow(/--math/);
  });
});

describe('artubeplate test cases', () => {
  const strings = SCENARIOS.filter((x) => typeof x.where === 'string');
  const dir = (): string => onDisk(cascadeFiles());

  it('lists the rounds the tests play, from the math alone', async () => {
    const { code, out } = await run(['test', 'cases', '--math', dir()]);
    expect(code).toBe(0);
    const lines = out.split('\n');
    expect(lines[0]).toMatch(/^case +picked as +scenario +pays +costs +free spins +chance$/);
    expect(out).toMatch(/^base:0 +no-win +- +0x +1x +- +1 in 2$/m);
    expect(out).toMatch(/^feature:0 +bonus, dead-bonus +- +30x +75x +3 +1 in 2$/m);
    expect(out).toMatch(/^base:5 +retrigger +- +16x +1x +4 \+1 retrigger +1 in 244$/m);
    expect(out).toMatch(/\d+ rounds from base, feature\. Play one: forceRound/);
  });

  it('adds the rounds a game names, from a JSON list or a module, and one mode when asked', async () => {
    const at = mkdtempSync(join(tmpdir(), 'artubeplate-scenarios-'));
    writeFileSync(join(at, 'scenarios.json'), JSON.stringify(strings));
    writeFileSync(join(at, 'scenarios.mjs'), `export const SCENARIOS = ${JSON.stringify(strings)};`);
    for (const file of ['scenarios.json', 'scenarios.mjs']) {
      const { code, out } = await run(['test', 'cases', '--math', dir(), '--scenarios', join(at, file), '--json']);
      expect(code, file).toBe(0);
      const cases = JSON.parse(out) as Array<{ id: string; mode: string; name?: string; tags: string[] }>;
      expect(cases.filter((c) => c.tags.includes('scenario')).map((c) => `${c.mode}:${c.name}`).sort(), file).toEqual(['base:cap', 'base:chain3', 'base:retrigger', 'base:trigger', 'feature:cap', 'feature:trigger']);
      vi.restoreAllMocks();
    }
    const { out } = await run(['test', 'cases', '--math', dir(), '--scenarios', join(at, 'scenarios.json'), '--mode', 'feature']);
    expect(out).not.toMatch(/^base:/m);
    expect(out).toMatch(/^feature:1 +- +trigger +120x +75x +3 +1 in 4$/m);
    expect(out).toMatch(/^feature:3 +max +cap +5000x/m);
    expect(out).toContain(`all ${strings.length} scenarios have a round`);
  });

  it('a scenario with no round, a file that is not a list and a missing folder are errors', async () => {
    const at = mkdtempSync(join(tmpdir(), 'artubeplate-scenarios-'));
    writeFileSync(join(at, 'drifted.json'), JSON.stringify([{ name: 'trailTop', mode: 'base', where: 'mult === 7' }]));
    writeFileSync(join(at, 'not-a-list.json'), JSON.stringify({ trigger: 'mult > 0' }));
    await expect(runTesting(['test', 'cases', '--math', dir(), '--scenarios', join(at, 'drifted.json')])).rejects.toThrow(/no round of the mode "base" fits the scenario "trailTop"/);
    await expect(runTesting(['test', 'cases', '--math', dir(), '--scenarios', join(at, 'not-a-list.json')])).rejects.toThrow(/must hold a list of \{ name, mode, where \}/);
    await expect(runTesting(['test', 'cases', '--math', dir(), '--scenarios', join(at, 'nope.json')])).rejects.toThrow(/no scenarios file at/);
    await expect(runTesting(['test', 'cases'])).rejects.toThrow(/--math/);
    await expect(runTesting(['test', 'cases', '--math', join(at, 'nope')])).rejects.toThrow(/no math folder at/);
  });
});

describe('the GPU a test browser draws with', () => {
  it('asks for the platform GPU and leaves software as the fallback', () => {
    const args = gpuArgs(undefined);
    const backend = process.platform === 'darwin' ? 'metal' : process.platform === 'win32' ? 'd3d11' : 'gl';
    expect(args).toEqual([`--use-angle=${backend}`, '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader']);
  });

  it('software when asked for', () => {
    for (const mode of ['software', '0', 'off']) expect(gpuArgs(mode)).toEqual(['--use-angle=swiftshader', '--enable-unsafe-swiftshader']);
  });

  it('tells a software renderer from a GPU by its name', () => {
    expect(isSoftwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)')).toBe(true);
    expect(isSoftwareRenderer('Mesa/X.org, llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
    expect(isSoftwareRenderer(null)).toBe(true);
    expect(isSoftwareRenderer('ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)')).toBe(false);
    expect(isSoftwareRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(false);
  });
});
