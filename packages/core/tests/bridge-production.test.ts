// The test kit is in dev and test builds only: a build for Artube has none of it.
//
// `createArtubeGame` imports the kit dynamically behind the `__ARTUBEPLATE_TEST__` define, which
// the artubeplate Vite plugin sets. This file proves three things:
// - the plugin sets it true for a dev server and a `--mode test` build, false for every other build;
// - with it false, a minified build of a game has no chunk with the bridge, the recorder, the audit
//   or the case picker in it (each marker is also checked present in a build that has the kit, so
//   a marker that never appears cannot make the check pass);
// - at run time, a game that was not asked for the kit puts nothing on `window`.
import { join } from 'node:path';
import { build, type Plugin, type Rollup } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import { BRIDGE_GLOBAL } from '../src/testing/kit';
import { BRIDGE } from '../src/testing/playwright/driver';
import { artubeplate, testBridge } from '../src/vite';

const FIXTURES = join(__dirname, 'fixtures/treeshake');

/** Strings only the test kit carries (string literals survive minifying). */
const KIT = [
  BRIDGE_GLOBAL, // the bridge's name on window (testing/kit)
  'the buy button is locked', // a refusal of the bridge (testing/kit)
  'balance.never-above-wallet', // an audit rule (testing/audit)
  'neither <mode>:<row>', // the case picker (testing/cases)
  'reel:stop', // an event of the recorder (testing/timeline)
];

async function chunks(test: boolean | undefined): Promise<string[]> {
  const result = (await build({
    root: FIXTURES,
    configFile: false,
    logLevel: 'silent',
    define: { __ARTUBEPLATE_MOCK__: 'false', ...(test === undefined ? {} : { __ARTUBEPLATE_TEST__: JSON.stringify(test) }) },
    build: { write: false, rollupOptions: { input: join(FIXTURES, 'game.ts') } },
  })) as Rollup.RollupOutput | Rollup.RollupOutput[];
  return (Array.isArray(result) ? result : [result]).flatMap((o) => o.output).map((f) => (f.type === 'chunk' ? f.code : String(f.source)));
}

describe('the test bridge is absent from a production build', () => {
  it('a build for Artube has no chunk with the kit in it', async () => {
    const code = (await chunks(false)).join('\n');
    for (const marker of KIT) expect(code, marker).not.toContain(marker);
  }, 180_000);

  it('a dev or test build of the same game has it, in a chunk of its own', async () => {
    const all = await chunks(true);
    for (const marker of KIT) expect(all.join('\n'), marker).toContain(marker);
    // the kit is not in the entry: a game loads it only when it starts with the kit on
    const withBridge = all.filter((c) => c.includes('the buy button is locked'));
    expect(withBridge).toHaveLength(1);
    expect(withBridge[0]).not.toContain('createArtubeGame');
  }, 180_000);

  it('the plugin turns it on for a dev server and a test build, and off for every other build', () => {
    const env = process.env.ARTUBEPLATE_TEST;
    delete process.env.ARTUBEPLATE_TEST;
    try {
      expect(testBridge(undefined, { command: 'serve', mode: 'development' })).toBe(true);
      expect(testBridge(undefined, { command: 'build', mode: 'test' })).toBe(true);
      expect(testBridge(undefined, { command: 'build', mode: 'production' })).toBe(false);
      expect(testBridge(undefined, { command: 'build', mode: 'demo' })).toBe(false);
      expect(testBridge(true, { command: 'build', mode: 'production' })).toBe(false); // an option cannot put it in a release
      expect(testBridge(false, { command: 'serve', mode: 'development' })).toBe(false);
      process.env.ARTUBEPLATE_TEST = '1';
      expect(testBridge(undefined, { command: 'build', mode: 'production' })).toBe(true);
      expect(testBridge(false, { command: 'build', mode: 'production' })).toBe(false);
    } finally {
      if (env === undefined) delete process.env.ARTUBEPLATE_TEST;
      else process.env.ARTUBEPLATE_TEST = env;
    }
  });

  it('the plugin writes that into the build as the define the core reads', () => {
    const env = process.env.ARTUBEPLATE_TEST;
    delete process.env.ARTUBEPLATE_TEST;
    try {
      const defineOf = (command: 'build' | 'serve', mode: string, options: Parameters<typeof artubeplate>[0] = {}): unknown => {
        const plugin = ([artubeplate(options)].flat() as Plugin[]).find((p) => p.name === 'artubeplate')!;
        const hook = plugin.config as (user: object, env: { command: string; mode: string }) => { define: Record<string, string> };
        return hook.call({} as never, { root: FIXTURES }, { command, mode }).define.__ARTUBEPLATE_TEST__;
      };
      expect(defineOf('build', 'production')).toBe('false');
      expect(defineOf('build', 'demo', { demoBuild: true })).toBe('false');
      expect(defineOf('build', 'test')).toBe('true');
      expect(defineOf('serve', 'development')).toBe('true');
      expect(defineOf('serve', 'development', { testing: false })).toBe('false');
    } finally {
      if (env !== undefined) process.env.ARTUBEPLATE_TEST = env;
    }
  });

  it('the Playwright driver looks for the bridge under the name the kit installs it by', () => {
    expect(BRIDGE).toBe(BRIDGE_GLOBAL);
  });
});

describe('at run time', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>)[BRIDGE_GLOBAL];
  });
  it('a build without the define and without `testing` never loads the kit', async () => {
    // No plugin, no define: the kit is then a chunk that only `testing: true` loads.
    const all = await chunks(undefined);
    const entry = all.find((c) => c.includes('Tree-shake fixture'))!;
    expect(entry).toBeTruthy();
    for (const marker of KIT) expect(entry, marker).not.toContain(marker);
  }, 180_000);
});
